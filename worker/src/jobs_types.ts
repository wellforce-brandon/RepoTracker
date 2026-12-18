import { toInt, toNullableInt } from "./db";
import { DomainError } from "./enrollment";

export type RemoteJobAction = "pull_safe" | "rescan";
export type RemoteJobStatus =
	| "pending"
	| "running"
	| "succeeded"
	| "failed"
	| "cancelled"
	| "expired";

export interface RemoteJobPayload {
	repo_keys?: string[];
	fetch?: boolean;
}

export interface RemoteJobRecord {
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
export const MAX_ACTIVE_JOBS_PER_MACHINE = 10;
export const JOB_RETENTION_DAYS = 14;
export const MAX_ERROR_MESSAGE_CHARS = 1000;

const MAX_REPO_KEYS = 100;
const MAX_RESULT_JSON_BYTES = 65536;

export const VALID_ACTIONS = new Set<RemoteJobAction>(["pull_safe", "rescan"]);
export const VALID_STATUSES = new Set<RemoteJobStatus>([
	"pending",
	"running",
	"succeeded",
	"failed",
	"cancelled",
	"expired",
]);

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
	const actionRaw = row.action === "rescan" ? "rescan" : "pull_safe";
	const statusRaw = VALID_STATUSES.has(row.status as RemoteJobStatus)
		? (row.status as RemoteJobStatus)
		: "failed";
	return {
		job_id: row.job_id,
		machine_id: row.machine_id,
		action: actionRaw,
		payload: parseJsonObject(row.payload_json) as RemoteJobPayload,
		status: statusRaw,
		requested_by: row.requested_by,
		created_at: toInt(row.created_at),
		expires_at: toInt(row.expires_at),
		started_at: toNullableInt(row.started_at),
		completed_at: toNullableInt(row.completed_at),
		result: parseJsonValue(row.result_json),
		error_message: row.error_message ?? null,
	};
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
	if (serialized.length <= MAX_RESULT_JSON_BYTES) {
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
