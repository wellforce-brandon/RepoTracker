import { invoke } from "@tauri-apps/api/core";
import {
	isPlanMergeOutcome,
	isPlanTagsWriteOutcome,
	isWorkerOverlapsResponse,
	isWorkerTagProposalsResponse,
	isWorkerTagsResponse,
	type PlanMergeOutcome,
	type PlanTagsWriteOutcome,
	type WorkerOverlapsResponse,
	type WorkerTagProposalsResponse,
	type WorkerTagsResponse,
} from "@/types/tags";

export async function writeLocalPlanTags(
	repoPath: string,
	relPath: string,
	tags: string[],
): Promise<PlanTagsWriteOutcome> {
	const raw: unknown = await invoke("write_plan_tags_cmd", { repoPath, relPath, tags });
	if (!isPlanTagsWriteOutcome(raw)) {
		throw new Error("Unexpected response from write_plan_tags_cmd.");
	}
	return raw;
}

export async function mergeLocalPlanItems(params: {
	repoPath: string;
	sourceRelPath: string;
	targetRelPath: string;
	items: string[];
	markSourceSuperseded?: boolean;
}): Promise<PlanMergeOutcome> {
	const raw: unknown = await invoke("merge_plan_items_cmd", {
		repoPath: params.repoPath,
		sourceRelPath: params.sourceRelPath,
		targetRelPath: params.targetRelPath,
		items: params.items,
		markSourceSuperseded: params.markSourceSuperseded ?? true,
	});
	if (!isPlanMergeOutcome(raw)) {
		throw new Error("Unexpected response from merge_plan_items_cmd.");
	}
	return raw;
}

export async function workerFetchTags(): Promise<WorkerTagsResponse> {
	const raw: unknown = await invoke("worker_fetch_tags");
	if (!isWorkerTagsResponse(raw)) {
		throw new Error("Unexpected response from worker_fetch_tags.");
	}
	return raw;
}

export async function workerFetchTagProposals(
	status = "pending",
): Promise<WorkerTagProposalsResponse> {
	const raw: unknown = await invoke("worker_fetch_tag_proposals", { status });
	if (!isWorkerTagProposalsResponse(raw)) {
		throw new Error("Unexpected response from worker_fetch_tag_proposals.");
	}
	return raw;
}

export async function workerResolveTagProposal(params: {
	action: "approve" | "map" | "reject" | "rename";
	proposalId?: string;
	tagSlug?: string;
	targetSlug?: string;
	newLabel?: string;
}): Promise<unknown> {
	return invoke("worker_resolve_tag_proposal", {
		action: params.action,
		proposalId: params.proposalId ?? null,
		tagSlug: params.tagSlug ?? null,
		targetSlug: params.targetSlug ?? null,
		newLabel: params.newLabel ?? null,
	});
}

export async function workerSetPlanTags(params: {
	repoKey: string;
	path: string;
	planId?: string;
	tags: string[];
	clearManual?: boolean;
}): Promise<unknown> {
	return invoke("worker_set_plan_tags", {
		repoKey: params.repoKey,
		path: params.path,
		planId: params.planId ?? null,
		tags: params.tags,
		clearManual: params.clearManual ?? false,
	});
}

export async function workerFetchOverlaps(repoKey?: string): Promise<WorkerOverlapsResponse> {
	const raw: unknown = await invoke("worker_fetch_overlaps", { repoKey: repoKey ?? null });
	if (!isWorkerOverlapsResponse(raw)) {
		throw new Error("Unexpected response from worker_fetch_overlaps.");
	}
	return raw;
}

export async function workerResolveOverlap(params: {
	planAKey: string;
	planBKey: string;
	action: "not_duplicate" | "snooze" | "mark_superseded";
	snoozeDays?: number;
	reason?: string;
}): Promise<unknown> {
	return invoke("worker_resolve_overlap", {
		planAKey: params.planAKey,
		planBKey: params.planBKey,
		action: params.action,
		snoozeDays: params.snoozeDays ?? null,
		reason: params.reason ?? null,
	});
}
