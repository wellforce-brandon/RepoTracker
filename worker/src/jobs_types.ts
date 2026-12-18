import type { AuthenticatedCaller } from "./auth";
import { toInt, toNullableInt } from "./db";
import { DomainError, validateMachineId } from "./enrollment";

export type RemoteJobAction = "pull_safe" | "rescan";
export type RemoteJobStatus =
	| "pending"
	| "running"
	| "succeeded"
	| "partial"
	| "failed"
	| "completed_late"
	| "cancelled"
	| "expired";

export type AcceptJobsFrom = "any" | "mcp_only" | string[];

export interface RemoteJobPayload {
	repo_keys?: string[];
	fetch?: boolean;
}

export interface RemoteJobRecord {
	job_id: string;
	machine_id: string;
	action: RemoteJobAction | string;
	payload: RemoteJobPayload;
	status: RemoteJobStatus;
	requested_by: string;
	created_at: number;
	expires_at: number;
	started_at: number | null;
	lease_expires_at: number | null;
	completed_at: number | null;
	result: unknown | null;
	error_message: string | null;
}

export interface RemoteJobRow {
	job_id: string;
	machine_id: string;
	action: string;
	payload_json: string;
	status: string;
	requested_by: string;
	created_at: unknown;
	expires_at: unknown;
	started_at: unknown;
	lease_expires_at?: unknown;
	completed_at: unknown;
	result_json: string | null;
	error_message: string | null;
}

export const DEFAULT_JOB_TTL_MINUTES = 15;
export const MIN_JOB_TTL_MINUTES = 1;
export const MAX_JOB_TTL_MINUTES = 60;
export const DEFAULT_POLL_INTERVAL_SECS = 30;
export const HEARTBEAT_WRITE_INTERVAL_SECS = 300;
export const AGENT_ONLINE_WINDOW_SECS = 600;
export const RUNNING_TIMEOUT_SECS = 600;
export const JOB_TIMEOUT_ERROR = "Timed out waiting for machine agent";
export const MAX_ACTIVE_JOBS_PER_MACHINE = 10;
export const JOB_RETENTION_DAYS = 14;
export const MAX_ERROR_MESSAGE_CHARS = 1000;

const MAX_REPO_KEYS = 100;
const MAX_RESULT_JSON_BYTES = 65536;
const UTF8_ENCODER = new TextEncoder();

export const VALID_ACTIONS = new Set<RemoteJobAction>(["pull_safe", "rescan"]);
export const VALID_STATUSES = new Set<RemoteJobStatus>([
	"pending",
	"running",
	"succeeded",
	"partial",
	"failed",
	"completed_late",
	"cancelled",
	"expired",
]);

export function parseAcceptJobsFrom(raw: unknown): AcceptJobsFrom {
	if (raw === undefined || raw === null) return "any";
	let value: unknown = raw;
	if (typeof raw === "string") {
		const trimmed = raw.trim();
		if (!trimmed) return "any";
		if (trimmed === "any" || trimmed === "mcp_only") return trimmed;
		try {
			value = JSON.parse(trimmed);
		} catch {
			return "any";
		}
	}
	if (value === "any" || value === "mcp_only") return value;
	if (Array.isArray(value)) {
		const ids = value
			.filter((v): v is string => typeof v === "string")
			.map((v) => v.trim().toLowerCase())
			.filter((v) => v.length > 0);
		return ids;
	}
	return "any";
}

export function validateAcceptJobsFromInput(raw: unknown): AcceptJobsFrom {
	if (raw === "any" || raw === "mcp_only") return raw;
	if (Array.isArray(raw)) {
		const seen = new Set<string>();
		const out: string[] = [];
		for (const item of raw) {
			if (typeof item !== "string") {
				throw new DomainError(
					400,
					"invalid_arguments",
					"accept_jobs_from entries must be valid machine_id strings.",
				);
			}
			const clean = validateMachineId(item);
			if (!seen.has(clean)) {
				seen.add(clean);
				out.push(clean);
			}
		}
		if (out.length > 50) {
			throw new DomainError(
				400,
				"invalid_arguments",
				"accept_jobs_from supports at most 50 machine IDs.",
			);
		}
		return out;
	}
	throw new DomainError(
		400,
		"invalid_arguments",
		"accept_jobs_from must be 'any', 'mcp_only', or an array of machine_id strings.",
	);
}

export function isCallerAllowedByJobPolicy(
	policy: AcceptJobsFrom,
	caller: AuthenticatedCaller,
): boolean {
	if (caller.kind === "mcp") {
		return caller.scope === "write";
	}
	if (policy === "any") return true;
	if (policy === "mcp_only") return false;
	return policy.includes(caller.machineId.toLowerCase());
}

export function canCallerCreateJob(
	policy: AcceptJobsFrom,
	caller: AuthenticatedCaller,
	targetMachineId: string,
): boolean {
	if (caller.kind === "mcp") {
		return caller.scope === "write";
	}
	if (policy === "any") return true;
	if (policy === "mcp_only") return false;
	return (
		policy.includes(caller.machineId.toLowerCase()) ||
		caller.machineId.toLowerCase() === targetMachineId.toLowerCase()
	);
}

export function canCallerCancelJob(
	policy: AcceptJobsFrom,
	caller: AuthenticatedCaller,
	job: { machine_id: string; requested_by: string },
): boolean {
	if (caller.kind === "mcp") {
		return caller.scope === "write";
	}
	const callerId = caller.machineId.toLowerCase();
	if (job.machine_id.toLowerCase() === callerId) return true;
	if (job.requested_by.toLowerCase() === `machine:${callerId}`) return true;
	return isCallerAllowedByJobPolicy(policy, caller);
}

