import type { RepoRow } from "@/hooks/useRepos";
import { workingTreeDirtyCount } from "@/types/snapshot";

export interface MachineReposInput {
	machineId: string;
	displayName: string;
	os?: string;
	repos: RepoRow[];
}

export interface CompareMachineRow {
	machineId: string;
	displayName: string;
	repo: RepoRow;
	dirtyCount: number;
	stashCount: number;
	worktreeCount: number;
	planFileCount: number;
}

export type CompareDiffReason = "branch" | "commit" | "unpushed" | "dirty" | "stashes" | "missing";

export interface CompareGroup {
	repoKey: string;
	name: string;
	differs: boolean;
	diffReasons: CompareDiffReason[];
	missingMachines: string[];
	entries: CompareMachineRow[];
}

function repoDirtyCount(repo: RepoRow): number {
	if (repo.workingTree) {
		return workingTreeDirtyCount(repo.workingTree);
	}
	return repo.hasUncommitted ? 1 : 0;
}

function effectiveCompareKey(machineId: string, repo: RepoRow): string {
	if (repo.repoKey && repo.repoKey.trim().length > 0) {
		return repo.repoKey;
	}
	return `local:${machineId}:${repo.localPath ?? repo.name}`;
}

export function buildCompareGroups(machines: MachineReposInput[]): CompareGroup[] {
	const grouped = new Map<string, { name: string; entries: CompareMachineRow[] }>();

	for (const machine of machines) {
		for (const repo of machine.repos) {
			const key = effectiveCompareKey(machine.machineId, repo);
			const existing = grouped.get(key);
			const entry: CompareMachineRow = {
				machineId: machine.machineId,
				displayName: machine.displayName,
				repo,
				dirtyCount: repoDirtyCount(repo),
				stashCount: repo.stashes?.length ?? 0,
				worktreeCount: repo.worktrees?.length ?? 0,
				planFileCount: repo.workingTree?.plan_files.length ?? 0,
			};
			if (existing) {
				existing.entries.push(entry);
			} else {
				grouped.set(key, { name: repo.name, entries: [entry] });
			}
		}
	}

	const groups: CompareGroup[] = [];
	for (const [repoKey, group] of grouped.entries()) {
		const presentIds = new Set(group.entries.map((e) => e.machineId));
		const missingMachines = machines
			.filter((m) => !presentIds.has(m.machineId))
			.map((m) => m.displayName);

		const branches = new Set(group.entries.map((e) => e.repo.currentBranch ?? ""));
		const shas = new Set(
			group.entries
				.map((e) => e.repo.lastCommitSha ?? null)
				.filter((s): s is string => s !== null && s.length > 0),
		);
		const hasUnpushed = group.entries.some((e) => e.repo.aheadCount > 0);
		const hasDirty = group.entries.some((e) => e.dirtyCount > 0);
		const hasStashes = group.entries.some((e) => e.stashCount > 0);

		const diffReasons: CompareDiffReason[] = [];
		if (branches.size > 1) diffReasons.push("branch");
		if (shas.size > 1) diffReasons.push("commit");
		if (hasUnpushed) diffReasons.push("unpushed");
		if (hasDirty) diffReasons.push("dirty");
		if (hasStashes) diffReasons.push("stashes");
		if (machines.length > 1 && missingMachines.length > 0) diffReasons.push("missing");

		groups.push({
			repoKey,
			name: group.name,
			differs: diffReasons.length > 0,
			diffReasons,
			missingMachines,
			entries: group.entries,
		});
	}

	groups.sort((a, b) => {
		if (a.differs !== b.differs) return a.differs ? -1 : 1;
		return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
	});
	return groups;
}
