import type { GroupedPlanItem } from "@/types/plans";
import type { WorkerMachineSummary } from "@/types/worker";

export interface RemotePlanHostOption {
	machineId: string;
	displayName: string;
	modifiedAt: number;
	committed: boolean;
	openTasks: number;
	doneTasks: number;
	agentOnline: boolean;
	allowRemoteActions: boolean;
}

const GITHUB_SLUG_RE = /^(?:github\.com\/)?[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/i;

export function isGitHubBackedRepoKey(repoKey: string): boolean {
	const trimmed = repoKey.trim();
	if (!trimmed || trimmed.toLowerCase().startsWith("local:")) return false;
	return GITHUB_SLUG_RE.test(trimmed.replace(/\.git$/i, ""));
}

export function extractWorktreeHint(raw: string | null): string | undefined {
	if (!raw) return undefined;
	const trimmed = raw.trim().replace(/[\\/]+$/, "");
	const seg = trimmed.split(/[\\/]/).pop()?.trim();
	if (!seg || seg === "." || seg === ".." || seg.includes("..") || seg.includes(":")) {
		return undefined;
	}
	return seg;
}

export function buildHostOptions(
	group: GroupedPlanItem,
	machines: WorkerMachineSummary[],
): RemotePlanHostOption[] {
	const byId = new Map<string, WorkerMachineSummary>();
	for (const m of machines) {
		byId.set(m.machine_id.toLowerCase(), m);
	}
	return group.machines.map((gm) => {
		const summary = byId.get(gm.machineId.toLowerCase());
		return {
			machineId: gm.machineId,
			displayName: summary?.display_name ?? gm.displayName,
			modifiedAt: gm.modifiedAt,
			committed: gm.committed,
			openTasks: gm.openTasks,
			doneTasks: gm.doneTasks,
			agentOnline: Boolean(summary?.agent_online),
			allowRemoteActions: summary?.allow_remote_actions !== false,
		};
	});
}

export function pickDefaultRemoteHost(
	options: RemotePlanHostOption[],
	primaryMachineId: string,
): RemotePlanHostOption | null {
	if (options.length === 0) return null;
	const onlineEnabled = options.filter((o) => o.agentOnline && o.allowRemoteActions);
	if (onlineEnabled.length > 0) {
		return (
			[...onlineEnabled].sort((a, b) => {
				if (a.modifiedAt !== b.modifiedAt) return b.modifiedAt - a.modifiedAt;
				if (a.machineId === primaryMachineId) return -1;
				if (b.machineId === primaryMachineId) return 1;
				return 0;
			})[0] ?? null
		);
	}
	return (
		options.find((o) => o.machineId === primaryMachineId) ??
		[...options].sort((a, b) => b.modifiedAt - a.modifiedAt)[0] ??
		null
	);
}

export function formatRemotePlanError(raw: string, machineName: string): string {
	const lower = raw.toLowerCase();
	if (lower.includes("unsupported remote job action") && lower.includes("read_plan_file")) {
		return `Update RepoTracker on ${machineName} to enable remote plan reading.`;
	}
	if (lower.includes("remote_actions_disabled") || lower.includes("allow_remote_actions")) {
		return `Remote actions are disabled on ${machineName}. Enable them in Settings -> Worker & Privacy.`;
	}
	if (lower.includes("redacted")) {
		return `This repository is redacted on ${machineName} and cannot be fetched remotely.`;
	}
	if (lower.includes("counts-only")) {
		return `This repository is configured as counts-only on ${machineName} and cannot be fetched remotely.`;
	}
	if (lower.includes("agent_never_seen") || lower.includes("timed out waiting")) {
		return `${machineName} appears offline. Turn it on or run repotracker agent.`;
	}
	if (
		lower.includes("was not found among discovered plans") ||
		lower.includes("plan file not found")
	) {
		return `Plan file was not found on ${machineName}. Try running a remote rescan.`;
	}
	return raw;
}
