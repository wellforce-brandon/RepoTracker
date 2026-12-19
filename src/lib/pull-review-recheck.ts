import type { MachineReposInput } from "@/types/compare";
import type { WorkerMachineSummary } from "@/types/worker";

export interface PullReviewRecheckPlan {
	runLocalFetch: boolean;
	reloadWorkerSnapshots: boolean;
	remoteTargets: string[];
	skippedIneligibleRemoteIds: string[];
}

export interface PullReviewRecheckFailure {
	target: string;
	message: string;
}

export interface PullReviewRecheckResult {
	localFetched: boolean;
	snapshotsReloaded: boolean;
	queuedMachineIds: string[];
	failures: PullReviewRecheckFailure[];
	errorMessage: string | null;
}

export interface FetchRecheckButtonMeta {
	label: string;
	title: string;
	disabledByConfig: boolean;
}

function isLocalMachineAllowedByPolicy(
	policy: WorkerMachineSummary["accept_jobs_from"],
	localMachineId: string,
): boolean {
	if (!policy || policy === "any") return true;
	if (policy === "mcp_only") return false;
	const normalizedLocal = localMachineId.toLowerCase();
	return policy.some((id) => id.toLowerCase() === normalizedLocal);
}

/**
 * Checks whether a remote machine can accept a queued rescan job from the local machine.
 * Mirrors the Worker's createRemoteJob preconditions (opt-in remote actions, agent check-in,
 * accept_jobs_from policy, and non-revoked status). Offline agents that have checked in
 * previously remain eligible so the Worker can queue with an offline warning.
 */
export function isRemoteMachineEligibleForRescan(
	machine: WorkerMachineSummary,
	localMachineId: string,
): boolean {
	if (machine.machine_id === localMachineId) return false;
	if (machine.revoked_at != null) return false;
	if (machine.allow_remote_actions !== true) return false;
	if (machine.agent_last_seen_at == null && machine.agent_online !== true) return false;
	if (!isLocalMachineAllowedByPolicy(machine.accept_jobs_from, localMachineId)) return false;
	return true;
}

export function planPullReviewRecheck(args: {
	machineFilter: string;
	localMachineId: string;
	workerConfigured: boolean;
	remoteMachines: readonly WorkerMachineSummary[];
}): PullReviewRecheckPlan {
	const { machineFilter, localMachineId, workerConfigured, remoteMachines } = args;

	if (machineFilter === localMachineId) {
		return {
			runLocalFetch: true,
			reloadWorkerSnapshots: false,
			remoteTargets: [],
			skippedIneligibleRemoteIds: [],
		};
	}

	if (machineFilter === "all") {
		if (!workerConfigured) {
			return {
				runLocalFetch: true,
				reloadWorkerSnapshots: false,
				remoteTargets: [],
				skippedIneligibleRemoteIds: [],
			};
		}

		const remoteTargets: string[] = [];
		const skippedIneligibleRemoteIds: string[] = [];
		for (const machine of remoteMachines) {
			if (machine.machine_id === localMachineId) continue;
			if (isRemoteMachineEligibleForRescan(machine, localMachineId)) {
				remoteTargets.push(machine.machine_id);
			} else {
				skippedIneligibleRemoteIds.push(machine.machine_id);
			}
		}

		return {
			runLocalFetch: true,
			reloadWorkerSnapshots: true,
			remoteTargets,
			skippedIneligibleRemoteIds,
		};
	}

	return {
		runLocalFetch: false,
		reloadWorkerSnapshots: false,
		remoteTargets: workerConfigured ? [machineFilter] : [],
		skippedIneligibleRemoteIds: [],
	};
}

function formatRecheckFailures(
	failures: readonly PullReviewRecheckFailure[],
	displayNames: ReadonlyMap<string, string>,
): string | null {
	if (failures.length === 0) return null;
	if (failures.length === 1) {
		const only = failures[0];
		if (!only) return null;
		const label = displayNames.get(only.target) ?? only.target;
		if (only.message.toLowerCase().includes(only.target.toLowerCase())) {
			return only.message;
		}
		return `${label}: ${only.message}`;
	}
	const details = failures
		.map((f) => {
			const label = displayNames.get(f.target) ?? f.target;
			return `${label}: ${f.message}`;
		})
		.join("; ");
	return `Failed to recheck ${failures.length} target(s): ${details}`;
}

