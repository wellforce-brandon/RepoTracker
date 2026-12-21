import type { RepoRow } from "@/hooks/useRepos";
import { isRepoState, type RepoState, repoStateToRepoRow } from "@/types/snapshot";

export interface WorkerConfig {
	machine_id: string;
	display_name: string;
	server_url: string | null;
	has_token: boolean;
	token_source: string;
	redact_subjects: boolean;
	redacted_repos: string[];
	allow_remote_actions?: boolean;
	auto_fetch_repos?: string[];
	auto_fetch_interval_hours?: number;
}

export interface WorkerMachineSummary {
	machine_id: string;
	display_name: string;
	os: string;
	git_version: string | null;
	app_version: string;
	last_seen_at: number;
	last_snapshot_id: string | null;
	scan_interval_secs: number;
	age_secs: number;
	stale: boolean;
	repo_count: number;
	error_count: number;
	dirty_count: number;
	auth_source?: string;
	active_token_count?: number;
	agent_last_seen_at?: number | null;
	agent_online?: boolean;
	allow_remote_actions?: boolean;
	accept_jobs_from?: "any" | "mcp_only" | string[];
	role?: string;
	revoked_at?: number | null;
	revoked_reason?: string | null;
	last_auth_error?: string | null;
}

export interface WorkerMachinesResponse {
	machines: WorkerMachineSummary[];
	server_time: number;
}

export interface WorkerRepoEntry {
	machine_id: string;
	repo_key: string;
	snapshot_id: string;
	received_at: number;
	scanned_at: number;
	dirty_count: number;
	ahead_count: number;
	behind_count: number;
	default_behind_origin: number | null;
	worktree_count: number;
	stash_count: number;
	plan_file_count: number;
	has_error: boolean;
	state: RepoState | null;
}

export interface WorkerReposResponse {
	repos: WorkerRepoEntry[];
	next_cursor: string | null;
}

export interface WorkerAttentionItem {
	item_key: string;
	kind: string;
	machine_id: string;
	repo_key: string;
	ref_name: string | null;
	severity: number;
	age_secs: number;
	reason: string;
	computed_at: number;
	first_seen_at?: number | null;
	snoozed_until?: number | null;
	snooze_reason?: string | null;
}

export interface WorkerAttentionResponse {
	items: WorkerAttentionItem[];
	snoozed_count?: number;
	next_cursor: string | null;
}

export interface WorkerHistoryPoint {
	snapshot_id: string;
	machine_id: string;
	received_at: number;
	scanned_at: number;
	dirty_count: number;
	ahead_count: number;
	behind_count: number;
	default_behind_origin: number | null;
	worktree_count: number;
	stash_count: number;
	plan_file_count: number;
	has_error: boolean;
}

export interface WorkerHistoryResponse {
	repo_key: string;
	points: WorkerHistoryPoint[];
	next_cursor: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
	return typeof value === "string";
}

function isNullableString(value: unknown): value is string | null {
	return value === null || typeof value === "string";
}

function isFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

function isNullableNumber(value: unknown): value is number | null {
	return value === null || isFiniteNumber(value);
}

function isBoolean(value: unknown): value is boolean {
	return typeof value === "boolean";
}

export function isWorkerConfig(value: unknown): value is WorkerConfig {
	if (!isRecord(value)) return false;
	return (
		isString(value.machine_id) &&
		isString(value.display_name) &&
		(value.server_url === undefined || isNullableString(value.server_url)) &&
		isBoolean(value.has_token) &&
		isString(value.token_source) &&
		isBoolean(value.redact_subjects) &&
		Array.isArray(value.redacted_repos) &&
		value.redacted_repos.every(isString) &&
		(value.allow_remote_actions === undefined || isBoolean(value.allow_remote_actions)) &&
		(value.auto_fetch_repos === undefined ||
			(Array.isArray(value.auto_fetch_repos) && value.auto_fetch_repos.every(isString))) &&
		(value.auto_fetch_interval_hours === undefined ||
			isFiniteNumber(value.auto_fetch_interval_hours))
	);
}

