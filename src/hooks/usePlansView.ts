import { useCallback, useEffect, useMemo, useState } from "react";
import { workerFetchPlans } from "@/lib/tauri-cleanup";
import { workerFetchOverlaps } from "@/lib/tauri-tags";
import type { PlanStatus, WorkerPlanItem } from "@/types/cleanup";
import {
	buildTriageQueue,
	type GroupedPlanItem,
	groupPlansAcrossMachines,
	isClosedPlanStatus,
	planGroupKey,
} from "@/types/plans";
import type { Snapshot } from "@/types/snapshot";
import type { OverlapCluster } from "@/types/tags";
import type { WorkerMachineSummary } from "@/types/worker";
import { usePlanMutations } from "./usePlanMutations";

export type PlansViewMode = "all" | "triage" | "closed";

interface UsePlansViewArgs {
	localSnapshot: Snapshot | null;
	localMachineId: string;
	machines: WorkerMachineSummary[];
	workerConfigured: boolean;
	onRefreshLocalPlans?: () => Promise<void>;
	onPlansRemoved?: (removedPaths: string[]) => void;
}

export function usePlansView({
	localSnapshot,
	localMachineId,
	machines,
	workerConfigured,
	onRefreshLocalPlans,
	onPlansRemoved,
}: UsePlansViewArgs) {
	const [workerPlans, setWorkerPlans] = useState<WorkerPlanItem[]>([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [mode, setModeState] = useState<PlansViewMode>("all");
	const [machineFilter, setMachineFilter] = useState("all");
	const [statusFilter, setStatusFilter] = useState<"all" | PlanStatus>("all");
	const [openOnly, setOpenOnly] = useState(false);
	const [hideClosed, setHideClosed] = useState(true);
	const [needsReviewOnly, setNeedsReviewOnly] = useState(false);
	const [hasOverlapOnly, setHasOverlapOnly] = useState(false);
	const [overlapClusters, setOverlapClusters] = useState<OverlapCluster[]>([]);
	const [selectedTags, setSelectedTags] = useState<string[]>([]);
	const [commitFilter, setCommitFilter] = useState<"all" | "uncommitted" | "committed">("all");
	const [includeReference, setIncludeReference] = useState(false);
	const [query, setQuery] = useState("");
	const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());

	const clearSelection = useCallback(() => {
		setSelectedKeys(new Set());
	}, []);

	const setMode = useCallback((next: PlansViewMode) => {
		setModeState(next);
		setSelectedKeys(new Set());
	}, []);

	const loadPlans = useCallback(async () => {
		if (!workerConfigured) return;
		setLoading(true);
		setError(null);
		try {
			const [res, overlapsRes] = await Promise.all([
				workerFetchPlans(undefined, includeReference),
				workerFetchOverlaps().catch(() => ({ cluster_count: 0, pair_count: 0, clusters: [] })),
			]);
			setWorkerPlans(res.plans);
			setOverlapClusters(overlapsRes.clusters);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setLoading(false);
		}
	}, [workerConfigured, includeReference]);

	useEffect(() => {
		void loadPlans();
	}, [loadPlans]);

	const localRepoPathByKey = useMemo(() => {
		const map = new Map<string, string>();
		for (const repo of localSnapshot?.repos ?? []) {
			map.set(repo.repo_key.trim().toLowerCase(), repo.path);
			map.set(`name:${repo.name.trim().toLowerCase()}`, repo.path);
		}
		return map;
	}, [localSnapshot]);

	const resolveLocalRepoPathByKey = useCallback(
		(repoKey: string, repoName: string): string | null => {
			const byKey = localRepoPathByKey.get(repoKey.trim().toLowerCase());
			if (byKey) return byKey;
			return localRepoPathByKey.get(`name:${repoName.trim().toLowerCase()}`) ?? null;
		},
		[localRepoPathByKey],
	);

	const resolveLocalRepoPath = useCallback(
		(group: GroupedPlanItem): string | null =>
			resolveLocalRepoPathByKey(group.repoKey, group.repoName),
		[resolveLocalRepoPathByKey],
	);

	const resolveLocalPlanRoot = useCallback(
		(group: GroupedPlanItem): string | null => {
			if (group.sourceWorktree) {
				const hasLocalMachine = group.machines.some((m) => m.machineId === localMachineId);
				return hasLocalMachine ? group.sourceWorktree : null;
			}
			return resolveLocalRepoPath(group);
		},
		[localMachineId, resolveLocalRepoPath],
	);

	const overlapByPlanKey = useMemo(() => {
		const map = new Map<string, OverlapCluster>();
		for (const cluster of overlapClusters) {
			for (const m of cluster.members) {
				map.set(m.plan_key.toLowerCase(), cluster);
				map.set(planGroupKey(m.repo_key, m.path), cluster);
			}
		}
		return map;
	}, [overlapClusters]);

	const getOverlapForGroup = useCallback(
		(group: GroupedPlanItem): OverlapCluster | null =>
			overlapByPlanKey.get(planGroupKey(group.repoKey, group.path)) ?? null,
		[overlapByPlanKey],
	);

	const localPlans = useMemo<WorkerPlanItem[]>(() => {
		if (!localSnapshot) return [];
		const list: WorkerPlanItem[] = [];
		for (const repo of localSnapshot.repos) {
			for (const plan of repo.plans ?? []) {
				if (plan.is_handoff && !includeReference) continue;
				list.push({
					...plan,
					machine_id: localSnapshot.machine.machine_id,
					repo_key: repo.repo_key,
					repo_name: repo.name,
					pinned: false,
					plans_truncated: repo.plans_truncated,
				});
			}
		}
		return list;
	}, [localSnapshot, includeReference]);

	const sourcePlans = workerConfigured ? workerPlans : localPlans;

	const machineDisplayNames = useMemo(() => {
		const map = new Map<string, string>();
		for (const m of machines) map.set(m.machine_id, m.display_name);
		if (localSnapshot?.machine.machine_id && !map.has(localSnapshot.machine.machine_id)) {
			map.set(localSnapshot.machine.machine_id, localSnapshot.machine.display_name);
		}
		return map;
	}, [machines, localSnapshot]);

	const scopedPlans = useMemo(
		() =>
			sourcePlans.filter((p) => {
				if (machineFilter !== "all" && p.machine_id !== machineFilter) return false;
				if (commitFilter === "uncommitted" && p.committed) return false;
				if (commitFilter === "committed" && !p.committed) return false;
				return true;
			}),
		[sourcePlans, machineFilter, commitFilter],
	);

	const groupedBase = useMemo(
		() => groupPlansAcrossMachines(scopedPlans, { machineDisplayNames, localMachineId }),
		[scopedPlans, machineDisplayNames, localMachineId],
	);

	const triageBase = useMemo(() => buildTriageQueue(groupedBase), [groupedBase]);
	const closedBase = useMemo(
		() => groupedBase.filter((g) => isClosedPlanStatus(g.status)),
		[groupedBase],
	);
	const activeTotalCount = useMemo(
		() =>
			groupedBase.filter(
				(g) =>
					(!hideClosed || !isClosedPlanStatus(g.status)) &&
					(includeReference || g.status !== "reference"),
			).length,
		[groupedBase, hideClosed, includeReference],
	);
	const openCount = useMemo(
		() => groupedBase.filter((g) => g.openTasks > 0 && !isClosedPlanStatus(g.status)).length,
		[groupedBase],
	);
	const needsReviewCount = useMemo(
		() => groupedBase.filter((g) => g.needsReview).length,
		[groupedBase],
	);
	const availableTags = useMemo(() => {
		const counts = new Map<string, number>();
		for (const g of groupedBase) {
			for (const t of g.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
		}
		return Array.from(counts.entries())
			.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
			.map(([slug, count]) => ({ slug, count }));
	}, [groupedBase]);

	const toggleTagFilter = useCallback((tag: string) => {
		setSelectedTags((prev) =>
			prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
		);
	}, []);

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase();
		const base = mode === "triage" ? triageBase : mode === "closed" ? closedBase : groupedBase;
		return base.filter((g) => {
			if (mode === "all" && !includeReference && g.status === "reference") return false;
			if (mode === "all" && hideClosed && statusFilter === "all" && isClosedPlanStatus(g.status)) {
				return false;
			}
			if (statusFilter !== "all" && g.status !== statusFilter) return false;
			if (openOnly && (g.openTasks <= 0 || isClosedPlanStatus(g.status))) return false;
			if (needsReviewOnly && !g.needsReview) return false;
			if (hasOverlapOnly && !getOverlapForGroup(g)) return false;
			if (selectedTags.length > 0 && !selectedTags.every((t) => g.tags.includes(t))) return false;
			if (q) {
				const machineNames = g.machines.map((m) => `${m.displayName} ${m.machineId}`).join(" ");
				const hay =
					`${g.repoName} ${g.repoKey} ${g.title ?? ""} ${g.path} ${g.status} ${g.tags.join(" ")} ${machineNames}`.toLowerCase();
				if (!hay.includes(q)) return false;
			}
			return true;
		});
	}, [
		groupedBase,
		triageBase,
		closedBase,
		mode,
		hideClosed,
		includeReference,
		statusFilter,
		openOnly,
		needsReviewOnly,
		hasOverlapOnly,
		getOverlapForGroup,
		selectedTags,
		query,
	]);

	const visibleWritableKeys = useMemo(
		() =>
			filtered
				.filter((g) => !g.sourceWorktree && resolveLocalRepoPath(g) !== null)
				.map((g) => g.groupKey),
		[filtered, resolveLocalRepoPath],
	);

	const visibleSelectedCount = useMemo(() => {
		if (selectedKeys.size === 0) return 0;
		const visibleSet = new Set(visibleWritableKeys);
		let count = 0;
		for (const k of selectedKeys) {
			if (visibleSet.has(k)) count += 1;
		}
		return count;
	}, [selectedKeys, visibleWritableKeys]);

	const toggleSelect = useCallback((groupKey: string) => {
		setSelectedKeys((prev) => {
			const next = new Set(prev);
			if (next.has(groupKey)) next.delete(groupKey);
			else next.add(groupKey);
			return next;
		});
	}, []);

	const toggleSelectAll = useCallback(() => {
		setSelectedKeys((prev) =>
			prev.size === visibleWritableKeys.length ? new Set() : new Set(visibleWritableKeys),
		);
	}, [visibleWritableKeys]);

	const mutations = usePlanMutations({
		filtered,
		selectedKeys,
		clearSelection,
		resolveLocalRepoPath,
		workerConfigured,
		loadPlans,
		onRefreshLocalPlans,
		onPlansRemoved,
	});

	return {
		sourcePlans,
		loading,
		error,
		mode,
		setMode,
		machineFilter,
		setMachineFilter,
		statusFilter,
		setStatusFilter,
		openOnly,
		setOpenOnly,
		hideClosed,
		setHideClosed,
		needsReviewOnly,
		setNeedsReviewOnly,
		needsReviewCount,
		hasOverlapOnly,
		setHasOverlapOnly,
		overlapCount: overlapClusters.length,
		getOverlapForGroup,
		resolveLocalRepoPathByKey,
		selectedTags,
		availableTags,
		toggleTagFilter,
		clearTagFilters: () => setSelectedTags([]),
		commitFilter,
		setCommitFilter,
		includeReference,
		setIncludeReference,
		query,
		setQuery,
		groupedBase,
		triageBase,
		closedCount: closedBase.length,
		activeTotalCount,
		openCount,
		filtered,
		selectedKeys,
		visibleWritableKeys,
		visibleSelectedCount,
		loadPlans,
		resolveLocalRepoPath,
		resolveLocalPlanRoot,
		toggleSelect,
		toggleSelectAll,
		clearSelection,
		...mutations,
	};
}
