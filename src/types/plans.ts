import type { RepoRow } from "@/hooks/useRepos";
import type { WorkerPlanItem } from "@/types/cleanup";
import type { MachineReposInput } from "@/types/compare";

export interface GroupedPlanMachine {
	machineId: string;
	displayName: string;
	openTasks: number;
	doneTasks: number;
	modifiedAt: number;
	committed: boolean;
	title: string | null;
}

export interface GroupedPlanItem {
	groupKey: string;
	repoKey: string;
	repoName: string;
	path: string;
	title: string | null;
	pinned: boolean;
	isHandoff: boolean;
	openTasks: number;
	doneTasks: number;
	modifiedAt: number;
	hasUncommitted: boolean;
	allUncommitted: boolean;
	countsDiffer: boolean;
	primaryMachineId: string;
	machines: GroupedPlanMachine[];
}

export interface GroupPlansOptions {
	machineDisplayNames?: ReadonlyMap<string, string>;
	localMachineId?: string;
}

interface PlanBucketEntry {
	plan: WorkerPlanItem;
	displayPath: string;
}

export function normalizePlanPath(path: string): string {
	return path.replace(/\\/g, "/").trim().toLowerCase();
}

export function planGroupKey(repoKey: string, path: string): string {
	return `${repoKey.trim().toLowerCase()}::${normalizePlanPath(path)}`;
}

function toDisplayPath(path: string): string {
	return path.replace(/\\/g, "/").trim();
}

function compareByName(a: string, b: string): number {
	return a.localeCompare(b, undefined, { sensitivity: "base" });
}

function isPreferredSameMachineCandidate(next: WorkerPlanItem, prev: WorkerPlanItem): boolean {
	if (next.modified_at !== prev.modified_at) {
		return next.modified_at > prev.modified_at;
	}
	return next.open_tasks > prev.open_tasks;
}

function pickPrimaryMachine(
	machines: GroupedPlanMachine[],
	localMachineId?: string,
): GroupedPlanMachine {
	const first = machines[0];
	if (!first) {
		throw new Error("pickPrimaryMachine called with an empty machines list");
	}
	const uncommitted = machines.filter((m) => !m.committed);
	if (uncommitted.length > 0) {
		const localUncommitted = localMachineId
			? uncommitted.find((m) => m.machineId === localMachineId)
			: undefined;
		if (localUncommitted) return localUncommitted;
		return uncommitted.reduce((best, cur) => {
			if (cur.modifiedAt !== best.modifiedAt) {
				return cur.modifiedAt > best.modifiedAt ? cur : best;
			}
			return cur.openTasks > best.openTasks ? cur : best;
		});
	}

	const localEntry = localMachineId
		? machines.find((m) => m.machineId === localMachineId)
		: undefined;
	if (localEntry) return localEntry;

	return machines.reduce((best, cur) => {
		if (cur.openTasks !== best.openTasks) {
			return cur.openTasks > best.openTasks ? cur : best;
		}
		return cur.modifiedAt > best.modifiedAt ? cur : best;
	});
}

