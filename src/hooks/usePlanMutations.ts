import { useCallback, useState } from "react";
import type {
	PendingPlanCleanup,
	PendingPlanCleanupItem,
	PlanCleanupMode,
} from "@/components/dashboard/PlanCleanupConfirmModal";
import type { PendingPlanStatusWrite } from "@/components/dashboard/PlanStatusConfirmModal";
import type { PendingTagWrite } from "@/components/dashboard/WriteTagsConfirmModal";
import {
	archiveLocalPlanFile,
	deleteLocalPlanFile,
	updateLocalPlanStatus,
} from "@/lib/tauri-cleanup";
import { writeLocalPlanTags } from "@/lib/tauri-tags";
import type { WritablePlanStatus } from "@/types/cleanup";
import { type GroupedPlanItem, suggestTriageAction } from "@/types/plans";

interface UsePlanMutationsArgs {
	filtered: GroupedPlanItem[];
	selectedKeys: Set<string>;
	clearSelection: () => void;
	resolveLocalRepoPath: (group: GroupedPlanItem) => string | null;
	workerConfigured: boolean;
	loadPlans: () => Promise<void>;
	onRefreshLocalPlans?: () => Promise<void>;
	onPlansRemoved?: (removedPaths: string[]) => void;
}

export function usePlanMutations({
	filtered,
	selectedKeys,
	clearSelection,
	resolveLocalRepoPath,
	workerConfigured,
	loadPlans,
	onRefreshLocalPlans,
	onPlansRemoved,
}: UsePlanMutationsArgs) {
	const [pendingWrites, setPendingWrites] = useState<PendingPlanStatusWrite[]>([]);
	const [pendingCleanup, setPendingCleanup] = useState<PendingPlanCleanup | null>(null);
	const [pendingTagWrite, setPendingTagWrite] = useState<PendingTagWrite | null>(null);
	const [writeBusy, setWriteBusy] = useState(false);
	const [writeError, setWriteError] = useState<string | null>(null);

	const requestSingleWrite = useCallback(
		(group: GroupedPlanItem, status: WritablePlanStatus) => {
			if (group.sourceWorktree) return;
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
			clearSelection();
			if (onRefreshLocalPlans) await onRefreshLocalPlans();
			if (workerConfigured) await loadPlans();
		} catch (err) {
			setWriteError(err instanceof Error ? err.message : String(err));
		} finally {
			setWriteBusy(false);
		}
	}, [pendingWrites, clearSelection, onRefreshLocalPlans, workerConfigured, loadPlans]);

	const requestSingleCleanup = useCallback(
		(group: GroupedPlanItem, cleanupMode: PlanCleanupMode) => {
			if (group.sourceWorktree) return;
			const repoPath = resolveLocalRepoPath(group);
			if (!repoPath) return;
			setWriteError(null);
			setPendingCleanup({
				mode: cleanupMode,
				items: [
					{
						repoPath,
						repoName: group.repoName,
						relPath: group.path,
						title: group.title ?? group.path,
						status: group.status,
					},
				],
			});
		},
		[resolveLocalRepoPath],
	);

	const requestBulkCleanup = useCallback(
		(cleanupMode: PlanCleanupMode) => {
			const items: PendingPlanCleanupItem[] = [];
			for (const g of filtered) {
				if (!selectedKeys.has(g.groupKey) || g.sourceWorktree) continue;
				const repoPath = resolveLocalRepoPath(g);
				if (!repoPath) continue;
				items.push({
					repoPath,
					repoName: g.repoName,
					relPath: g.path,
					title: g.title ?? g.path,
					status: g.status,
				});
			}
			if (items.length > 0) {
				setWriteError(null);
				setPendingCleanup({ mode: cleanupMode, items });
			}
		},
		[filtered, selectedKeys, resolveLocalRepoPath],
	);

	const switchPendingCleanupMode = useCallback((nextMode: PlanCleanupMode) => {
		setWriteError(null);
		setPendingCleanup((prev) => (prev ? { ...prev, mode: nextMode } : null));
	}, []);

	const confirmPendingCleanup = useCallback(async () => {
		if (!pendingCleanup || pendingCleanup.items.length === 0) return;
		setWriteBusy(true);
		setWriteError(null);
		try {
			const removedPaths: string[] = [];
			for (const item of pendingCleanup.items) {
				if (pendingCleanup.mode === "archive") {
					await archiveLocalPlanFile(item.repoPath, item.relPath);
				} else {
					await deleteLocalPlanFile(item.repoPath, item.relPath);
				}
				removedPaths.push(item.relPath.replace(/\\/g, "/").toLowerCase());
			}
			setPendingCleanup(null);
			clearSelection();
			onPlansRemoved?.(removedPaths);
			if (onRefreshLocalPlans) await onRefreshLocalPlans();
			if (workerConfigured) await loadPlans();
		} catch (err) {
			setWriteError(err instanceof Error ? err.message : String(err));
		} finally {
			setWriteBusy(false);
		}
	}, [
		pendingCleanup,
		clearSelection,
		onPlansRemoved,
		onRefreshLocalPlans,
		workerConfigured,
		loadPlans,
	]);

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

	const cancelPendingCleanup = useCallback(() => {
		if (!writeBusy) {
			setPendingCleanup(null);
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
		pendingWrites,
		pendingCleanup,
		pendingTagWrite,
		writeBusy,
		writeError,
		requestSingleWrite,
		requestBulkWrite,
		requestSingleCleanup,
		requestBulkCleanup,
		switchPendingCleanupMode,
		requestTagWrite,
		confirmPendingWrites,
		confirmPendingCleanup,
		confirmPendingTagWrite,
		cancelPendingWrites,
		cancelPendingCleanup,
		cancelPendingTagWrite,
	};
}