export function isWorkerMachineSummary(value: unknown): value is WorkerMachineSummary {
	if (!isRecord(value)) return false;
	return (
		isString(value.machine_id) &&
		isString(value.display_name) &&
		isString(value.os) &&
		(value.git_version === undefined || isNullableString(value.git_version)) &&
		isString(value.app_version) &&
		isFiniteNumber(value.last_seen_at) &&
		(value.last_snapshot_id === undefined || isNullableString(value.last_snapshot_id)) &&
		isFiniteNumber(value.scan_interval_secs) &&
		isFiniteNumber(value.age_secs) &&
		isBoolean(value.stale) &&
		isFiniteNumber(value.repo_count) &&
		isFiniteNumber(value.error_count) &&
		isFiniteNumber(value.dirty_count) &&
		(value.auth_source === undefined || isString(value.auth_source)) &&
		(value.active_token_count === undefined || isFiniteNumber(value.active_token_count)) &&
		(value.agent_last_seen_at === undefined || isNullableNumber(value.agent_last_seen_at)) &&
		(value.agent_online === undefined || isBoolean(value.agent_online)) &&
		(value.allow_remote_actions === undefined || isBoolean(value.allow_remote_actions)) &&
		(value.accept_jobs_from === undefined ||
			value.accept_jobs_from === "any" ||
			value.accept_jobs_from === "mcp_only" ||
			(Array.isArray(value.accept_jobs_from) && value.accept_jobs_from.every(isString))) &&
		(value.role === undefined || isString(value.role)) &&
		(value.revoked_at === undefined || isNullableNumber(value.revoked_at)) &&
		(value.revoked_reason === undefined || isNullableString(value.revoked_reason)) &&
		(value.last_auth_error === undefined || isNullableString(value.last_auth_error))
	);
}

export function isWorkerMachinesResponse(value: unknown): value is WorkerMachinesResponse {
	if (!isRecord(value)) return false;
	return (
		Array.isArray(value.machines) &&
		value.machines.every(isWorkerMachineSummary) &&
		isFiniteNumber(value.server_time)
	);
}

export function isWorkerRepoEntry(value: unknown): value is WorkerRepoEntry {
	if (!isRecord(value)) return false;
	return (
		isString(value.machine_id) &&
		isString(value.repo_key) &&
		isString(value.snapshot_id) &&
		isFiniteNumber(value.received_at) &&
		isFiniteNumber(value.scanned_at) &&
		isFiniteNumber(value.dirty_count) &&
		isFiniteNumber(value.ahead_count) &&
		isFiniteNumber(value.behind_count) &&
		(value.default_behind_origin === undefined || isNullableNumber(value.default_behind_origin)) &&
		isFiniteNumber(value.worktree_count) &&
		isFiniteNumber(value.stash_count) &&
		isFiniteNumber(value.plan_file_count) &&
		isBoolean(value.has_error) &&
		(value.state === null || isRepoState(value.state))
	);
}

export function isWorkerReposResponse(value: unknown): value is WorkerReposResponse {
	if (!isRecord(value)) return false;
	return (
		Array.isArray(value.repos) &&
		value.repos.every(isWorkerRepoEntry) &&
		(value.next_cursor === undefined || isNullableString(value.next_cursor))
	);
}

export function isWorkerAttentionItem(value: unknown): value is WorkerAttentionItem {
	if (!isRecord(value)) return false;
	return (
		isString(value.item_key) &&
		isString(value.kind) &&
		isString(value.machine_id) &&
		isString(value.repo_key) &&
		(value.ref_name === undefined || isNullableString(value.ref_name)) &&
		isFiniteNumber(value.severity) &&
		isFiniteNumber(value.age_secs) &&
		isString(value.reason) &&
		isFiniteNumber(value.computed_at)
	);
}

export function isWorkerAttentionResponse(value: unknown): value is WorkerAttentionResponse {
	if (!isRecord(value)) return false;
	return (
		Array.isArray(value.items) &&
		value.items.every(isWorkerAttentionItem) &&
		(value.next_cursor === undefined || isNullableString(value.next_cursor))
	);
}

