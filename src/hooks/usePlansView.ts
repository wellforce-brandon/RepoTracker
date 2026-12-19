import { useCallback, useEffect, useMemo, useState } from "react";
import type { PendingPlanStatusWrite } from "@/components/dashboard/PlanStatusConfirmModal";
import type { PendingTagWrite } from "@/components/dashboard/WriteTagsConfirmModal";
import { updateLocalPlanStatus, workerFetchPlans } from "@/lib/tauri-cleanup";
import { workerFetchOverlaps, writeLocalPlanTags } from "@/lib/tauri-tags";
import type { PlanStatus, WorkerPlanItem, WritablePlanStatus } from "@/types/cleanup";
import {
	buildTriageQueue,
	type GroupedPlanItem,
	groupPlansAcrossMachines,
	planGroupKey,
	suggestTriageAction,
} from "@/types/plans";
import type { Snapshot } from "@/types/snapshot";
import type { OverlapCluster } from "@/types/tags";
import type { WorkerMachineSummary } from "@/types/worker";

interface UsePlansViewArgs {
	localSnapshot: Snapshot | null;
	localMachineId: string;
	machines: WorkerMachineSummary[];
	workerConfigured: boolean;
	onRefreshLocalPlans?: () => Promise<void>;
}

export function usePlansView({
	localSnapshot,
	localMachineId,
	machines,
	workerConfigured,
	onRefreshLocalPlans,
}: UsePlansViewArgs) {
	const [workerPlans, setWorkerPlans] = useState<WorkerPlanItem[]>([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [mode, setMode] = useState<"all" | "triage">("all");
	const [machineFilter, setMachineFilter] = useState("all");
	const [statusFilter, setStatusFilter] = useState<"all" | PlanStatus>("all");
	const [openOnly, setOpenOnly] = useState(false);
	const [needsReviewOnly, setNeedsReviewOnly] = useState(false);
	const [hasOverlapOnly, setHasOverlapOnly] = useState(false);
	const [overlapClusters, setOverlapClusters] = useState<OverlapCluster[]>([]);
	const [selectedTags, setSelectedTags] = useState<string[]>([]);
	const [commitFilter, setCommitFilter] = useState<"all" | "uncommitted" | "committed">("all");
	const [includeReference, setIncludeReference] = useState(false);
	const [query, setQuery] = useState("");
	const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
	const [pendingWrites, setPendingWrites] = useState<PendingPlanStatusWrite[]>([]);
	const [pendingTagWrite, setPendingTagWrite] = useState<PendingTagWrite | null>(null);
	const [writeBusy, setWriteBusy] = useState(false);
	const [writeError, setWriteError] = useState<string | null>(null);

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
	const openCount = useMemo(() => groupedBase.filter((g) => g.openTasks > 0).length, [groupedBase]);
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
		const base = mode === "triage" ? triageBase : groupedBase;
		return base.filter((g) => {
			if (mode === "all" && !includeReference && g.status === "reference") return false;
			if (statusFilter !== "all" && g.status !== statusFilter) return false;
			if (openOnly && g.openTasks <= 0) return false;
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
		mode,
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

	const requestSingleWrite = useCallback(
		(group: GroupedPlanItem, status: WritablePlanStatus) => {
			const repoPath = resolveLocalRepoPath(group);
			if (!repoPath) return;
			setWriteError(null);
			setPendingWrites([
				{
					repoPath,
					repoName: group.repoName,
					relPath: group.path,
					title: group.title ?? group.path,
					newStatus: status,
				},
			]);
		},
		[resolveLocalRepoPath],
	);

	const requestBulkWrite = useCallback(
		(explicitStatus: WritablePlanStatus | "inferred") => {
			const writes: PendingPlanStatusWrite[] = [];
			for (const g of filtered) {
				if (!selectedKeys.has(g.groupKey) || g.sourceWorktree) continue;
				const repoPath = resolveLocalRepoPath(g);
				if (!repoPath) continue;
				writes.push({
					repoPath,
					repoName: g.repoName,
					relPath: g.path,
					title: g.title ?? g.path,
					newStatus: explicitStatus === "inferred" ? suggestTriageAction(g) : explicitStatus,
				});
			}
			if (writes.length > 0) {
				setWriteError(null);
				setPendingWrites(writes);
			}
		},
		[filtered, selectedKeys, resolveLocalRepoPath],
	);

	const confirmPendingWrites = useCallback(async () => {
		if (pendingWrites.length === 0) return;
		setWriteBusy(true);
		setWriteError(null);
		try {
			for (const item of pendingWrites) {
				await updateLocalPlanStatus(item.repoPath, item.relPath, item.newStatus);
			}
			setPendingWrites([]);
			setSelectedKeys(new Set());
			if (onRefreshLocalPlans) await onRefreshLocalPlans();
			if (workerConfigured) await loadPlans();
		} catch (err) {
			setWriteError(err instanceof Error ? err.message : String(err));
		} finally {
			setWriteBusy(false);
		}
	}, [pendingWrites, onRefreshLocalPlans, workerConfigured, loadPlans]);

	const requestTagWrite = useCallback(
		(group: GroupedPlanItem) => {
			const repoPath = resolveLocalRepoPath(group);
			if (!repoPath) return;
			setWriteError(null);
			setPendingTagWrite({
				repoPath,
				repoName: group.repoName,
				relPath: group.path,
				title: group.title ?? group.path,
				tags: group.tags,
			});
		},
		[resolveLocalRepoPath],
	);

	const confirmPendingTagWrite = useCallback(
		async (tags: string[]) => {
			if (!pendingTagWrite) return;
			setWriteBusy(true);
			setWriteError(null);
			try {
				await writeLocalPlanTags(pendingTagWrite.repoPath, pendingTagWrite.relPath, tags);
				setPendingTagWrite(null);
				if (onRefreshLocalPlans) await onRefreshLocalPlans();
				if (workerConfigured) await loadPlans();
			} catch (err) {
				setWriteError(err instanceof Error ? err.message : String(err));
			} finally {
				setWriteBusy(false);
			}
		},
		[pendingTagWrite, onRefreshLocalPlans, workerConfigured, loadPlans],
	);

	const cancelPendingTagWrite = useCallback(() => {
		if (!writeBusy) {
			setPendingTagWrite(null);
			setWriteError(null);
		}
	}, [writeBusy]);

	const cancelPendingWrites = useCallback(() => {
		if (!writeBusy) {
			setPendingWrites([]);
			setWriteError(null);
		}
	}, [writeBusy]);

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
		openCount,
		filtered,
		selectedKeys,
		visibleWritableKeys,
		pendingWrites,
		pendingTagWrite,
		writeBusy,
		writeError,
		loadPlans,
		resolveLocalRepoPath,
		resolveLocalPlanRoot,
		toggleSelect,
		toggleSelectAll,
		requestSingleWrite,
		requestBulkWrite,
		requestTagWrite,
		confirmPendingTagWrite,
		cancelPendingTagWrite,
		confirmPendingWrites,
		cancelPendingWrites,
	};
}
