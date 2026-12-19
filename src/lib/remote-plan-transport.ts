import {
	extractWorktreeHint,
	formatRemotePlanError,
	isGitHubBackedRepoKey,
} from "@/lib/remote-plan-helpers";
import { workerCreateRemoteJob, workerGetRemoteJob } from "@/lib/tauri-jobs";
import { fetchGitHubPlanFile, type RemotePlanSourceKind } from "@/lib/tauri-remote-plans";
import type { GroupedPlanItem } from "@/types/plans";
import { isReadPlanJobResult } from "@/types/remote-jobs";

export const DEFAULT_POLL_INTERVAL_MS = 2000;
export const DEFAULT_POLL_TIMEOUT_MS = 75_000;

export interface FetchedPlanPayload {
	content: string;
	sourceKind: RemotePlanSourceKind;
	remoteModifiedAt: number | null;
	truncated: boolean;
	machineId: string;
	machineName: string;
}

export interface RemotePlanTransportDeps {
	fetchGitHub?: typeof fetchGitHubPlanFile;
	createJob?: typeof workerCreateRemoteJob;
	getJob?: typeof workerGetRemoteJob;
	pollIntervalMs?: number;
	pollTimeoutMs?: number;
}

function sleepAbortable(ms: number, signal: AbortSignal): Promise<boolean> {
	if (signal.aborted) return Promise.resolve(false);
	return new Promise((resolve) => {
		const timer = globalThis.setTimeout(() => {
			signal.removeEventListener("abort", onAbort);
			resolve(true);
		}, ms);
		function onAbort() {
			globalThis.clearTimeout(timer);
			resolve(false);
		}
		signal.addEventListener("abort", onAbort, { once: true });
	});
}

export async function fetchRemotePlanTransport(args: {
	group: GroupedPlanItem;
	machineId: string;
	machineName: string;
	targetRemoteModifiedAt: number;
	forceRemoteHost: boolean;
	signal: AbortSignal;
	onStatus: (text: string) => void;
	onJobCreated: (jobId: string | null) => void;
	deps?: RemotePlanTransportDeps;
}): Promise<FetchedPlanPayload | null> {
	const {
		group,
		machineId,
		machineName,
		targetRemoteModifiedAt,
		forceRemoteHost,
		signal,
		onStatus,
		onJobCreated,
		deps,
	} = args;

	const fetchGitHub = deps?.fetchGitHub ?? fetchGitHubPlanFile;
	const createJob = deps?.createJob ?? workerCreateRemoteJob;
	const getJob = deps?.getJob ?? workerGetRemoteJob;
	const pollIntervalMs = deps?.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
	const pollTimeoutMs = deps?.pollTimeoutMs ?? DEFAULT_POLL_TIMEOUT_MS;

	if (!forceRemoteHost && !group.allUncommitted && isGitHubBackedRepoKey(group.repoKey)) {
		onStatus("Fetching committed plan from GitHub...");
		try {
			const gh = await fetchGitHub({
				repoKey: group.repoKey,
				relPath: group.path,
				gitRef: group.sourceBranch,
			});
			if (signal.aborted) return null;
			return {
				content: gh.content,
				sourceKind: "github_api",
				remoteModifiedAt: targetRemoteModifiedAt || group.modifiedAt,
				truncated: gh.truncated,
				machineId,
				machineName,
			};
		} catch {
			if (signal.aborted) return null;
		}
	}

	onStatus(`Queuing fetch on ${machineName}...`);
	const created = await createJob({
		machineId,
		action: "read_plan_file",
		repoKey: group.repoKey,
		relPath: group.path,
		sourceWorktree: extractWorktreeHint(group.sourceWorktree),
		ttlMinutes: 5,
	});
	if (signal.aborted) return null;

	const jobId = created.job.job_id;
	onJobCreated(jobId);
	onStatus(
		created.warning
			? `Waiting for ${machineName} (agent appears offline)...`
			: `Waiting for ${machineName} agent...`,
	);

	const deadline = Date.now() + pollTimeoutMs;
	while (!signal.aborted && Date.now() < deadline) {
		const ok = await sleepAbortable(pollIntervalMs, signal);
		if (!ok || signal.aborted) return null;

		const detail = await getJob(jobId);
		if (signal.aborted) return null;
		const { job } = detail;

		if (job.status === "running") {
			onStatus(`Fetching plan from ${machineName}...`);
			continue;
		}
		if (job.status === "pending") {
			continue;
		}

		onJobCreated(null);
		if (job.status === "succeeded") {
			if (isReadPlanJobResult(job.result)) {
				return {
					content: job.result.content,
					sourceKind: "remote_job",
					remoteModifiedAt: job.result.modified_at ?? targetRemoteModifiedAt,
					truncated: job.result.truncated,
					machineId,
					machineName,
				};
			}
			throw new Error("Remote plan response exceeded size cap or had an unexpected format.");
		}
		if (job.status === "cancelled") {
			return null;
		}
		if (job.status === "expired") {
			throw new Error(`${machineName} appears offline. Turn it on or run repotracker agent.`);
		}
		throw new Error(
			formatRemotePlanError(
				job.error_message ?? `Remote fetch failed (${job.status}).`,
				machineName,
			),
		);
	}

	if (signal.aborted) return null;
	throw new Error(
		`${machineName} did not respond in time. Ensure the RepoTracker agent is running on ${machineName}.`,
	);
}
