import { invoke } from "@tauri-apps/api/core";

export interface PinnedReposResponse {
	pinned_repos: Array<{ repo_key: string; pinned_at: number; pinned_by: string }>;
	repo_keys: string[];
	count: number;
	server_time: number;
}

export interface PinReposResponse {
	pinned: string[];
	count: number;
	total_pinned: number;
}

export interface UnpinReposResponse {
	unpinned: string[];
	removed_count: number;
	total_pinned: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function workerListPinnedRepos(): Promise<PinnedReposResponse> {
	const raw: unknown = await invoke("worker_list_pinned_repos");
	if (!isRecord(raw) || !Array.isArray(raw.repo_keys)) {
		throw new Error("Invalid response returned by worker_list_pinned_repos");
	}
	return raw as unknown as PinnedReposResponse;
}

export async function workerPinRepos(repoKeys: string[]): Promise<PinReposResponse> {
	const raw: unknown = await invoke("worker_pin_repos", { repoKeys });
	if (!isRecord(raw) || !Array.isArray(raw.pinned)) {
		throw new Error("Invalid response returned by worker_pin_repos");
	}
	return raw as unknown as PinReposResponse;
}

export async function workerUnpinRepos(repoKeys: string[]): Promise<UnpinReposResponse> {
	const raw: unknown = await invoke("worker_unpin_repos", { repoKeys });
	if (!isRecord(raw) || !Array.isArray(raw.unpinned)) {
		throw new Error("Invalid response returned by worker_unpin_repos");
	}
	return raw as unknown as UnpinReposResponse;
}
