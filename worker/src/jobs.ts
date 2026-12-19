import type { AuthenticatedCaller } from "./auth";
import { clampLimit, decodeOffsetCursor, encodeOffsetCursor, toInt, toNullableInt } from "./db";
import { DomainError, validateMachineId } from "./enrollment";
import { expireStaleJobs } from "./jobs_lifecycle";
import {
	AGENT_ONLINE_WINDOW_SECS,
	canCallerCancelJob,
	canCallerCreateJob,
	DEFAULT_JOB_TTL_MINUTES,
	MAX_ACTIVE_JOBS_PER_MACHINE,
	MAX_JOB_TTL_MINUTES,
	MIN_JOB_TTL_MINUTES,
	normalizePayload,
	parseAcceptJobsFrom,
	projectJobStatus,
	type RemoteJobAction,
	type RemoteJobRecord,
	type RemoteJobRow,
	type RemoteJobStatus,
	rowToJob,
	VALID_ACTIONS,
	VALID_STATUSES,
	validateJobId,
} from "./jobs_types";
import type { Env } from "./types";

export {
	claimNextRemoteJob,
	completeRemoteJob,
	expireStaleJobs,
	heartbeatRemoteJob,
	pruneOldRemoteJobs,
} from "./jobs_lifecycle";
export {
	type AcceptJobsFrom,
	AGENT_ONLINE_WINDOW_SECS,
	DEFAULT_JOB_TTL_MINUTES,
	DEFAULT_POLL_INTERVAL_SECS,
	HEARTBEAT_WRITE_INTERVAL_SECS,
	JOB_RETENTION_DAYS,
	JOB_TIMEOUT_ERROR,
	MAX_ACTIVE_JOBS_PER_MACHINE,
	MAX_JOB_TTL_MINUTES,
	MIN_JOB_TTL_MINUTES,
	parseAcceptJobsFrom,
	type RemoteJobAction,
	type RemoteJobPayload,
	type RemoteJobRecord,
	type RemoteJobStatus,
	RUNNING_TIMEOUT_SECS,
	validateAcceptJobsFromInput,
} from "./jobs_types";

