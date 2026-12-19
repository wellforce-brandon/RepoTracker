import { loadThresholds, recomputeAllAttention } from "./attention";
import { toInt } from "./db";
import { DomainError } from "./enrollment";
import type { AttentionThresholds, Env } from "./types";

const ATTENTION_CONFIG_BOUNDS: Record<
	Exclude<keyof AttentionThresholds, "default_scan_interval_secs">,
	{ min: number; max: number }
> = {
	unpushed_days: { min: 1, max: 365 },
	dirty_default_days: { min: 1, max: 365 },
	old_stash_days: { min: 1, max: 365 },
	idle_worktree_days: { min: 1, max: 365 },
	far_behind_commits: { min: 1, max: 10000 },
	pr_waiting_days: { min: 1, max: 365 },
	stale_plan_days: { min: 1, max: 365 },
	stalled_phase_days: { min: 1, max: 365 },
	stale_machine_intervals: { min: 1, max: 100 },
};

export async function getAttentionConfigData(
	env: Env,
): Promise<{ thresholds: AttentionThresholds }> {
	const defaultInterval = Math.max(60, toInt(env.DEFAULT_SCAN_INTERVAL_SECS, 1800));
	const thresholds = await loadThresholds(env.DB, defaultInterval);
	return { thresholds };
}

export async function updateAttentionConfigData(
	env: Env,
	updates: Partial<
		Record<
			Exclude<keyof AttentionThresholds, "default_scan_interval_secs">,
			number | null | undefined
		>
	>,
): Promise<{ thresholds: AttentionThresholds; recomputed_items: number }> {
	const stmts: D1PreparedStatement[] = [];
	for (const [key, bounds] of Object.entries(ATTENTION_CONFIG_BOUNDS)) {
		const rawVal = updates[key as keyof typeof ATTENTION_CONFIG_BOUNDS];
		if (rawVal === undefined || rawVal === null) continue;
		const val = Number(rawVal);
		if (!Number.isFinite(val) || Math.trunc(val) < bounds.min || Math.trunc(val) > bounds.max) {
			throw new DomainError(
				400,
				"invalid_arguments",
				`${key} must be an integer between ${bounds.min} and ${bounds.max}.`,
			);
		}
		stmts.push(
			env.DB.prepare(
				`INSERT INTO attention_config (key, value_int)
         VALUES (?1, CAST(?2 AS INTEGER))
         ON CONFLICT(key) DO UPDATE SET value_int = excluded.value_int`,
			).bind(key, Math.trunc(val)),
		);
	}

	if (stmts.length === 0) {
		throw new DomainError(
			400,
			"invalid_arguments",
			"Provide at least one attention threshold field to update.",
		);
	}

	await env.DB.batch(stmts);
	const nowSecs = Math.floor(Date.now() / 1000);
	const defaultInterval = Math.max(60, toInt(env.DEFAULT_SCAN_INTERVAL_SECS, 1800));
	await recomputeAllAttention(env.DB, nowSecs, defaultInterval);

	const thresholds = await loadThresholds(env.DB, defaultInterval);
	const cntRow = await env.DB.prepare(
		"SELECT COUNT(*) AS cnt FROM attention_items WHERE resolved_at IS NULL",
	).first<{
		cnt: unknown;
	}>();
	return {
		thresholds,
		recomputed_items: toInt(cntRow?.cnt),
	};
}
