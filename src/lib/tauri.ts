import { invoke } from "@tauri-apps/api/core";
import { isSnapshot, type Snapshot } from "@/types/snapshot";

export interface LocalRepoInfo {
	path: string;
	name: string;
	current_branch: string | null;
	local_commit_hash: string | null;
	local_commit_message: string | null;
	local_commit_date: string | null;
	remote_commit_hash: string | null;
	ahead_count: number;
	behind_count: number;
	has_uncommitted: boolean;
	remote_url: string | null;
	default_branch: string;
}

export interface GitHubRepo {
	name: string;
	full_name: string;
	html_url: string;
	clone_url: string;
	ssh_url: string;
	default_branch: string;
	language: string | null;
	description: string | null;
}

export interface GhStatus {
	installed: boolean;
	authenticated: boolean;
	username: string | null;
}

export function scanDirectoriesSequential(
	directories: string[],
	excluded?: string[],
): Promise<LocalRepoInfo[]> {
	return invoke<LocalRepoInfo[]>("scan_directories_sequential", {
		directories,
		excluded: excluded ?? null,
	});
}

export interface SyncDiscoveredPayload {
	repos: Array<{ path: string; name: string }>;
	total: number;
}

export interface SyncRepoStatusPayload {
	path: string;
	name: string;
	status: "fetching" | "checking" | "complete" | "error";
	error_message: string | null;
	index: number;
	total: number;
}

export interface SyncCompletePayload {
	total: number;
	success_count: number;
	error_count: number;
}

export function scanSingleRepo(path: string): Promise<LocalRepoInfo> {
	return invoke<LocalRepoInfo>("scan_single_repo", { path });
}

export function fetchGithubRepos(): Promise<GitHubRepo[]> {
	return invoke<GitHubRepo[]>("fetch_github_repos");
}

export function checkGhStatus(): Promise<GhStatus> {
	return invoke<GhStatus>("check_gh_status");
}

export interface RepoEntryInfo {
	name: string;
	remote_url: string | null;
}

export function listReposWithRemotes(path: string): Promise<RepoEntryInfo[]> {
	return invoke<RepoEntryInfo[]>("list_repos_with_remotes", { path });
}

export async function scanLocalSnapshot(
	directories: string[],
	excluded?: string[],
	fetch?: boolean,
): Promise<Snapshot> {
	const raw: unknown = await invoke("scan_local_snapshot", {
		directories,
		excluded: excluded ?? null,
		fetch: fetch ?? false,
	});
	if (!isSnapshot(raw)) {
		throw new Error("Invalid snapshot payload returned by scan_local_snapshot");
	}
	return raw;
}

export async function pullSshSnapshot(host: string, remoteCmd?: string): Promise<Snapshot> {
	const raw: unknown = await invoke("pull_ssh_snapshot", {
		host,
		remoteCmd: remoteCmd ?? null,
	});
	if (!isSnapshot(raw)) {
		throw new Error("Invalid snapshot payload returned by pull_ssh_snapshot");
	}
	return raw;
}
