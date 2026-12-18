import type { RepoRow } from "@/hooks/useRepos";
import { getRepoPinKey, normalizeGithubUrlToKey, partitionPinned } from "@/lib/pinned-repos";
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
	const explicit = repo.repoKey?.trim().toLowerCase();
	if (explicit) {
		return explicit;
	}
	const fromUrl = normalizeGithubUrlToKey(repo.githubUrl ?? repo.cloneUrl);
	if (fromUrl) {
		return fromUrl;
	}
	return `local:${machineId}:${repo.localPath ?? repo.name}`;
}

export function isGithubOnlyRepo(repo: RepoRow): boolean {
	return repo.syncStatus === "remote_only";
}

export function countGithubOnlyRepos(machines: MachineReposInput[]): number {
	let count = 0;
	for (const machine of machines) {
		for (const repo of machine.repos) {
			if (isGithubOnlyRepo(repo)) count += 1;
		}
	}
	return count;
}

export function filterMachinesForCompare(
	machines: MachineReposInput[],
	hideGithubOnly: boolean,
): MachineReposInput[] {
	if (!hideGithubOnly) return machines;
	return machines.map((machine) => ({
		...machine,
		repos: machine.repos.filter((repo) => !isGithubOnlyRepo(repo)),
	}));
}

export function isCompareGroupPinned(
	group: CompareGroup,
	pinnedKeys: ReadonlySet<string>,
): boolean {
	if (pinnedKeys.size === 0) return false;
	if (pinnedKeys.has(group.repoKey.trim().toLowerCase())) return true;
	return group.entries.some((entry) => pinnedKeys.has(getRepoPinKey(entry.repo)));
}

export function sortCompareGroupsWithPins(
	groups: readonly CompareGroup[],
	pinnedKeys: ReadonlySet<string>,
): CompareGroup[] {
	if (pinnedKeys.size === 0) return [...groups];
	return partitionPinned(groups, (group) => isCompareGroupPinned(group, pinnedKeys));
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
		const clonedEntries = group.entries.filter((e) => !isGithubOnlyRepo(e.repo));
		const diffReasons: CompareDiffReason[] = [];
		let missingMachines: string[] = [];

		if (clonedEntries.length > 0) {
			const clonedIds = new Set(clonedEntries.map((e) => e.machineId));
			missingMachines = machines
				.filter((m) => !clonedIds.has(m.machineId))
				.map((m) => m.displayName);

			const branches = new Set(clonedEntries.map((e) => e.repo.currentBranch ?? ""));
			const shas = new Set(
				clonedEntries
					.map((e) => e.repo.lastCommitSha ?? null)
					.filter((s): s is string => s !== null && s.length > 0),
			);
			const hasUnpushed = clonedEntries.some((e) => e.repo.aheadCount > 0);
			const hasDirty = clonedEntries.some((e) => e.dirtyCount > 0);
			const hasStashes = clonedEntries.some((e) => e.stashCount > 0);

			if (branches.size > 1) diffReasons.push("branch");
			if (shas.size > 1) diffReasons.push("commit");
			if (hasUnpushed) diffReasons.push("unpushed");
			if (hasDirty) diffReasons.push("dirty");
			if (hasStashes) diffReasons.push("stashes");
			if (machines.length > 1 && missingMachines.length > 0) diffReasons.push("missing");
		}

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