export function isWorkerHistoryPoint(value: unknown): value is WorkerHistoryPoint {
	if (!isRecord(value)) return false;
	return (
		isString(value.snapshot_id) &&
		isString(value.machine_id) &&
		isFiniteNumber(value.received_at) &&
		isFiniteNumber(value.scanned_at) &&
		isFiniteNumber(value.dirty_count) &&
		isFiniteNumber(value.ahead_count) &&
		isFiniteNumber(value.behind_count) &&
		(value.default_behind_origin === undefined || isNullableNumber(value.default_behind_origin)) &&
		isFiniteNumber(value.worktree_count) &&
		isFiniteNumber(value.stash_count) &&
		isFiniteNumber(value.plan_file_count) &&
		isBoolean(value.has_error)
	);
}

export function isWorkerHistoryResponse(value: unknown): value is WorkerHistoryResponse {
	if (!isRecord(value)) return false;
	return (
		isString(value.repo_key) &&
		Array.isArray(value.points) &&
		value.points.every(isWorkerHistoryPoint) &&
		(value.next_cursor === undefined || isNullableString(value.next_cursor))
	);
}

export function workerRepoEntryToRepoRow(entry: WorkerRepoEntry, index: number): RepoRow {
	if (entry.state) {
		return repoStateToRepoRow(entry.state, index);
	}
	const shortName = entry.repo_key.split("/").pop() || entry.repo_key;
	return {
		id: -(index + 1),
		name: shortName,
		localPath: null,
		githubUrl: entry.repo_key.startsWith("github.com/") ? `https://${entry.repo_key}` : null,
		defaultBranch: "main",
		currentBranch: null,
		syncStatus: entry.has_error
			? "unknown"
			: entry.ahead_count > 0 && entry.behind_count > 0
				? "diverged"
				: entry.ahead_count > 0
					? "ahead"
					: entry.behind_count > 0
						? "behind"
						: "synced",
		aheadCount: entry.ahead_count,
		behindCount: entry.behind_count,
		hasUncommitted: entry.dirty_count > 0,
		lastCommitDate: null,
		lastCommitMessage: null,
		primaryLanguage: null,
		description: null,
		cloneUrl: null,
		notes: null,
		tags: [],
		repoKey: entry.repo_key,
		defaultBehindOrigin: entry.default_behind_origin,
		isRemote: true,
	};
}

export function formatCacheAge(
	fetchedAtUnix: number,
	nowUnix = Math.floor(Date.now() / 1000),
): string {
	const diff = Math.max(0, nowUnix - fetchedAtUnix);
	if (diff < 60) return "just now";
	const mins = Math.floor(diff / 60);
	if (mins < 60) return `${mins}m ago`;
	const hours = Math.floor(mins / 60);
	if (hours < 24) return `${hours}h ago`;
	const days = Math.floor(hours / 24);
	return `${days}d ago`;
}

export function formatAgeDuration(ageSecs: number): string {
	const safe = Math.max(0, Math.floor(ageSecs));
	if (safe < 60) return "<1m";
	const mins = Math.floor(safe / 60);
	if (mins < 60) return `${mins}m`;
	const hours = Math.floor(mins / 60);
	if (hours < 24) return `${hours}h`;
	const days = Math.floor(hours / 24);
	return `${days}d`;
}

export function formatJobPolicyLabel(policy: WorkerMachineSummary["accept_jobs_from"]): string {
	if (!policy || policy === "any") return "Any machine";
	if (policy === "mcp_only") return "MCP only";
	return policy.length === 0 ? "None" : policy.join(", ");
}

export function jobPolicySelectValue(policy: WorkerMachineSummary["accept_jobs_from"]): string {
	if (!policy || policy === "any") return "any";
	return policy === "mcp_only" ? "mcp_only" : "self";
}

export function formatMachineAuthLabel(source?: string, count?: number): string {
	const n = typeof count === "number" ? ` (${count})` : "";
	if (source === "d1") return `D1 Token${n}`;
	if (source === "env_secret") return `Worker Secret${n}`;
	return source === "both" ? `D1 + Secret${n}` : "No active token";
}