export function groupPlansAcrossMachines(
	plans: WorkerPlanItem[],
	options: GroupPlansOptions = {},
): GroupedPlanItem[] {
	const { machineDisplayNames, localMachineId } = options;
	const buckets = new Map<string, Map<string, PlanBucketEntry>>();

	for (const plan of plans) {
		const key = planGroupKey(plan.repo_key, plan.path);
		let byMachine = buckets.get(key);
		if (!byMachine) {
			byMachine = new Map<string, PlanBucketEntry>();
			buckets.set(key, byMachine);
		}
		const existing = byMachine.get(plan.machine_id);
		if (!existing || isPreferredSameMachineCandidate(plan, existing.plan)) {
			byMachine.set(plan.machine_id, {
				plan,
				displayPath: toDisplayPath(plan.path),
			});
		}
	}

	const grouped: GroupedPlanItem[] = [];
	for (const [groupKey, byMachine] of buckets.entries()) {
		const entries = Array.from(byMachine.values());
		const machines: GroupedPlanMachine[] = entries.map(({ plan }) => ({
			machineId: plan.machine_id,
			displayName: machineDisplayNames?.get(plan.machine_id) ?? plan.machine_id,
			openTasks: plan.open_tasks,
			doneTasks: plan.done_tasks,
			modifiedAt: plan.modified_at,
			committed: plan.committed,
			title: plan.title,
		}));

		machines.sort((a, b) => {
			if (localMachineId) {
				const aLocal = a.machineId === localMachineId;
				const bLocal = b.machineId === localMachineId;
				if (aLocal !== bLocal) return aLocal ? -1 : 1;
			}
			const byDisplay = compareByName(a.displayName, b.displayName);
			if (byDisplay !== 0) return byDisplay;
			return compareByName(a.machineId, b.machineId);
		});

		const primary = pickPrimaryMachine(machines, localMachineId);
		const primaryBucket = byMachine.get(primary.machineId) ?? entries[0];
		if (!primaryBucket) continue;

		const firstNonNullTitle =
			primary.title ?? machines.find((m) => m.title !== null)?.title ?? null;

		let openTasks = 0;
		let doneTasks = 0;
		let modifiedAt = 0;
		let pinned = false;
		let isHandoff = false;
		let hasUncommitted = false;
		let allUncommitted = true;

		for (const { plan } of entries) {
			if (plan.open_tasks > openTasks) openTasks = plan.open_tasks;
			if (plan.done_tasks > doneTasks) doneTasks = plan.done_tasks;
			if (plan.modified_at > modifiedAt) modifiedAt = plan.modified_at;
			if (plan.pinned) pinned = true;
			if (plan.is_handoff) isHandoff = true;
			if (!plan.committed) hasUncommitted = true;
			else allUncommitted = false;
		}

		const countsDiffer =
			machines.length > 1 &&
			machines.some((m) => m.openTasks !== primary.openTasks || m.doneTasks !== primary.doneTasks);

		grouped.push({
			groupKey,
			repoKey: primaryBucket.plan.repo_key,
			repoName: primaryBucket.plan.repo_name,
			path: primaryBucket.displayPath,
			title: firstNonNullTitle,
			pinned,
			isHandoff,
			openTasks,
			doneTasks,
			modifiedAt,
			hasUncommitted,
			allUncommitted,
			countsDiffer,
			primaryMachineId: primary.machineId,
			machines,
		});
	}

	grouped.sort((a, b) => {
		if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
		if (a.openTasks !== b.openTasks) return b.openTasks - a.openTasks;
		if (a.modifiedAt !== b.modifiedAt) return b.modifiedAt - a.modifiedAt;
		const byRepo = compareByName(a.repoName, b.repoName);
		if (byRepo !== 0) return byRepo;
		return compareByName(a.path, b.path);
	});

	return grouped;
}

function repoKeyForCount(machineId: string, repo: RepoRow): string {
	const explicit = repo.repoKey?.trim().toLowerCase();
	if (explicit) return explicit;
	return `local:${machineId}:${repo.localPath ?? repo.name}`;
}

export function countDistinctOpenPlans(
	compareMachines: MachineReposInput[],
	fallbackRepos: RepoRow[],
): number {
	const keys = new Set<string>();

	if (compareMachines.length > 0) {
		for (const machine of compareMachines) {
			for (const repo of machine.repos) {
				const repoKey = repoKeyForCount(machine.machineId, repo);
				for (const plan of repo.plans ?? []) {
					if (!plan.is_handoff && plan.open_tasks > 0) {
						keys.add(planGroupKey(repoKey, plan.path));
					}
				}
			}
		}
		return keys.size;
	}

	for (const repo of fallbackRepos) {
		const repoKey = repoKeyForCount("local", repo);
		for (const plan of repo.plans ?? []) {
			if (!plan.is_handoff && plan.open_tasks > 0) {
				keys.add(planGroupKey(repoKey, plan.path));
			}
		}
	}
	return keys.size;
}
