import { clampLimit, decodeOffsetCursor, encodeOffsetCursor, toInt, toNullableInt } from "./db";
import { DomainError, validateMachineId } from "./enrollment";
import {
	AGENT_ONLINE_WINDOW_SECS,
	DEFAULT_JOB_TTL_MINUTES,
	DEFAULT_POLL_INTERVAL_SECS,
	HEARTBEAT_WRITE_INTERVAL_SECS,
	JOB_RETENTION_DAYS,
	MAX_ACTIVE_JOBS_PER_MACHINE,
	MAX_ERROR_MESSAGE_CHARS,
	MAX_JOB_TTL_MINUTES,
	MIN_JOB_TTL_MINUTES,
	normalizePayload,
	type RemoteJobAction,
	type RemoteJobRecord,
	type RemoteJobRow,
	type RemoteJobStatus,
	RUNNING_TIMEOUT_SECS,
	rowToJob,
	serializeResultCapped,
	VALID_ACTIONS,
	VALID_STATUSES,
	validateJobId,
} from "./jobs_types";
import type { Env } from "./types";

export {
	AGENT_ONLINE_WINDOW_SECS,
	DEFAULT_JOB_TTL_MINUTES,
	DEFAULT_POLL_INTERVAL_SECS,
	HEARTBEAT_WRITE_INTERVAL_SECS,
	JOB_RETENTION_DAYS,
	MAX_ACTIVE_JOBS_PER_MACHINE,
	MAX_JOB_TTL_MINUTES,
	MIN_JOB_TTL_MINUTES,
	type RemoteJobAction,
	type RemoteJobPayload,
	type RemoteJobRecord,
	type RemoteJobStatus,
	RUNNING_TIMEOUT_SECS,
} from "./jobs_types";

export async function expireStaleJobs(
	db: D1Database,
	nowSecs: number,
	machineId?: string,
): Promise<void> {
	const runningCutoff = nowSecs - RUNNING_TIMEOUT_SECS;
	if (machineId) {
		await db.batch([
			db
				.prepare(
					`UPDATE remote_jobs
           SET status = 'expired', completed_at = CAST(?1 AS INTEGER)
           WHERE machine_id = ?2 AND status = 'pending' AND expires_at <= CAST(?1 AS INTEGER)`,
				)
				.bind(nowSecs, machineId),
			db
				.prepare(
					`UPDATE remote_jobs
           SET status = 'failed', completed_at = CAST(?1 AS INTEGER), error_message = 'Timed out waiting for machine agent'
           WHERE machine_id = ?2 AND status = 'running' AND started_at <= CAST(?3 AS INTEGER)`,
				)
				.bind(nowSecs, machineId, runningCutoff),
		]);
		return;
	}
	await db.batch([
		db
			.prepare(
				`UPDATE remote_jobs
         SET status = 'expired', completed_at = CAST(?1 AS INTEGER)
         WHERE status = 'pending' AND expires_at <= CAST(?1 AS INTEGER)`,
			)
			.bind(nowSecs),
		db
			.prepare(
				`UPDATE remote_jobs
         SET status = 'failed', completed_at = CAST(?1 AS INTEGER), error_message = 'Timed out waiting for machine agent'
         WHERE status = 'running' AND started_at <= CAST(?2 AS INTEGER)`,
			)
			.bind(nowSecs, runningCutoff),
	]);
}

