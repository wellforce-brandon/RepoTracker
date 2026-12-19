import { useCallback, useEffect, useMemo, useState } from "react";
import type { PendingPlanStatusWrite } from "@/components/dashboard/PlanStatusConfirmModal";
import { updateLocalPlanStatus, workerFetchPlans } from "@/lib/tauri-cleanup";
import type { PlanStatus, WorkerPlanItem, WritablePlanStatus } from "@/types/cleanup";
import {
	buildTriageQueue,
	type GroupedPlanItem,
	groupPlansAcrossMachines,
	suggestTriageAction,
} from "@/types/plans";
import type { Snapshot } from "@/types/snapshot";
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
	const [commitFilter, setCommitFilter] = useState<"all" | "uncommitted" | "committed">("all");
	const [includeReference, setIncludeReference] = useState(false);
	const [query, setQuery] = useState("");
	const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
	const [pendingWrites, setPendingWrites] = useState<PendingPlanStatusWrite[]>([]);
	const [writeBusy, setWriteBusy] = useState(false);
	const [writeError, setWriteError] = useState<string | null>(null);

	const loadPlans = useCallback(async () => {
		if (!workerConfigured) return;
		setLoading(true);
		setError(null);
		try {
			const res = await workerFetchPlans(undefined, includeReference);
			setWorkerPlans(res.plans);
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

	const resolveLocalRepoPath = useCallback(
		(group: GroupedPlanItem): string | null => {
			const byKey = localRepoPathByKey.get(group.repoKey.trim().toLowerCase());
			if (byKey) return byKey;
			return localRepoPathByKey.get(`name:${group.repoName.trim().toLowerCase()}`) ?? null;
		},
		[localRepoPathByKey],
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

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase();
		const base = mode === "triage" ? triageBase : groupedBase;
		return base.filter((g) => {
			if (mode === "all" && !includeReference && g.status === "reference") return false;
			if (statusFilter !== "all" && g.status !== statusFilter) return false;
			if (openOnly && g.openTasks <= 0) return false;
			if (q) {
				const machineNames = g.machines.map((m) => `${m.displayName} ${m.machineId}`).join(" ");
				const hay =
					`${g.repoName} ${g.repoKey} ${g.title ?? ""} ${g.path} ${g.status} ${machineNames}`.toLowerCase();
				if (!hay.includes(q)) return false;
			}
			return true;
		});
	}, [groupedBase, triageBase, mode, includeReference, statusFilter, openOnly, query]);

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
		writeBusy,
		writeError,
		loadPlans,
		resolveLocalRepoPath,
		toggleSelect,
		toggleSelectAll,
		requestSingleWrite,
		requestBulkWrite,
		confirmPendingWrites,
		cancelPendingWrites,
	};
}
