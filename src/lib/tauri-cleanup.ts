import { invoke } from "@tauri-apps/api/core";
import type {
	BatchCleanupWorktreesOutcome,
	DeleteBranchOutcome,
	DropStashOutcome,
	PlanFileContent,
	PlanStatusUpdateOutcome,
	RemoveWorktreeOutcome,
	StashInspection,
	WorkerAttentionChangesResponse,
	WorkerAttentionSnooze,
	WorkerPlansResponse,
	WritablePlanStatus,
} from "@/types/cleanup";
import { isPlanFileContent, isPlanStatusUpdateOutcome } from "@/types/cleanup";
import { isWorkerConfig, type WorkerConfig } from "@/types/worker";

export function inspectStash(path: string, stashRef: string): Promise<StashInspection> {
	return invoke<StashInspection>("inspect_stash_cmd", {
		path,
		stashRef,
	});
}

export function dropStash(
	path: string,
	stashRef: string,
	expectedSha: string,
): Promise<DropStashOutcome> {
	return invoke<DropStashOutcome>("drop_stash_cmd", {
		path,
		stashRef,
		expectedSha,
	});
}

export function removeSafeWorktree(
	path: string,
	worktreePath: string,
	deleteMergedBranch = false,
): Promise<RemoveWorktreeOutcome> {
	return invoke<RemoveWorktreeOutcome>("remove_safe_worktree_cmd", {
		path,
		worktreePath,
		deleteMergedBranch,
	});
}

export function batchRemoveSafeWorktrees(
	path: string,
	worktreePaths: string[],
	deleteMergedBranches = false,
): Promise<BatchCleanupWorktreesOutcome> {
	return invoke<BatchCleanupWorktreesOutcome>("batch_remove_safe_worktrees_cmd", {
		path,
		worktreePaths,
		deleteMergedBranches,
	});
}

export function deleteMergedBranch(path: string, branchName: string): Promise<DeleteBranchOutcome> {
	return invoke<DeleteBranchOutcome>("delete_merged_branch_cmd", {
		path,
		branchName,
	});
}

export function workerFetchAttentionChanges(
	since: number,
	machineId?: string,
	limit = 50,
): Promise<WorkerAttentionChangesResponse> {
	return invoke<WorkerAttentionChangesResponse>("worker_fetch_attention_changes", {
		since,
		machineId: machineId ?? null,
		limit,
	});
}

export function workerSnoozeAttention(
	itemKey: string,
	days = 30,
	reason = "",
): Promise<WorkerAttentionSnooze> {
	return invoke<WorkerAttentionSnooze>("worker_snooze_attention", {
		itemKey,
		days,
		reason,
	});
}

export function workerUnsnoozeAttention(itemKey: string): Promise<boolean> {
	return invoke<boolean>("worker_unsnooze_attention", {
		itemKey,
	});
}

export function workerFetchPlans(
	machineId?: string,
	includeHandoffs = false,
): Promise<WorkerPlansResponse> {
	return invoke<WorkerPlansResponse>("worker_fetch_plans", {
		machineId: machineId ?? null,
		includeHandoffs,
	});
}

export async function workerToggleRepoAutoFetch(
	repoKey: string,
	enabled: boolean,
): Promise<WorkerConfig> {
	const raw = await invoke<unknown>("worker_toggle_repo_auto_fetch", {
		repoKey,
		enabled,
	});
	if (!isWorkerConfig(raw)) {
		throw new Error("worker_toggle_repo_auto_fetch returned an invalid WorkerConfig payload");
	}
	return raw;
}

export async function updateLocalPlanStatus(
	repoPath: string,
	relPath: string,
	newStatus: WritablePlanStatus,
): Promise<PlanStatusUpdateOutcome> {
	const raw = await invoke<unknown>("update_plan_status_cmd", {
		repoPath,
		relPath,
		newStatus,
	});
	if (!isPlanStatusUpdateOutcome(raw)) {
		throw new Error("update_plan_status_cmd returned an invalid PlanStatusUpdateOutcome payload");
	}
	return raw;
}

export async function readLocalPlanFile(
	repoPath: string,
	relPath: string,
): Promise<PlanFileContent> {
	const raw = await invoke<unknown>("read_plan_file_cmd", {
		repoPath,
		relPath,
	});
	if (!isPlanFileContent(raw)) {
		throw new Error("read_plan_file_cmd returned an invalid PlanFileContent payload");
	}
	return raw;
}

export async function openLocalPlanFile(repoPath: string, relPath: string): Promise<string> {
	const raw = await invoke<unknown>("open_plan_file_cmd", {
		repoPath,
		relPath,
	});
	if (typeof raw !== "string") {
		throw new Error("open_plan_file_cmd returned an invalid path payload");
	}
	return raw;
}
