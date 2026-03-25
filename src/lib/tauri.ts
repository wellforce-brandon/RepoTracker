import { invoke } from "@tauri-apps/api/core";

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

export function scanDirectories(directories: string[]): Promise<LocalRepoInfo[]> {
	return invoke<LocalRepoInfo[]>("scan_directories", { directories });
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

export function countReposInDirectory(path: string): Promise<number> {
	return invoke<number>("count_repos_in_directory", { path });
}
