import { invoke } from "@tauri-apps/api/core";
import {
	type BatchSafePullSummary,
	isBatchSafePullSummary,
	isPullSafetyReport,
	isSafePullOutcome,
	isSavedHandoffFile,
	type PullSafetyReport,
	type SafePullOutcome,
	type SavedHandoffFile,
} from "@/types/pull-safety";
import { isSnapshot, type Snapshot } from "@/types/snapshot";
import {
	isWorkerAttentionResponse,
	isWorkerConfig,
	isWorkerHistoryResponse,
	isWorkerMachinesResponse,
	isWorkerReposResponse,
	type WorkerAttentionResponse,
	type WorkerConfig,
	type WorkerHistoryResponse,
	type WorkerMachinesResponse,
	type WorkerReposResponse,
} from "@/types/worker";
import {
	isMcpTokenCreated,
	isMcpTokensListResponse,
	isPairingCodeCreated,
	isPairingCodesResponse,
	isRemoveMachineResponse,
	isRevokeMachineResponse,
	isRevokeMcpTokenResponse,
	isRevokePairingResponse,
	isUpdateMachineResponse,
	type McpTokenCreated,
	type McpTokensListResponse,
	type PairingCodeCreated,
	type PairingCodesResponse,
	type RemoveMachineResponse,
	type RevokeMachineResponse,
	type RevokeMcpTokenResponse,
	type RevokePairingResponse,
	type UpdateMachineResponse,
} from "@/types/worker-admin";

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

export interface EnvironmentStatus {
	git_installed: boolean;
	git_version: string | null;
	gh_installed: boolean;
	gh_authenticated: boolean;
	gh_username: string | null;
	t3_available: boolean;
	t3_version: string | null;
	machine_id: string;
	display_name: string;
	os: string;
}

export function scanDirectoriesSequential(
	directories: string[],
	excluded?: string[],
	skipFetchPaths?: string[],
): Promise<LocalRepoInfo[]> {
	return invoke<LocalRepoInfo[]>("scan_directories_sequential", {
		directories,
		excluded: excluded ?? null,
		skipFetchPaths: skipFetchPaths ?? null,
	});
}

export interface SyncDiscoveredPayload {
	repos: Array<{ path: string; name: string }>;
	total: number;
}

