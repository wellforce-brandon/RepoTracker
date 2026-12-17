import type { Context } from "hono";
import { recomputeAttentionForMachine } from "./attention";
import { authenticateMachine } from "./auth";
import { toInt } from "./db";
import type { Env, RepoState } from "./types";
import {
	completeSnapshotPayloadSchema,
	repoBatchPayloadSchema,
	validateSnapshotId,
} from "./validate";

function summarizeRepoCounts(repo: RepoState) {
	const dirty =
		repo.working_tree.staged +
		repo.working_tree.unstaged +
		repo.working_tree.untracked +
		repo.working_tree.conflicted;
	return {
		dirty,
		ahead: repo.ahead,
		behind: repo.behind,
		defaultBehindOrigin: repo.default_behind_origin,
		worktreeCount: repo.worktrees.length,
		stashCount: repo.stashes.length,
		planFileCount: repo.working_tree.plan_files.length,
		hasError: repo.error ? 1 : 0,
	};
}

export async function handleIngestRepos(c: Context<{ Bindings: Env }>): Promise<Response> {
	const auth = await authenticateMachine(c.req.raw, c.env);
	if (!auth) {
		return c.json({ error: "Unauthorized" }, 401);
	}

	const snapshotId = c.req.param("snapshot_id") ?? "";
	if (!validateSnapshotId(snapshotId)) {
		return c.json({ error: "Invalid snapshot_id" }, 400);
	}

	let rawBody: unknown;
	try {
		rawBody = await c.req.json();
	} catch {
		return c.json({ error: "Invalid JSON body" }, 400);
	}

	const parsed = repoBatchPayloadSchema.safeParse(rawBody);
	if (!parsed.success) {
		return c.json({ error: "Validation failed", issues: parsed.error.issues.slice(0, 5) }, 400);
	}

	const body = parsed.data;
	if (body.machine.machine_id !== auth.machineId) {
		return c.json({ error: "Machine identity mismatch" }, 403);
	}

	const receivedAt = Math.floor(Date.now() / 1000);
	const defaultInterval = toInt(c.env.DEFAULT_SCAN_INTERVAL_SECS, 1800);

	try {
		const stmts: D1PreparedStatement[] = [
			c.env.DB.prepare(
				`INSERT INTO machines
         (machine_id, display_name, os, git_version, app_version, last_seen_at, last_snapshot_id, scan_interval_secs)
         VALUES (?1, ?2, ?3, ?4, ?5, CAST(?6 AS INTEGER), ?7, CAST(?8 AS INTEGER))
         ON CONFLICT(machine_id) DO UPDATE SET
           display_name = excluded.display_name,
           os = excluded.os,
           git_version = excluded.git_version,
           app_version = excluded.app_version`,
			).bind(
				auth.machineId,
				body.machine.display_name,
				body.machine.os,
				body.machine.git_version,
				body.machine.app_version,
				receivedAt,
				snapshotId,
				defaultInterval,
			),
			c.env.DB.prepare(
				`INSERT INTO snapshots
         (snapshot_id, machine_id, scanned_at, received_at, duration_ms, repo_count, error_count, completed)
         VALUES (?1, ?2, CAST(?3 AS INTEGER), CAST(?4 AS INTEGER), 0, 0, 0, 0)
         ON CONFLICT(snapshot_id) DO NOTHING`,
			).bind(snapshotId, auth.machineId, body.scanned_at, receivedAt),
		];

		for (const repo of body.repos) {
			const counts = summarizeRepoCounts(repo);
			const stateJson = JSON.stringify(repo);

			stmts.push(
				c.env.DB.prepare(
					`INSERT INTO repo_snapshots
           (snapshot_id, machine_id, repo_key, name, path, received_at, scanned_at,
            dirty_count, ahead_count, behind_count, default_behind_origin,
            worktree_count, stash_count, plan_file_count, has_error, state_json)
           VALUES (?1, ?2, ?3, ?4, ?5, CAST(?6 AS INTEGER), CAST(?7 AS INTEGER),
                   CAST(?8 AS INTEGER), CAST(?9 AS INTEGER), CAST(?10 AS INTEGER),
                   ?11, CAST(?12 AS INTEGER), CAST(?13 AS INTEGER), CAST(?14 AS INTEGER),
                   CAST(?15 AS INTEGER), ?16)
           ON CONFLICT(snapshot_id, repo_key) DO NOTHING`,
				).bind(
					snapshotId,
					auth.machineId,
					repo.repo_key,
					repo.name,
					repo.path,
					receivedAt,
					body.scanned_at,
					counts.dirty,
					counts.ahead,
					counts.behind,
					counts.defaultBehindOrigin,
					counts.worktreeCount,
					counts.stashCount,
					counts.planFileCount,
					counts.hasError,
					stateJson,
				),
				c.env.DB.prepare(
					`INSERT INTO latest_repo_state
           (machine_id, repo_key, snapshot_id, name, path, received_at, scanned_at,
            dirty_count, ahead_count, behind_count, default_behind_origin,
            worktree_count, stash_count, plan_file_count, has_error, state_json)
           VALUES (?1, ?2, ?3, ?4, ?5, CAST(?6 AS INTEGER), CAST(?7 AS INTEGER),
                   CAST(?8 AS INTEGER), CAST(?9 AS INTEGER), CAST(?10 AS INTEGER),
                   ?11, CAST(?12 AS INTEGER), CAST(?13 AS INTEGER), CAST(?14 AS INTEGER),
                   CAST(?15 AS INTEGER), ?16)
           ON CONFLICT(machine_id, repo_key) DO UPDATE SET
             snapshot_id = excluded.snapshot_id,
             name = excluded.name,
             path = excluded.path,
             received_at = excluded.received_at,
             scanned_at = excluded.scanned_at,
             dirty_count = excluded.dirty_count,
             ahead_count = excluded.ahead_count,
             behind_count = excluded.behind_count,
             default_behind_origin = excluded.default_behind_origin,
             worktree_count = excluded.worktree_count,
             stash_count = excluded.stash_count,
             plan_file_count = excluded.plan_file_count,
             has_error = excluded.has_error,
             state_json = excluded.state_json
           WHERE excluded.received_at >= latest_repo_state.received_at`,
				).bind(
					auth.machineId,
					repo.repo_key,
					snapshotId,
					repo.name,
					repo.path,
					receivedAt,
					body.scanned_at,
					counts.dirty,
					counts.ahead,
					counts.behind,
					counts.defaultBehindOrigin,
					counts.worktreeCount,
					counts.stashCount,
					counts.planFileCount,
					counts.hasError,
					stateJson,
				),
			);
		}

		await c.env.DB.batch(stmts);
		return c.json({ ok: true, snapshot_id: snapshotId, accepted: body.repos.length });
	} catch (err) {
		console.error("ingest_repos_error", err instanceof Error ? err.name : typeof err);
		return c.json({ error: "Internal storage error" }, 500);
	}
}