function parseJsonObject(raw: string | null | undefined): Record<string, unknown> {
	if (!raw) return {};
	try {
		const parsed: unknown = JSON.parse(raw);
		if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
			return parsed as Record<string, unknown>;
		}
		return {};
	} catch {
		return {};
	}
}

function parseJsonValue(raw: string | null | undefined): unknown | null {
	if (!raw) return null;
	try {
		return JSON.parse(raw) as unknown;
	} catch {
		return null;
	}
}

export function rowToJob(row: RemoteJobRow): RemoteJobRecord {
	const actionValid = VALID_ACTIONS.has(row.action as RemoteJobAction);
	const statusRaw: RemoteJobStatus = actionValid
		? VALID_STATUSES.has(row.status as RemoteJobStatus)
			? (row.status as RemoteJobStatus)
			: "failed"
		: "failed";
	const errorMessage = actionValid
		? (row.error_message ?? null)
		: (row.error_message ?? `Unknown stored job action '${row.action}'`);
	return {
		job_id: row.job_id,
		machine_id: row.machine_id,
		action: row.action,
		payload: parseJsonObject(row.payload_json) as RemoteJobPayload,
		status: statusRaw,
		requested_by: row.requested_by,
		created_at: toInt(row.created_at),
		expires_at: toInt(row.expires_at),
		started_at: toNullableInt(row.started_at),
		lease_expires_at: toNullableInt(row.lease_expires_at),
		completed_at: toNullableInt(row.completed_at),
		result: parseJsonValue(row.result_json),
		error_message: errorMessage,
	};
}

export function projectJobStatus(job: RemoteJobRecord, nowSecs: number): RemoteJobRecord {
	if (job.status === "pending" && job.expires_at <= nowSecs) {
		return { ...job, status: "expired" };
	}
	if (job.status === "running") {
		const leaseDeadline =
			job.lease_expires_at ?? (job.started_at ?? nowSecs) + RUNNING_TIMEOUT_SECS;
		if (leaseDeadline <= nowSecs) {
			return {
				...job,
				status: "failed",
				error_message: job.error_message ?? JOB_TIMEOUT_ERROR,
			};
		}
	}
	return job;
}

export function validateJobId(raw: string): string {
	const id = raw.trim();
	if (!id || id.length > 100) {
		throw new DomainError(400, "invalid_arguments", "job_id is required.");
	}
	return id;
}

export function normalizePayload(action: RemoteJobAction, raw: unknown): RemoteJobPayload {
	if (raw === undefined || raw === null) {
		return {};
	}
	if (typeof raw !== "object" || Array.isArray(raw)) {
		throw new DomainError(400, "invalid_arguments", "payload must be a JSON object.");
	}
	const obj = raw as Record<string, unknown>;
	const allowedKeys = action === "pull_safe" ? new Set(["repo_keys", "fetch"]) : new Set(["fetch"]);
	for (const key of Object.keys(obj)) {
		if (!allowedKeys.has(key)) {
			throw new DomainError(
				400,
				"invalid_arguments",
				`Unsupported payload field '${key}' for action '${action}'.`,
			);
		}
	}

	const out: RemoteJobPayload = {};
	if (obj.fetch !== undefined && obj.fetch !== null) {
		if (typeof obj.fetch !== "boolean") {
			throw new DomainError(400, "invalid_arguments", "payload.fetch must be a boolean.");
		}
		out.fetch = obj.fetch;
	}

	if (action === "pull_safe" && obj.repo_keys !== undefined && obj.repo_keys !== null) {
		if (!Array.isArray(obj.repo_keys)) {
			throw new DomainError(
				400,
				"invalid_arguments",
				"payload.repo_keys must be an array of strings.",
			);
		}
		if (obj.repo_keys.length > MAX_REPO_KEYS) {
			throw new DomainError(
				400,
				"invalid_arguments",
				`payload.repo_keys exceeds max of ${MAX_REPO_KEYS} entries.`,
			);
		}
		const seen = new Set<string>();
		const keys: string[] = [];
		for (const item of obj.repo_keys) {
			if (typeof item !== "string") {
				throw new DomainError(
					400,
					"invalid_arguments",
					"payload.repo_keys entries must be strings.",
				);
			}
			const clean = item.trim().toLowerCase();
			if (!clean || clean.length > 300) {
				throw new DomainError(
					400,
					"invalid_arguments",
					"payload.repo_keys entries must be non-empty strings (max 300 chars).",
				);
			}
			if (!seen.has(clean)) {
				seen.add(clean);
				keys.push(clean);
			}
		}
		if (keys.length > 0) {
			out.repo_keys = keys;
		}
	}

	return out;
}

export function serializeResultCapped(result: unknown): string | null {
	if (result === undefined || result === null) return null;
	const serialized = JSON.stringify(result);
	if (UTF8_ENCODER.encode(serialized).byteLength <= MAX_RESULT_JSON_BYTES) {
		return serialized;
	}
	const fallback: Record<string, unknown> = { truncated: true };
	if (typeof result === "object" && !Array.isArray(result)) {
		const obj = result as Record<string, unknown>;
		if (typeof obj.action === "string") fallback.action = obj.action;
		if (obj.summary && typeof obj.summary === "object") {
			const s = obj.summary as Record<string, unknown>;
			fallback.summary = {
				total: toInt(s.total),
				pulled_count: toInt(s.pulled_count),
				skipped_count: toInt(s.skipped_count),
				error_count: toInt(s.error_count),
			};
		}
	}
	return JSON.stringify(fallback);
}
