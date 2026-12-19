import { invoke } from "@tauri-apps/api/core";
import {
	isPrepHandoffBundle,
	isPrepScanReport,
	isPrepT3LaunchResult,
	isRepoPlanOverride,
	isWorkerPrepStateItem,
	isWorkerPrepStatusResponse,
	type PrepHandoffBundle,
	type PrepHandoffMode,
	type PrepScanReport,
	type PrepT3LaunchResult,
	type RepoPlanOverride,
	type WorkerPrepStateItem,
	type WorkerPrepStatusResponse,
} from "@/types/prep";

export async function prepScanRepo(repoPath: string): Promise<PrepScanReport> {
	const raw: unknown = await invoke("prep_scan_repo_cmd", { repoPath });
	if (!isPrepScanReport(raw)) {
		throw new Error("Unexpected response from prep_scan_repo_cmd.");
	}
	return raw;
}

export async function prepBuildHandoff(
	repoPath: string,
	mode: PrepHandoffMode = "initial",
	fromVersion?: number,
): Promise<PrepHandoffBundle> {
	const raw: unknown = await invoke("prep_build_handoff_cmd", {
		repoPath,
		mode,
		fromVersion: fromVersion ?? null,
	});
	if (!isPrepHandoffBundle(raw)) {
		throw new Error("Unexpected response from prep_build_handoff_cmd.");
	}
	return raw;
}

export async function prepLaunchT3(
	repoPath: string,
	repoName: string,
	prompt: string,
	title?: string,
): Promise<PrepT3LaunchResult> {
	const raw: unknown = await invoke("prep_launch_t3_cmd", {
		repoPath,
		repoName,
		prompt,
		title: title ?? null,
	});
	if (!isPrepT3LaunchResult(raw)) {
		throw new Error("Unexpected response from prep_launch_t3_cmd.");
	}
	return raw;
}

export async function prepSetLocalOnly(
	repoKey: string,
	localOnly: boolean,
	countsOnly?: boolean,
	planGlobs?: string[],
	planIgnores?: string[],
): Promise<RepoPlanOverride> {
	const raw: unknown = await invoke("prep_set_local_only_cmd", {
		repoKey,
		localOnly,
		countsOnly: countsOnly ?? null,
		planGlobs: planGlobs ?? null,
		planIgnores: planIgnores ?? null,
	});
	if (!isRepoPlanOverride(raw)) {
		throw new Error("Unexpected response from prep_set_local_only_cmd.");
	}
	return raw;
}

export async function workerFetchPrepStatus(repoKey?: string): Promise<WorkerPrepStatusResponse> {
	const raw: unknown = await invoke("worker_fetch_prep_status", {
		repoKey: repoKey ?? null,
	});
	if (!isWorkerPrepStatusResponse(raw)) {
		throw new Error("Unexpected response from worker_fetch_prep_status.");
	}
	return raw;
}

export async function workerUpdatePrepState(params: {
	repoKey: string;
	state: string;
	branch?: string;
	sentVia?: string;
	conventionVersion?: number;
	notes?: string;
	questionsJson?: string;
}): Promise<WorkerPrepStateItem> {
	const raw: unknown = await invoke("worker_update_prep_state", {
		repoKey: params.repoKey,
		state: params.state,
		branch: params.branch ?? null,
		sentVia: params.sentVia ?? null,
		conventionVersion: params.conventionVersion ?? null,
		notes: params.notes ?? null,
		questionsJson: params.questionsJson ?? null,
	});
	if (!isWorkerPrepStateItem(raw)) {
		throw new Error("Unexpected response from worker_update_prep_state.");
	}
	return raw;
}
