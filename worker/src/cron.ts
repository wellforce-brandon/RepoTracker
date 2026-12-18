import { recomputeAllAttention } from "./attention";
import { toInt } from "./db";
import { syncGitHubPullRequests } from "./github_sync";
import { pruneOldRemoteJobs } from "./jobs";
import { applyRetention } from "./retention";
import type { Env } from "./types";

export async function runScheduled(
	env: Env,
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<void> {
	const defaultInterval = toInt(env.DEFAULT_SCAN_INTERVAL_SECS, 1800);

	try {
		const syncRes = await syncGitHubPullRequests(env, nowSecs);
		if (syncRes.skippedReason) {
			console.log("cron_pr_sync_skipped:", syncRes.skippedReason);
		}
	} catch (err) {
		console.error("cron_pr_sync_error", err instanceof Error ? err.name : typeof err);
	}

	try {
		await recomputeAllAttention(env.DB, nowSecs, defaultInterval);
	} catch (err) {
		console.error("cron_attention_error", err instanceof Error ? err.name : typeof err);
	}

	try {
		await applyRetention(env.DB, nowSecs);
	} catch (err) {
		console.error("cron_retention_error", err instanceof Error ? err.name : typeof err);
	}

	try {
		await pruneOldRemoteJobs(env.DB, nowSecs);
	} catch (err) {
		console.error("cron_jobs_prune_error", err instanceof Error ? err.name : typeof err);
	}
}