export async function createRemoteJob(
	env: Env,
	opts: {
		machineId: string;
		action: string;
		payload?: unknown;
		requestedBy: string;
		caller?: AuthenticatedCaller;
		ttlMinutes?: number | null;
	},
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<{ job: RemoteJobRecord; warning: string | null }> {
	const machineId = validateMachineId(opts.machineId);
	const rawAction = opts.action.trim();
	if (!VALID_ACTIONS.has(rawAction as RemoteJobAction)) {
		throw new DomainError(
			400,
			"invalid_arguments",
			"action must be 'pull_safe', 'rescan', 'launch_t3_handoff', 'self_update', or 'read_plan_file'.",
		);
	}
	const action = rawAction as RemoteJobAction;
	const payload = normalizePayload(action, opts.payload);

	const ttlRaw =
		typeof opts.ttlMinutes === "number" && Number.isFinite(opts.ttlMinutes)
			? Math.trunc(opts.ttlMinutes)
			: DEFAULT_JOB_TTL_MINUTES;
	const ttlMins = Math.max(MIN_JOB_TTL_MINUTES, Math.min(MAX_JOB_TTL_MINUTES, ttlRaw));

	const machine = await env.DB.prepare(
		"SELECT machine_id, agent_last_seen_at, allow_remote_actions, accept_jobs_from FROM machines WHERE machine_id = ?1",
	)
		.bind(machineId)
		.first<{
			machine_id: string;
			agent_last_seen_at: unknown;
			allow_remote_actions: unknown;
			accept_jobs_from?: unknown;
		}>();
	if (!machine) {
		throw new DomainError(404, "not_found", `Machine '${machineId}' was not found.`);
	}

	const caller: AuthenticatedCaller =
		opts.caller ??
		(opts.requestedBy.startsWith("machine:")
			? {
					kind: "machine",
					machineId: opts.requestedBy.slice("machine:".length),
					role: "member",
					authMethod: "d1",
				}
			: { kind: "mcp", scope: "write", tokenId: null });

	const policy = parseAcceptJobsFrom(machine.accept_jobs_from);
	if (!canCallerCreateJob(policy, caller, machineId)) {
		throw new DomainError(
			403,
			"forbidden",
			`Machine '${machineId}' does not accept remote jobs from this caller.`,
		);
	}

	const agentLastSeen = toNullableInt(machine.agent_last_seen_at);
	if (agentLastSeen === null) {
		throw new DomainError(
			409,
			"agent_never_seen",
			`Machine '${machineId}' agent has never checked in yet.`,
			"Start the RepoTracker agent on that machine before queuing remote jobs.",
		);
	}

	if (toInt(machine.allow_remote_actions) !== 1) {
		throw new DomainError(
			409,
			"remote_actions_disabled",
			`Machine '${machineId}' has remote actions disabled.`,
			"Enable on that machine with: repotracker config set --allow-remote-actions true",
		);
	}

	await expireStaleJobs(env.DB, nowSecs, machineId);
	const activeRow = await env.DB.prepare(
		"SELECT COUNT(*) AS cnt FROM remote_jobs WHERE machine_id = ?1 AND status IN ('pending', 'running')",
	)
		.bind(machineId)
		.first<{ cnt: unknown }>();
	if (toInt(activeRow?.cnt) >= MAX_ACTIVE_JOBS_PER_MACHINE) {
		throw new DomainError(
			429,
			"queue_full",
			`Machine '${machineId}' already has ${MAX_ACTIVE_JOBS_PER_MACHINE} active remote jobs.`,
			"Wait for pending jobs to finish or cancel them before queuing more.",
		);
	}

	const jobId = crypto.randomUUID();
	const expiresAt = nowSecs + ttlMins * 60;
	const payloadJson = JSON.stringify(payload);
	await env.DB.prepare(
		`INSERT INTO remote_jobs
     (job_id, machine_id, action, payload_json, status, requested_by, created_at, expires_at)
     VALUES (?1, ?2, ?3, ?4, 'pending', ?5, CAST(?6 AS INTEGER), CAST(?7 AS INTEGER))`,
	)
		.bind(jobId, machineId, action, payloadJson, opts.requestedBy, nowSecs, expiresAt)
		.run();

	const warning =
		nowSecs - agentLastSeen > AGENT_ONLINE_WINDOW_SECS
			? `Machine '${machineId}' agent appears offline (last seen >10m ago); job will wait up to ${ttlMins}m.`
			: null;

	const job: RemoteJobRecord = {
		job_id: jobId,
		machine_id: machineId,
		action,
		payload,
		status: "pending",
		requested_by: opts.requestedBy,
		created_at: nowSecs,
		expires_at: expiresAt,
		started_at: null,
		lease_expires_at: null,
		completed_at: null,
		result: null,
		error_message: null,
	};
	return { job, warning };
}

export async function listRemoteJobs(
	env: Env,
	opts: { machineId?: string; status?: string; limit?: unknown; cursor?: unknown },
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<{ jobs: RemoteJobRecord[]; next_cursor: string | null; server_time: number }> {
	const limit = clampLimit(opts.limit, 25, 100);
	const offset = decodeOffsetCursor(opts.cursor);
	const machineId = opts.machineId ? validateMachineId(opts.machineId) : null;
	const status = opts.status?.trim() || null;
	if (status && !VALID_STATUSES.has(status as RemoteJobStatus)) {
		throw new DomainError(400, "invalid_arguments", `Unsupported job status '${status}'.`);
	}

	const clauses: string[] = [];
	const params: unknown[] = [];
	if (machineId) {
		params.push(machineId);
		clauses.push(`machine_id = ?${params.length}`);
	}
	const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";

	if (status) {
		const rows = await env.DB.prepare(
			`SELECT * FROM remote_jobs ${where} ORDER BY created_at DESC, job_id DESC`,
		)
			.bind(...params)
			.all<RemoteJobRow>();
		const projected = rows.results
			.map((r) => projectJobStatus(rowToJob(r), nowSecs))
			.filter((j) => j.status === status);
		const hasMore = projected.length > offset + limit;
		return {
			jobs: projected.slice(offset, offset + limit),
			next_cursor: hasMore ? encodeOffsetCursor(offset + limit) : null,
			server_time: nowSecs,
		};
	}

	params.push(limit + 1, offset);
	const limitIdx = params.length - 1;
	const offsetIdx = params.length;

	const rows = await env.DB.prepare(
		`SELECT * FROM remote_jobs ${where}
     ORDER BY created_at DESC, job_id DESC
     LIMIT CAST(?${limitIdx} AS INTEGER) OFFSET CAST(?${offsetIdx} AS INTEGER)`,
	)
		.bind(...params)
		.all<RemoteJobRow>();

	const hasMore = rows.results.length > limit;
	const jobs = rows.results.slice(0, limit).map((r) => projectJobStatus(rowToJob(r), nowSecs));
	return {
		jobs,
		next_cursor: hasMore ? encodeOffsetCursor(offset + limit) : null,
		server_time: nowSecs,
	};
}

export async function getRemoteJob(
	env: Env,
	jobIdRaw: string,
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<{ job: RemoteJobRecord; server_time: number }> {
	const jobId = validateJobId(jobIdRaw);
	const row = await env.DB.prepare("SELECT * FROM remote_jobs WHERE job_id = ?1")
		.bind(jobId)
		.first<RemoteJobRow>();
	if (!row) {
		throw new DomainError(404, "not_found", `Job '${jobId}' was not found.`);
	}
	return { job: projectJobStatus(rowToJob(row), nowSecs), server_time: nowSecs };
}

export async function cancelRemoteJob(
	env: Env,
	jobIdRaw: string,
	caller: AuthenticatedCaller = { kind: "mcp", scope: "write", tokenId: null },
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<{ cancelled: boolean; job: RemoteJobRecord }> {
	const jobId = validateJobId(jobIdRaw);
	const existing = await env.DB.prepare("SELECT * FROM remote_jobs WHERE job_id = ?1")
		.bind(jobId)
		.first<RemoteJobRow>();
	if (!existing) {
		throw new DomainError(404, "not_found", `Job '${jobId}' was not found.`);
	}

	const machine = await env.DB.prepare(
		"SELECT accept_jobs_from FROM machines WHERE machine_id = ?1",
	)
		.bind(existing.machine_id)
		.first<{ accept_jobs_from?: unknown }>();
	const policy = parseAcceptJobsFrom(machine?.accept_jobs_from);
	if (!canCallerCancelJob(policy, caller, existing)) {
		throw new DomainError(
			403,
			"forbidden",
			`Caller is not permitted to cancel job '${jobId}' on machine '${existing.machine_id}'.`,
		);
	}

	const res = await env.DB.prepare(
		`UPDATE remote_jobs
     SET status = 'cancelled', completed_at = CAST(?1 AS INTEGER)
     WHERE job_id = ?2 AND status = 'pending'`,
	)
		.bind(nowSecs, jobId)
		.run();

	const row = await env.DB.prepare("SELECT * FROM remote_jobs WHERE job_id = ?1")
		.bind(jobId)
		.first<RemoteJobRow>();
	if (!row) {
		throw new DomainError(404, "not_found", `Job '${jobId}' was not found.`);
	}
	if (toInt(res.meta.changes) !== 1) {
		throw new DomainError(
			409,
			"not_cancellable",
			`Job '${jobId}' cannot be cancelled while status is '${row.status}'.`,
		);
	}
	return { cancelled: true, job: rowToJob(row) };
}