export async function createRemoteJob(
	env: Env,
	opts: {
		machineId: string;
		action: string;
		payload?: unknown;
		requestedBy: string;
		ttlMinutes?: number | null;
	},
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<{ job: RemoteJobRecord; warning: string | null }> {
	const machineId = validateMachineId(opts.machineId);
	const rawAction = opts.action.trim();
	if (!VALID_ACTIONS.has(rawAction as RemoteJobAction)) {
		throw new DomainError(400, "invalid_arguments", "action must be 'pull_safe' or 'rescan'.");
	}
	const action = rawAction as RemoteJobAction;
	const payload = normalizePayload(action, opts.payload);

	const ttlRaw =
		typeof opts.ttlMinutes === "number" && Number.isFinite(opts.ttlMinutes)
			? Math.trunc(opts.ttlMinutes)
			: DEFAULT_JOB_TTL_MINUTES;
	const ttlMins = Math.max(MIN_JOB_TTL_MINUTES, Math.min(MAX_JOB_TTL_MINUTES, ttlRaw));

	const machine = await env.DB.prepare(
		"SELECT machine_id, agent_last_seen_at, allow_remote_actions FROM machines WHERE machine_id = ?1",
	)
		.bind(machineId)
		.first<{ machine_id: string; agent_last_seen_at: unknown; allow_remote_actions: unknown }>();
	if (!machine) {
		throw new DomainError(404, "not_found", `Machine '${machineId}' was not found.`);
	}

	const agentLastSeen = toNullableInt(machine.agent_last_seen_at);
	const allowRemote = toInt(machine.allow_remote_actions) === 1;
	if (agentLastSeen !== null && !allowRemote) {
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
		agentLastSeen === null
			? `Machine '${machineId}' agent has not checked in yet; job will wait up to ${ttlMins}m.`
			: nowSecs - agentLastSeen > AGENT_ONLINE_WINDOW_SECS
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

	await expireStaleJobs(env.DB, nowSecs, machineId ?? undefined);

	const clauses: string[] = [];
	const params: unknown[] = [];
	if (machineId) {
		params.push(machineId);
		clauses.push(`machine_id = ?${params.length}`);
	}
	if (status) {
		params.push(status);
		clauses.push(`status = ?${params.length}`);
	}
	const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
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
	const jobs = rows.results.slice(0, limit).map(rowToJob);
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
	if (
		(row.status === "pending" && toInt(row.expires_at) <= nowSecs) ||
		(row.status === "running" && toInt(row.started_at, nowSecs) <= nowSecs - RUNNING_TIMEOUT_SECS)
	) {
		await expireStaleJobs(env.DB, nowSecs, row.machine_id);
		const refreshed = await env.DB.prepare("SELECT * FROM remote_jobs WHERE job_id = ?1")
			.bind(jobId)
			.first<RemoteJobRow>();
		if (refreshed) {
			return { job: rowToJob(refreshed), server_time: nowSecs };
		}
	}
	return { job: rowToJob(row), server_time: nowSecs };
}

export async function cancelRemoteJob(
	env: Env,
	jobIdRaw: string,
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<{ cancelled: boolean; job: RemoteJobRecord }> {
	const jobId = validateJobId(jobIdRaw);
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

export async function claimNextRemoteJob(
	env: Env,
	machineId: string,
	opts: { allowRemoteActions: boolean },
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<{ job: RemoteJobRecord | null; poll_interval_secs: number; server_time: number }> {
	const machine = await env.DB.prepare(
		"SELECT agent_last_seen_at, allow_remote_actions FROM machines WHERE machine_id = ?1",
	)
		.bind(machineId)
		.first<{ agent_last_seen_at: unknown; allow_remote_actions: unknown }>();

	if (machine) {
		const prevSeen = toNullableInt(machine.agent_last_seen_at);
		const prevAllow = toInt(machine.allow_remote_actions) === 1;
		const nextAllow = opts.allowRemoteActions;
		if (
			prevAllow !== nextAllow ||
			prevSeen === null ||
			nowSecs - prevSeen >= HEARTBEAT_WRITE_INTERVAL_SECS
		) {
			await env.DB.prepare(
				`UPDATE machines
         SET agent_last_seen_at = CAST(?1 AS INTEGER), allow_remote_actions = CAST(?2 AS INTEGER)
         WHERE machine_id = ?3`,
			)
				.bind(nowSecs, nextAllow ? 1 : 0, machineId)
				.run();
		}
	}

	if (!opts.allowRemoteActions) {
		return {
			job: null,
			poll_interval_secs: DEFAULT_POLL_INTERVAL_SECS,
			server_time: nowSecs,
		};
	}

	const candidates = await env.DB.prepare(
		`SELECT job_id, expires_at FROM remote_jobs
     WHERE machine_id = ?1 AND status = 'pending'
     ORDER BY created_at ASC, job_id ASC
     LIMIT 5`,
	)
		.bind(machineId)
		.all<{ job_id: string; expires_at: unknown }>();

	if (candidates.results.length === 0) {
		return {
			job: null,
			poll_interval_secs: DEFAULT_POLL_INTERVAL_SECS,
			server_time: nowSecs,
		};
	}

	if (candidates.results.some((r) => toInt(r.expires_at) <= nowSecs)) {
		await expireStaleJobs(env.DB, nowSecs, machineId);
	}

	for (const candidate of candidates.results) {
		if (toInt(candidate.expires_at) <= nowSecs) continue;
		const updateRes = await env.DB.prepare(
			`UPDATE remote_jobs
       SET status = 'running', started_at = CAST(?1 AS INTEGER)
       WHERE job_id = ?2 AND machine_id = ?3 AND status = 'pending'`,
		)
			.bind(nowSecs, candidate.job_id, machineId)
			.run();
		if (toInt(updateRes.meta.changes) === 1) {
			const row = await env.DB.prepare("SELECT * FROM remote_jobs WHERE job_id = ?1")
				.bind(candidate.job_id)
				.first<RemoteJobRow>();
			return {
				job: row ? rowToJob(row) : null,
				poll_interval_secs: DEFAULT_POLL_INTERVAL_SECS,
				server_time: nowSecs,
			};
		}
	}

	return {
		job: null,
		poll_interval_secs: DEFAULT_POLL_INTERVAL_SECS,
		server_time: nowSecs,
	};
}

export async function completeRemoteJob(
	env: Env,
	machineId: string,
	jobIdRaw: string,
	opts: { status: string; result?: unknown; errorMessage?: string | null },
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<{ job: RemoteJobRecord }> {
	const jobId = validateJobId(jobIdRaw);
	if (opts.status !== "succeeded" && opts.status !== "failed") {
		throw new DomainError(400, "invalid_arguments", "status must be 'succeeded' or 'failed'.");
	}
	const existing = await env.DB.prepare("SELECT * FROM remote_jobs WHERE job_id = ?1")
		.bind(jobId)
		.first<RemoteJobRow>();
	if (!existing) {
		throw new DomainError(404, "not_found", `Job '${jobId}' was not found.`);
	}
	if (existing.machine_id !== machineId) {
		throw new DomainError(403, "forbidden", "Job belongs to a different machine.");
	}
	if (existing.status !== "running") {
		throw new DomainError(
			409,
			"invalid_state",
			`Job '${jobId}' cannot be completed while status is '${existing.status}'.`,
		);
	}

	const resultJson = serializeResultCapped(opts.result);
	const errorMessage = opts.errorMessage
		? opts.errorMessage.trim().slice(0, MAX_ERROR_MESSAGE_CHARS) || null
		: null;

	const res = await env.DB.prepare(
		`UPDATE remote_jobs
     SET status = ?1, completed_at = CAST(?2 AS INTEGER), result_json = ?3, error_message = ?4
     WHERE job_id = ?5 AND machine_id = ?6 AND status = 'running'`,
	)
		.bind(opts.status, nowSecs, resultJson, errorMessage, jobId, machineId)
		.run();
	if (toInt(res.meta.changes) !== 1) {
		throw new DomainError(409, "invalid_state", `Job '${jobId}' is no longer running.`);
	}

	const updated = await env.DB.prepare("SELECT * FROM remote_jobs WHERE job_id = ?1")
		.bind(jobId)
		.first<RemoteJobRow>();
	if (!updated) {
		throw new DomainError(404, "not_found", `Job '${jobId}' was not found.`);
	}
	return { job: rowToJob(updated) };
}

export async function pruneOldRemoteJobs(
	db: D1Database,
	nowSecs: number,
): Promise<{ deletedJobs: number }> {
	await expireStaleJobs(db, nowSecs);
	const cutoff = nowSecs - JOB_RETENTION_DAYS * 86400;
	const res = await db
		.prepare(
			`DELETE FROM remote_jobs
       WHERE status IN ('succeeded', 'failed', 'cancelled', 'expired')
         AND created_at < CAST(?1 AS INTEGER)`,
		)
		.bind(cutoff)
		.run();
	return { deletedJobs: toInt(res.meta.changes) };
}