export interface SyncRepoStatusPayload {
	path: string;
	name: string;
	status: "fetching" | "checking" | "complete" | "skipped" | "error";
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

export function checkEnvironmentStatus(): Promise<EnvironmentStatus> {
	return invoke<EnvironmentStatus>("check_environment_status");
}

export async function syncScannerSetupConfig(params: {
	scanRoots?: string[];
	personalOwners?: string[];
}): Promise<WorkerConfig> {
	const raw = await invoke<unknown>("sync_scanner_setup_config", {
		scanRoots: params.scanRoots ?? null,
		personalOwners: params.personalOwners ?? null,
	});
	if (!isWorkerConfig(raw)) {
		throw new Error("Invalid worker config returned from backend");
	}
	return raw;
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

export async function workerGetConfig(): Promise<WorkerConfig> {
	const raw: unknown = await invoke("worker_get_config");
	if (!isWorkerConfig(raw)) {
		throw new Error("Invalid worker config returned by worker_get_config");
	}
	return raw;
}

export async function workerSaveConfig(args: {
	serverUrl: string | null;
	machineId: string;
	displayName: string;
	redactSubjects: boolean;
	redactedRepos?: string[];
	allowRemoteActions?: boolean;
	autoFetchRepos?: string[];
	autoFetchIntervalHours?: number;
}): Promise<WorkerConfig> {
	const raw: unknown = await invoke("worker_save_config", {
		serverUrl: args.serverUrl,
		machineId: args.machineId,
		displayName: args.displayName,
		redactSubjects: args.redactSubjects,
		redactedRepos: args.redactedRepos ?? null,
		allowRemoteActions: args.allowRemoteActions ?? null,
		autoFetchRepos: args.autoFetchRepos ?? null,
		autoFetchIntervalHours: args.autoFetchIntervalHours ?? null,
	});
	if (!isWorkerConfig(raw)) {
		throw new Error("Invalid worker config returned by worker_save_config");
	}
	return raw;
}

export async function workerToggleRepoRedaction(
	repoKey: string,
	redacted: boolean,
): Promise<WorkerConfig> {
	const raw: unknown = await invoke("worker_toggle_repo_redaction", {
		repoKey,
		redacted,
	});
	if (!isWorkerConfig(raw)) {
		throw new Error("Invalid worker config returned by worker_toggle_repo_redaction");
	}
	return raw;
}

export async function workerSetToken(token: string): Promise<WorkerConfig> {
	const raw: unknown = await invoke("worker_set_token", { token });
	if (!isWorkerConfig(raw)) {
		throw new Error("Invalid worker config returned by worker_set_token");
	}
	return raw;
}

export async function workerClearToken(): Promise<WorkerConfig> {
	const raw: unknown = await invoke("worker_clear_token");
	if (!isWorkerConfig(raw)) {
		throw new Error("Invalid worker config returned by worker_clear_token");
	}
	return raw;
}

export async function workerFetchMachines(): Promise<WorkerMachinesResponse> {
	const raw: unknown = await invoke("worker_fetch_machines");
	if (!isWorkerMachinesResponse(raw)) {
		throw new Error("Invalid response returned by worker_fetch_machines");
	}
	return raw;
}

export async function workerFetchRepos(machineId?: string): Promise<WorkerReposResponse> {
	const raw: unknown = await invoke("worker_fetch_repos", {
		machineId: machineId ?? null,
	});
	if (!isWorkerReposResponse(raw)) {
		throw new Error("Invalid response returned by worker_fetch_repos");
	}
	return raw;
}

export async function workerFetchAttention(
	machineId?: string,
	includeSnoozed = false,
): Promise<WorkerAttentionResponse> {
	const raw: unknown = await invoke("worker_fetch_attention", {
		machineId: machineId ?? null,
		includeSnoozed,
	});
	if (!isWorkerAttentionResponse(raw)) {
		throw new Error("Invalid response returned by worker_fetch_attention");
	}
	return raw;
}

export async function workerFetchHistory(args: {
	repoKey: string;
	machineId?: string;
	limit?: number;
}): Promise<WorkerHistoryResponse> {
	const raw: unknown = await invoke("worker_fetch_history", {
		repoKey: args.repoKey,
		machineId: args.machineId ?? null,
		limit: args.limit ?? null,
	});
	if (!isWorkerHistoryResponse(raw)) {
		throw new Error("Invalid response returned by worker_fetch_history");
	}
	return raw;
}

export async function workerCreatePairingCode(args?: {
	suggestedMachineId?: string | null;
	suggestedDisplayName?: string | null;
	expiresMinutes?: number | null;
}): Promise<PairingCodeCreated> {
	const raw: unknown = await invoke("worker_create_pairing_code", {
		suggestedMachineId: args?.suggestedMachineId ?? null,
		suggestedDisplayName: args?.suggestedDisplayName ?? null,
		expiresMinutes: args?.expiresMinutes ?? null,
	});
	if (!isPairingCodeCreated(raw)) {
		throw new Error("Invalid response returned by worker_create_pairing_code");
	}
	return raw;
}

export async function workerListPairingCodes(): Promise<PairingCodesResponse> {
	const raw: unknown = await invoke("worker_list_pairing_codes");
	if (!isPairingCodesResponse(raw)) {
		throw new Error("Invalid response returned by worker_list_pairing_codes");
	}
	return raw;
}

export async function workerRevokePairingCode(codeId: string): Promise<RevokePairingResponse> {
	const raw: unknown = await invoke("worker_revoke_pairing_code", { codeId });
	if (!isRevokePairingResponse(raw)) {
		throw new Error("Invalid response returned by worker_revoke_pairing_code");
	}
	return raw;
}

export async function workerRedeemPairingCode(args: {
	serverUrl: string;
	code: string;
	machineId: string;
	displayName?: string | null;
}): Promise<WorkerConfig> {
	const raw: unknown = await invoke("worker_redeem_pairing_code", {
		serverUrl: args.serverUrl,
		code: args.code,
		machineId: args.machineId,
		displayName: args.displayName ?? null,
	});
	if (!isWorkerConfig(raw)) {
		throw new Error("Invalid worker config returned by worker_redeem_pairing_code");
	}
	return raw;
}

export async function workerUpdateMachine(args: {
	machineId: string;
	displayName?: string | null;
	scanIntervalSecs?: number | null;
	acceptJobsFrom?: "any" | "mcp_only" | string[] | null;
}): Promise<UpdateMachineResponse> {
	const raw: unknown = await invoke("worker_update_machine", {
		machineId: args.machineId,
		displayName: args.displayName ?? null,
		scanIntervalSecs: args.scanIntervalSecs ?? null,
		acceptJobsFrom: args.acceptJobsFrom ?? null,
	});
	if (!isUpdateMachineResponse(raw)) {
		throw new Error("Invalid response returned by worker_update_machine");
	}
	return raw;
}

export async function workerListMcpTokens(): Promise<McpTokensListResponse> {
	const raw: unknown = await invoke("worker_list_mcp_tokens");
	if (!isMcpTokensListResponse(raw)) {
		throw new Error("Invalid response returned by worker_list_mcp_tokens");
	}
	return raw;
}

export async function workerCreateMcpToken(args: {
	label: string;
	scope: "read" | "write";
}): Promise<McpTokenCreated> {
	const raw: unknown = await invoke("worker_create_mcp_token", {
		label: args.label,
		scope: args.scope,
	});
	if (!isMcpTokenCreated(raw)) {
		throw new Error("Invalid response returned by worker_create_mcp_token");
	}
	return raw;
}

export async function workerRevokeMcpToken(tokenId: string): Promise<RevokeMcpTokenResponse> {
	const raw: unknown = await invoke("worker_revoke_mcp_token", { tokenId });
	if (!isRevokeMcpTokenResponse(raw)) {
		throw new Error("Invalid response returned by worker_revoke_mcp_token");
	}
	return raw;
}

export async function workerRevokeMachineTokens(machineId: string): Promise<RevokeMachineResponse> {
	const raw: unknown = await invoke("worker_revoke_machine_tokens", { machineId });
	if (!isRevokeMachineResponse(raw)) {
		throw new Error("Invalid response returned by worker_revoke_machine_tokens");
	}
	return raw;
}

export async function workerRemoveMachine(machineId: string): Promise<RemoveMachineResponse> {
	const raw: unknown = await invoke("worker_remove_machine", { machineId });
	if (!isRemoveMachineResponse(raw)) {
		throw new Error("Invalid response returned by worker_remove_machine");
	}
	return raw;
}

export async function reviewRepoPullSafety(
	path: string,
	fetch?: boolean,
): Promise<PullSafetyReport> {
	const raw: unknown = await invoke("review_repo_pull_safety_cmd", {
		path,
		fetch: fetch ?? false,
	});
	if (!isPullSafetyReport(raw)) {
		throw new Error("Invalid response returned by review_repo_pull_safety_cmd");
	}
	return raw;
}

export async function safeFastForwardRepo(path: string): Promise<SafePullOutcome> {
	const raw: unknown = await invoke("safe_fast_forward_repo_cmd", { path });
	if (!isSafePullOutcome(raw)) {
		throw new Error("Invalid response returned by safe_fast_forward_repo_cmd");
	}
	return raw;
}

export async function safeStashAndFastForwardRepo(path: string): Promise<SafePullOutcome> {
	const raw: unknown = await invoke("safe_stash_and_fast_forward_repo_cmd", { path });
	if (!isSafePullOutcome(raw)) {
		throw new Error("Invalid response returned by safe_stash_and_fast_forward_repo_cmd");
	}
	return raw;
}

export async function batchSafeFastForwardRepos(paths: string[]): Promise<BatchSafePullSummary> {
	const raw: unknown = await invoke("batch_safe_fast_forward_repos_cmd", { paths });
	if (!isBatchSafePullSummary(raw)) {
		throw new Error("Invalid response returned by batch_safe_fast_forward_repos_cmd");
	}
	return raw;
}

export async function saveRepoHandoffFile(args: {
	path: string;
	repoName: string;
	handoffDir?: string;
	content: string;
}): Promise<SavedHandoffFile> {
	const raw: unknown = await invoke("save_repo_handoff_file_cmd", {
		path: args.path,
		repoName: args.repoName,
		handoffDir: args.handoffDir ?? null,
		content: args.content,
	});
	if (!isSavedHandoffFile(raw)) {
		throw new Error("Invalid response returned by save_repo_handoff_file_cmd");
	}
	return raw;
}
