import { invoke } from "@tauri-apps/api/core";
import {
	type CancelRemoteJobResponse,
	type CreateRemoteJobResponse,
	isCancelRemoteJobResponse,
	isCreateRemoteJobResponse,
	isRemoteJobDetailResponse,
	isRemoteJobsListResponse,
	type RemoteJobAction,
	type RemoteJobDetailResponse,
	type RemoteJobsListResponse,
} from "@/types/remote-jobs";

export async function workerCreateRemoteJob(args: {
	machineId: string;
	action: RemoteJobAction;
	repoKeys?: string[];
	fetch?: boolean;
	repoKey?: string;
	title?: string;
	handoffDir?: string;
	saveHandoffFile?: boolean;
	provider?: string;
	model?: string;
	checkOnly?: boolean;
	relPath?: string;
	sourceWorktree?: string;
	ttlMinutes?: number;
}): Promise<CreateRemoteJobResponse> {
	const raw: unknown = await invoke("worker_create_remote_job", {
		machineId: args.machineId,
		action: args.action,
		repoKeys: args.repoKeys ?? null,
		fetch: args.fetch ?? null,
		repoKey: args.repoKey ?? null,
		title: args.title ?? null,
		handoffDir: args.handoffDir ?? null,
		saveHandoffFile: args.saveHandoffFile ?? null,
		provider: args.provider ?? null,
		model: args.model ?? null,
		checkOnly: args.checkOnly ?? null,
		relPath: args.relPath ?? null,
		sourceWorktree: args.sourceWorktree ?? null,
		ttlMinutes: args.ttlMinutes ?? null,
	});
	if (!isCreateRemoteJobResponse(raw)) {
		throw new Error("Invalid response returned by worker_create_remote_job");
	}
	return raw;
}

export async function workerListRemoteJobs(args?: {
	machineId?: string;
	status?: string;
	limit?: number;
	cursor?: string;
}): Promise<RemoteJobsListResponse> {
	const raw: unknown = await invoke("worker_list_remote_jobs", {
		machineId: args?.machineId ?? null,
		status: args?.status ?? null,
		limit: args?.limit ?? null,
		cursor: args?.cursor ?? null,
	});
	if (!isRemoteJobsListResponse(raw)) {
		throw new Error("Invalid response returned by worker_list_remote_jobs");
	}
	return raw;
}

export async function workerGetRemoteJob(jobId: string): Promise<RemoteJobDetailResponse> {
	const raw: unknown = await invoke("worker_get_remote_job", { jobId });
	if (!isRemoteJobDetailResponse(raw)) {
		throw new Error("Invalid response returned by worker_get_remote_job");
	}
	return raw;
}

export async function workerCancelRemoteJob(jobId: string): Promise<CancelRemoteJobResponse> {
	const raw: unknown = await invoke("worker_cancel_remote_job", { jobId });
	if (!isCancelRemoteJobResponse(raw)) {
		throw new Error("Invalid response returned by worker_cancel_remote_job");
	}
	return raw;
}