export async function executePullReviewRecheck(args: {
	plan: PullReviewRecheckPlan;
	remoteMachines?: readonly WorkerMachineSummary[];
	onFetchLocalSnapshot: () => Promise<void>;
	onLoadAllMachines: () => Promise<void>;
	queueRescan: (
		targetMachineId: string,
		fetch: boolean,
		options?: { preserveNotices?: boolean },
	) => Promise<unknown>;
	clearNotices?: () => void;
}): Promise<PullReviewRecheckResult> {
	const { plan, remoteMachines, onFetchLocalSnapshot, onLoadAllMachines, queueRescan } = args;
	const displayNames = new Map<string, string>();
	for (const machine of remoteMachines ?? []) {
		displayNames.set(machine.machine_id, machine.display_name);
	}

	if (plan.remoteTargets.length > 0) {
		args.clearNotices?.();
	}

	let localFetched = false;
	let snapshotsReloaded = false;
	const queuedMachineIds: string[] = [];
	const failures: PullReviewRecheckFailure[] = [];

	const runLocalWork = async () => {
		if (plan.runLocalFetch) {
			try {
				await onFetchLocalSnapshot();
				localFetched = true;
			} catch (err) {
				failures.push({
					target: "Local fetch",
					message: err instanceof Error ? err.message : String(err),
				});
			}
		}
		if (plan.reloadWorkerSnapshots) {
			try {
				await onLoadAllMachines();
				snapshotsReloaded = true;
			} catch (err) {
				failures.push({
					target: "Worker snapshots",
					message: err instanceof Error ? err.message : String(err),
				});
			}
		}
	};

	const runRemoteQueues = async () => {
		for (const machineId of plan.remoteTargets) {
			try {
				await queueRescan(machineId, true, { preserveNotices: true });
				queuedMachineIds.push(machineId);
			} catch (err) {
				failures.push({
					target: machineId,
					message: err instanceof Error ? err.message : String(err),
				});
			}
		}
	};

	await Promise.all([runLocalWork(), runRemoteQueues()]);

	return {
		localFetched,
		snapshotsReloaded,
		queuedMachineIds,
		failures,
		errorMessage: formatRecheckFailures(failures, displayNames),
	};
}

export function combineBannerErrors(
	recheckError: string | null,
	remoteJobsError: string | null,
): string | null {
	if (recheckError && remoteJobsError && recheckError !== remoteJobsError) {
		return `${recheckError} ${remoteJobsError}`;
	}
	return recheckError ?? remoteJobsError;
}

export function getFetchRecheckButtonMeta(args: {
	machineFilter: string;
	localMachineId: string;
	machines: readonly MachineReposInput[];
	canQueueRemote: boolean;
	isRefreshing: boolean;
	queueingRemote: boolean;
}): FetchRecheckButtonMeta {
	const { machineFilter, localMachineId, machines, canQueueRemote, isRefreshing, queueingRemote } =
		args;

	if (machineFilter === "all") {
		return {
			label: isRefreshing ? "Refreshing..." : "Fetch & Recheck All",
			title: canQueueRemote
				? "Fetch local repositories and queue rescans on eligible remote machines"
				: "Fetch and recheck local repositories",
			disabledByConfig: false,
		};
	}

	if (machineFilter === localMachineId) {
		return {
			label: isRefreshing ? "Refreshing..." : "Fetch & Recheck",
			title: "Fetch and recheck local repositories only",
			disabledByConfig: false,
		};
	}

	const targetName =
		machines.find((m) => m.machineId === machineFilter)?.displayName ?? machineFilter;
	return {
		label: queueingRemote ? "Queueing..." : isRefreshing ? "Refreshing..." : "Fetch & Recheck",
		title: canQueueRemote
			? `Queue a remote fetch and rescan on ${targetName}`
			: "Cloudflare Worker sync is required to queue remote rescans",
		disabledByConfig: !canQueueRemote,
	};
}
