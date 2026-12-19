import { toInt, toNullableInt } from "./db";
import { DomainError } from "./enrollment";
import {
	DEFAULT_POLL_INTERVAL_SECS,
	HEARTBEAT_WRITE_INTERVAL_SECS,
	JOB_RETENTION_DAYS,
	JOB_TIMEOUT_ERROR,
	MAX_ERROR_MESSAGE_CHARS,
	type RemoteJobAction,
	type RemoteJobRecord,
	type RemoteJobRow,
	RUNNING_TIMEOUT_SECS,
	rowToJob,
	serializeResultCapped,
	VALID_ACTIONS,
	validateJobId,
} from "./jobs_types";
import type { Env } from "./types";

export async function expireStaleJobs(
	db: D1Database,
	nowSecs: number,
	machineId?: string,
): Promise<void> {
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
           SET status = 'failed', completed_at = CAST(?1 AS INTEGER), error_message = ?3
           WHERE machine_id = ?2 AND status = 'running'
             AND COALESCE(lease_expires_at, started_at + CAST(?4 AS INTEGER)) <= CAST(?1 AS INTEGER)`,
				)
				.bind(nowSecs, machineId, JOB_TIMEOUT_ERROR, RUNNING_TIMEOUT_SECS),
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
         SET status = 'failed', completed_at = CAST(?1 AS INTEGER), error_message = ?2
         WHERE status = 'running'
           AND COALESCE(lease_expires_at, started_at + CAST(?3 AS INTEGER)) <= CAST(?1 AS INTEGER)`,
			)
			.bind(nowSecs, JOB_TIMEOUT_ERROR, RUNNING_TIMEOUT_SECS),
	]);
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
		`SELECT job_id, action, expires_at FROM remote_jobs
     WHERE machine_id = ?1 AND status = 'pending'
     ORDER BY created_at ASC, job_id ASC
     LIMIT 5`,
	)
		.bind(machineId)
		.all<{ job_id: string; action: string; expires_at: unknown }>();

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

	const leaseExpiresAt = nowSecs + RUNNING_TIMEOUT_SECS;
	for (const candidate of candidates.results) {
		if (toInt(candidate.expires_at) <= nowSecs) continue;
		if (!VALID_ACTIONS.has(candidate.action as RemoteJobAction)) {
			await env.DB.prepare(
				`UPDATE remote_jobs
         SET status = 'failed', completed_at = CAST(?1 AS INTEGER), error_message = ?2
         WHERE job_id = ?3 AND machine_id = ?4 AND status = 'pending'`,
			)
				.bind(
					nowSecs,
					`Unknown stored job action '${candidate.action}'`,
					candidate.job_id,
					machineId,
				)
				.run();
			continue;
		}
		const updateRes = await env.DB.prepare(
			`UPDATE remote_jobs
       SET status = 'running', started_at = CAST(?1 AS INTEGER), lease_expires_at = CAST(?2 AS INTEGER)
       WHERE job_id = ?3 AND machine_id = ?4 AND status = 'pending'`,
		)
			.bind(nowSecs, leaseExpiresAt, candidate.job_id, machineId)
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

export async function heartbeatRemoteJob(
	env: Env,
	machineId: string,
	jobIdRaw: string,
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<{ ok: true; job_id: string; lease_expires_at: number }> {
	const jobId = validateJobId(jobIdRaw);
	const existing = await env.DB.prepare(
		"SELECT machine_id, status FROM remote_jobs WHERE job_id = ?1",
	)
		.bind(jobId)
		.first<{ machine_id: string; status: string }>();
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
			`Job '${jobId}' cannot be extended while status is '${existing.status}'.`,
		);
	}

	const nextLease = nowSecs + RUNNING_TIMEOUT_SECS;
	const res = await env.DB.prepare(
		`UPDATE remote_jobs
     SET lease_expires_at = CAST(?1 AS INTEGER)
     WHERE job_id = ?2 AND machine_id = ?3 AND status = 'running'`,
	)
		.bind(nextLease, jobId, machineId)
		.run();
	if (toInt(res.meta.changes) !== 1) {
		throw new DomainError(409, "invalid_state", `Job '${jobId}' is no longer running.`);
	}
	return { ok: true, job_id: jobId, lease_expires_at: nextLease };
}

export async function completeRemoteJob(
	env: Env,
	machineId: string,
	jobIdRaw: string,
	opts: { status: string; result?: unknown; errorMessage?: string | null },
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<{ job: RemoteJobRecord }> {
	const jobId = validateJobId(jobIdRaw);
	if (opts.status !== "succeeded" && opts.status !== "partial" && opts.status !== "failed") {
		throw new DomainError(
			400,
			"invalid_arguments",
			"status must be 'succeeded', 'partial', or 'failed'.",
		);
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

	const resultJson = serializeResultCapped(opts.result, existing.action);
	const errorMessage = opts.errorMessage
		? opts.errorMessage.trim().slice(0, MAX_ERROR_MESSAGE_CHARS) || null
		: null;

	const isTimedOutWithoutResult =
		existing.status === "failed" &&
		existing.result_json === null &&
		existing.error_message === JOB_TIMEOUT_ERROR;

	if (existing.status !== "running" && !isTimedOutWithoutResult) {
		throw new DomainError(
			409,
			"invalid_state",
			`Job '${jobId}' cannot be completed while status is '${existing.status}'.`,
		);
	}

	if (isTimedOutWithoutResult) {
		const lateNote = errorMessage
			? `Completed after lease timeout (agent reported ${opts.status}): ${errorMessage}`
			: `Completed after lease timeout (agent reported ${opts.status})`;
		await env.DB.prepare(
			`UPDATE remote_jobs
       SET status = 'completed_late', completed_at = CAST(?1 AS INTEGER), result_json = ?2, error_message = ?3
       WHERE job_id = ?4 AND machine_id = ?5 AND status = 'failed' AND result_json IS NULL`,
		)
			.bind(nowSecs, resultJson, lateNote.slice(0, MAX_ERROR_MESSAGE_CHARS), jobId, machineId)
			.run();
	} else {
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
       WHERE status IN ('succeeded', 'partial', 'failed', 'completed_late', 'cancelled', 'expired')
         AND created_at < CAST(?1 AS INTEGER)`,
		)
		.bind(cutoff)
		.run();
	return { deletedJobs: toInt(res.meta.changes) };
}
