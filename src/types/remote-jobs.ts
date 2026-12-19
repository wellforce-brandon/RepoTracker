export type RemoteJobAction =
	| "pull_safe"
	| "rescan"
	| "launch_t3_handoff"
	| "self_update"
	| "read_plan_file";

export type RemoteJobStatus =
	| "pending"
	| "running"
	| "succeeded"
	| "partial"
	| "failed"
	| "completed_late"
	| "cancelled"
	| "expired";

export interface RemoteJobPayload {
	repo_keys?: string[];
	fetch?: boolean;
	repo_key?: string;
	title?: string;
	handoff_dir?: string;
	save_handoff_file?: boolean;
	provider?: string;
	model?: string;
	check_only?: boolean;
	rel_path?: string;
	source_worktree?: string;
}

export interface RemoteJob {
	job_id: string;
	machine_id: string;
	action: RemoteJobAction;
	payload: RemoteJobPayload;
	status: RemoteJobStatus;
	requested_by: string;
	created_at: number;
	expires_at: number;
	started_at: number | null;
	completed_at: number | null;
	result: unknown | null;
	error_message: string | null;
}

export interface CreateRemoteJobResponse {
	job: RemoteJob;
	warning: string | null;
}

export interface RemoteJobsListResponse {
	jobs: RemoteJob[];
	next_cursor: string | null;
	server_time: number;
}

export interface RemoteJobDetailResponse {
	job: RemoteJob;
	server_time: number;
}

export interface CancelRemoteJobResponse {
	cancelled: boolean;
	job: RemoteJob;
}

export interface RemotePullSafeItemResult {
	path: string;
	name: string;
	status: string;
	target_ref?: string | null;
	target_sha?: string | null;
	message: string;
}

export interface RemotePullSafeResult {
	action: "pull_safe";
	snapshot_pushed?: boolean;
	push_warning?: string;
	summary?: {
		total: number;
		pulled_count: number;
		skipped_count: number;
		error_count: number;
		results?: RemotePullSafeItemResult[];
	};
}

export interface RemoteRescanResult {
	action: "rescan";
	repo_count?: number;
	error_count?: number;
	duration_ms?: number;
	pushed?: boolean;
}

export interface RemoteT3HandoffResult {
	action: "launch_t3_handoff";
	repo_key?: string;
	repo_name?: string;
	thread_id?: string;
	project_id?: string | null;
	link?: string | null;
	title?: string | null;
	saved_relative_path?: string | null;
}

export interface RemoteSelfUpdateResult {
	action: "self_update";
	mode?: string;
	current_version?: string;
	previous_version?: string;
	available_version?: string;
	target_version?: string;
	up_to_date?: boolean;
	check_only?: boolean;
	installing?: boolean;
	updated?: boolean;
	behind_commits?: number;
	pulled_commits?: number;
}

export interface RemoteReadPlanResult {
	action: "read_plan_file";
	repo_key: string;
	repo_name: string;
	path: string;
	content: string;
	size_bytes: number;
	truncated: boolean;
	modified_at: number | null;
	machine_id: string;
}

const VALID_ACTIONS = new Set<string>([
	"pull_safe",
	"rescan",
	"launch_t3_handoff",
	"self_update",
	"read_plan_file",
]);
const VALID_STATUSES = new Set<string>([
	"pending",
	"running",
	"succeeded",
	"partial",
	"failed",
	"completed_late",
	"cancelled",
	"expired",
]);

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

export function isRemoteJob(value: unknown): value is RemoteJob {
	if (!isRecord(value)) return false;
	return (
		isString(value.job_id) &&
		isString(value.machine_id) &&
		isString(value.action) &&
		VALID_ACTIONS.has(value.action) &&
		isRecord(value.payload) &&
		isString(value.status) &&
		VALID_STATUSES.has(value.status) &&
		isString(value.requested_by) &&
		isFiniteNumber(value.created_at) &&
		isFiniteNumber(value.expires_at) &&
		isNullableNumber(value.started_at) &&
		isNullableNumber(value.completed_at) &&
		"result" in value &&
		(value.error_message === undefined || isNullableString(value.error_message))
	);
}

export function isCreateRemoteJobResponse(value: unknown): value is CreateRemoteJobResponse {
	if (!isRecord(value)) return false;
	return isRemoteJob(value.job) && (value.warning === undefined || isNullableString(value.warning));
}

export function isRemoteJobsListResponse(value: unknown): value is RemoteJobsListResponse {
	if (!isRecord(value)) return false;
	return (
		Array.isArray(value.jobs) &&
		value.jobs.every(isRemoteJob) &&
		(value.next_cursor === undefined || isNullableString(value.next_cursor)) &&
		isFiniteNumber(value.server_time)
	);
}

export function isRemoteJobDetailResponse(value: unknown): value is RemoteJobDetailResponse {
	if (!isRecord(value)) return false;
	return isRemoteJob(value.job) && isFiniteNumber(value.server_time);
}

export function isCancelRemoteJobResponse(value: unknown): value is CancelRemoteJobResponse {
	if (!isRecord(value)) return false;
	return typeof value.cancelled === "boolean" && isRemoteJob(value.job);
}

export function isActiveRemoteJob(job: RemoteJob): boolean {
	return job.status === "pending" || job.status === "running";
}

export function parsePullSafeResult(result: unknown): RemotePullSafeResult | null {
	if (!isRecord(result) || result.action !== "pull_safe") return null;
	return result as unknown as RemotePullSafeResult;
}

export function parseRescanResult(result: unknown): RemoteRescanResult | null {
	if (!isRecord(result) || result.action !== "rescan") return null;
	return result as unknown as RemoteRescanResult;
}

export function parseT3HandoffResult(result: unknown): RemoteT3HandoffResult | null {
	if (!isRecord(result) || result.action !== "launch_t3_handoff") return null;
	return result as unknown as RemoteT3HandoffResult;
}

export function parseSelfUpdateResult(result: unknown): RemoteSelfUpdateResult | null {
	if (!isRecord(result) || result.action !== "self_update") return null;
	return result as unknown as RemoteSelfUpdateResult;
}

export function isReadPlanJobResult(value: unknown): value is RemoteReadPlanResult {
	if (!isRecord(value)) return false;
	return (
		value.action === "read_plan_file" &&
		isString(value.repo_key) &&
		isString(value.repo_name) &&
		isString(value.path) &&
		isString(value.content) &&
		isFiniteNumber(value.size_bytes) &&
		typeof value.truncated === "boolean" &&
		(value.modified_at === undefined || isNullableNumber(value.modified_at)) &&
		isString(value.machine_id)
	);
}