export async function handleCompleteSnapshot(c: Context<{ Bindings: Env }>): Promise<Response> {
	const auth = await authenticateMachine(c.req.raw, c.env);
	if (!auth) {
		return c.json({ error: "Unauthorized" }, 401);
	}

	const snapshotId = c.req.param("snapshot_id") ?? "";
	if (!validateSnapshotId(snapshotId)) {
		return c.json({ error: "Invalid snapshot_id" }, 400);
	}

	let rawBody: unknown;
	try {
		rawBody = await c.req.json();
	} catch {
		return c.json({ error: "Invalid JSON body" }, 400);
	}

	const parsed = completeSnapshotPayloadSchema.safeParse(rawBody);
	if (!parsed.success) {
		return c.json({ error: "Validation failed", issues: parsed.error.issues.slice(0, 5) }, 400);
	}

	const body = parsed.data;
	if (body.machine.machine_id !== auth.machineId) {
		return c.json({ error: "Machine identity mismatch" }, 403);
	}

	const receivedAt = Math.floor(Date.now() / 1000);
	const defaultInterval = toInt(c.env.DEFAULT_SCAN_INTERVAL_SECS, 1800);

	try {
		const existing = await c.env.DB.prepare(
			"SELECT machine_id FROM snapshots WHERE snapshot_id = ?1",
		)
			.bind(snapshotId)
			.first<{ machine_id: string }>();

		if (existing && existing.machine_id !== auth.machineId) {
			return c.json({ error: "Snapshot ownership mismatch" }, 403);
		}

		const stmts: D1PreparedStatement[] = [
			c.env.DB.prepare(
				`INSERT INTO machines
         (machine_id, display_name, os, git_version, app_version, last_seen_at, last_snapshot_id, scan_interval_secs)
         VALUES (?1, ?2, ?3, ?4, ?5, CAST(?6 AS INTEGER), ?7, CAST(?8 AS INTEGER))
         ON CONFLICT(machine_id) DO UPDATE SET
           display_name = excluded.display_name,
           os = excluded.os,
           git_version = excluded.git_version,
           app_version = excluded.app_version,
           last_seen_at = MAX(machines.last_seen_at, excluded.last_seen_at),
           last_snapshot_id = excluded.last_snapshot_id`,
			).bind(
				auth.machineId,
				body.machine.display_name,
				body.machine.os,
				body.machine.git_version,
				body.machine.app_version,
				receivedAt,
				snapshotId,
				defaultInterval,
			),
			c.env.DB.prepare(
				`INSERT INTO snapshots
         (snapshot_id, machine_id, scanned_at, received_at, duration_ms, repo_count, error_count, completed)
         VALUES (?1, ?2, CAST(?3 AS INTEGER), CAST(?4 AS INTEGER), CAST(?5 AS INTEGER), CAST(?6 AS INTEGER), CAST(?7 AS INTEGER), 1)
         ON CONFLICT(snapshot_id) DO UPDATE SET
           duration_ms = excluded.duration_ms,
           repo_count = excluded.repo_count,
           error_count = excluded.error_count,
           completed = 1`,
			).bind(
				snapshotId,
				auth.machineId,
				body.scanned_at,
				receivedAt,
				body.duration_ms,
				body.repo_count,
				body.error_count,
			),
		];

		if (body.repo_keys) {
			const existingLatest = await c.env.DB.prepare(
				"SELECT repo_key FROM latest_repo_state WHERE machine_id = ?1",
			)
				.bind(auth.machineId)
				.all<{ repo_key: string }>();
			const currentSet = new Set(body.repo_keys);
			for (const row of existingLatest.results) {
				if (!currentSet.has(row.repo_key)) {
					stmts.push(
						c.env.DB.prepare(
							"DELETE FROM latest_repo_state WHERE machine_id = ?1 AND repo_key = ?2",
						).bind(auth.machineId, row.repo_key),
					);
				}
			}
		}

		await c.env.DB.batch(stmts);
		await recomputeAttentionForMachine(c.env.DB, auth.machineId, receivedAt, defaultInterval);

		return c.json({
			ok: true,
			snapshot_id: snapshotId,
			completed: true,
			received_at: receivedAt,
		});
	} catch (err) {
		console.error("complete_snapshot_error", err instanceof Error ? err.name : typeof err);
		return c.json({ error: "Internal storage error" }, 500);
	}
}
