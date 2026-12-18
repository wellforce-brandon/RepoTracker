export const PULL_SAFETY_VERDICTS = [
	"up_to_date",
	"safe_fast_forward",
	"needs_stash_non_overlapping",
	"blocked_collision",
	"blocked_conflict",
	"diverged_unpushed",
	"not_on_default_branch",
	"no_remote_target",
	"unknown",
] as const;

export type PullSafetyVerdict = (typeof PULL_SAFETY_VERDICTS)[number];

export interface PullSafetyCommit {
	sha: string;
	committed_at: number;
	subject: string | null;
}

export interface PullSafetyReport {
	target_ref: string | null;
	verdict: PullSafetyVerdict;
	safe_to_ff: boolean;
	reason: string;
	behind_count: number;
	ahead_count: number;
	local_staged_files: string[];
	local_modified_files: string[];
	local_untracked_files: string[];
	local_files_truncated: boolean;
	incoming_files: string[];
	incoming_files_truncated: boolean;
	incoming_commits: PullSafetyCommit[];
	overlapping_local_files: string[];
	merge_tree_conflicts: string[];
	stash_count: number;
}

export interface SafePullOutcome {
	pulled: boolean;
	action: string;
	target_ref: string;
	target_sha: string;
	stash_label: string | null;
	before_verdict: PullSafetyVerdict;
	after_report: PullSafetyReport;
}

export type VerdictTone = "success" | "warning" | "destructive" | "muted";

export interface VerdictMeta {
	label: string;
	tone: VerdictTone;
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

function isBoolean(value: unknown): value is boolean {
	return typeof value === "boolean";
}

function isStringArray(value: unknown): value is string[] {
	return Array.isArray(value) && value.every(isString);
}

function isPullSafetyCommit(value: unknown): value is PullSafetyCommit {
	if (!isRecord(value)) return false;
	return (
		isString(value.sha) &&
		isFiniteNumber(value.committed_at) &&
		(value.subject === undefined || isNullableString(value.subject))
	);
}

export function isPullSafetyVerdict(value: unknown): value is PullSafetyVerdict {
	return isString(value) && PULL_SAFETY_VERDICTS.some((v) => v === value);
}

export function isPullSafetyReport(value: unknown): value is PullSafetyReport {
	if (!isRecord(value)) return false;
	return (
		(value.target_ref === undefined || isNullableString(value.target_ref)) &&
		isPullSafetyVerdict(value.verdict) &&
		isBoolean(value.safe_to_ff) &&
		isString(value.reason) &&
		isFiniteNumber(value.behind_count) &&
		isFiniteNumber(value.ahead_count) &&
		isStringArray(value.local_staged_files) &&
		isStringArray(value.local_modified_files) &&
		isStringArray(value.local_untracked_files) &&
		isBoolean(value.local_files_truncated) &&
		isStringArray(value.incoming_files) &&
		isBoolean(value.incoming_files_truncated) &&
		Array.isArray(value.incoming_commits) &&
		value.incoming_commits.every(isPullSafetyCommit) &&
		isStringArray(value.overlapping_local_files) &&
		isStringArray(value.merge_tree_conflicts) &&
		isFiniteNumber(value.stash_count)
	);
}

export function isSafePullOutcome(value: unknown): value is SafePullOutcome {
	if (!isRecord(value)) return false;
	return (
		isBoolean(value.pulled) &&
		isString(value.action) &&
		isString(value.target_ref) &&
		isString(value.target_sha) &&
		(value.stash_label === undefined || isNullableString(value.stash_label)) &&
		isPullSafetyVerdict(value.before_verdict) &&
		isPullSafetyReport(value.after_report)
	);
}

const VERDICT_META_MAP: Record<PullSafetyVerdict, VerdictMeta> = {
	up_to_date: { label: "Up to date", tone: "success" },
	safe_fast_forward: { label: "Safe to fast-forward", tone: "success" },
	needs_stash_non_overlapping: { label: "Needs stash before pull", tone: "warning" },
	blocked_collision: { label: "Blocked: local file collision", tone: "destructive" },
	blocked_conflict: { label: "Blocked: merge conflict", tone: "destructive" },
	diverged_unpushed: { label: "Diverged: unpushed commits", tone: "warning" },
	not_on_default_branch: { label: "On feature branch", tone: "muted" },
	no_remote_target: { label: "No remote target", tone: "muted" },
	unknown: { label: "Pull safety unknown", tone: "muted" },
};

export function getVerdictMeta(verdict: PullSafetyVerdict): VerdictMeta {
	return VERDICT_META_MAP[verdict];
}

export interface BatchPullItemResult {
	path: string;
	name: string;
	status: string;
	verdict: PullSafetyVerdict | null;
	target_ref: string | null;
	target_sha: string | null;
	message: string;
}

export interface BatchSafePullSummary {
	total: number;
	pulled_count: number;
	skipped_count: number;
	error_count: number;
	results: BatchPullItemResult[];
}

export interface BatchPullProgressPayload {
	index: number;
	total: number;
	path: string;
	name: string;
	phase: string;
}

function isBatchPullItemResult(value: unknown): value is BatchPullItemResult {
	if (!isRecord(value)) return false;
	return (
		isString(value.path) &&
		isString(value.name) &&
		isString(value.status) &&
		(value.verdict === undefined || value.verdict === null || isPullSafetyVerdict(value.verdict)) &&
		(value.target_ref === undefined || isNullableString(value.target_ref)) &&
		(value.target_sha === undefined || isNullableString(value.target_sha)) &&
		isString(value.message)
	);
}

export function isBatchSafePullSummary(value: unknown): value is BatchSafePullSummary {
	if (!isRecord(value)) return false;
	return (
		isFiniteNumber(value.total) &&
		isFiniteNumber(value.pulled_count) &&
		isFiniteNumber(value.skipped_count) &&
		isFiniteNumber(value.error_count) &&
		Array.isArray(value.results) &&
		value.results.every(isBatchPullItemResult)
	);
}

export interface SavedHandoffFile {
	saved_path: string;
	relative_path: string;
	created_dir: boolean;
}

export function isSavedHandoffFile(value: unknown): value is SavedHandoffFile {
	if (!isRecord(value)) return false;
	return (
		isString(value.saved_path) && isString(value.relative_path) && isBoolean(value.created_dir)
	);
}
