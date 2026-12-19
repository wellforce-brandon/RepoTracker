import {
	type FetchFn,
	fetchAppInstallations,
	mintGitHubAppJwt,
	mintInstallationToken,
} from "./github_app";
import {
	fetchGraphqlBatch,
	GRAPHQL_BATCH_SIZE,
	type NormalizedPr,
	parseUnixSecs,
	persistMergedPulls,
	persistRepoPulls,
	type RepoTarget,
} from "./github_sync_graphql";
import { recordRepoAlias } from "./repo_identity";
import type { Env } from "./types";

const MAX_SUBREQUESTS_PER_RUN = 40;
const GITHUB_KEY_RE = /^github\.com\/([^/]+)\/([^/]+)$/;

interface GitHubPullApi {
	number: number;
	title: string;
	draft?: boolean;
	html_url: string;
	created_at: string;
	updated_at: string;
	user?: { login?: string } | null;
	head?: { sha?: string } | null;
	requested_reviewers?: Array<unknown>;
}

interface GitHubCheckRunsApi {
	check_runs?: Array<{ status?: string; conclusion?: string | null }>;
}

export { mapGraphqlCheckState } from "./github_sync_graphql";
export type { FetchFn };

function summarizeChecks(data: GitHubCheckRunsApi): string {
	const runs = data.check_runs ?? [];
	if (runs.length === 0) return "none";
	let hasPending = false;
	for (const run of runs) {
		if (run.status !== "completed") {
			hasPending = true;
			continue;
		}
		if (
			run.conclusion === "failure" ||
			run.conclusion === "timed_out" ||
			run.conclusion === "action_required"
		) {
			return "failure";
		}
	}
	return hasPending ? "pending" : "success";
}

async function githubGet<T>(url: string, token: string, fetchImpl: FetchFn): Promise<T | null> {
	const res = await fetchImpl(url, {
		headers: {
			Authorization: `Bearer ${token}`,
			Accept: "application/vnd.github+json",
			"User-Agent": "RepoTracker-Worker/1.18",
		},
	});
	if (!res.ok) return null;
	return (await res.json()) as T;
}

async function upsertSyncStatus(
	db: D1Database,
	owner: string,
	status: "ok" | "missing_installation" | "error",
	message: string | null,
	nowSecs: number,
): Promise<void> {
	try {
		await db
			.prepare(
				`INSERT INTO github_sync_status (owner, status, message, updated_at)
         VALUES (?1, ?2, ?3, CAST(?4 AS INTEGER))
         ON CONFLICT(owner) DO UPDATE SET
           status = excluded.status,
           message = excluded.message,
           updated_at = excluded.updated_at`,
			)
			.bind(owner, status, message, nowSecs)
			.run();
	} catch {
		// Ignore if migration 0006 is not applied yet
	}
}

async function syncWithGitHubApp(
	env: Env,
	targetsByOwner: Map<string, RepoTarget[]>,
	nowSecs: number,
	fetchImpl: FetchFn,
): Promise<{
	syncedRepos: number;
	openPrs: number;
	missingOwners: string[];
	checksPermissionMissingOwners: string[];
}> {
	const jwt = await mintGitHubAppJwt(
		env.GITHUB_APP_ID ?? "",
		env.GITHUB_APP_PRIVATE_KEY ?? "",
		nowSecs,
	);
	let subrequests = 1;
	const installations = await fetchAppInstallations(jwt, fetchImpl);

	let syncedRepos = 0;
	let openPrs = 0;
	const missingOwners: string[] = [];
	const checksPermissionMissingOwners: string[] = [];

	for (const [owner, targets] of targetsByOwner.entries()) {
		const installation = installations.get(owner);
		if (!installation) {
			missingOwners.push(owner);
			await upsertSyncStatus(
				env.DB,
				owner,
				"missing_installation",
				`Install the RepoTracker GitHub App on '${owner}' to sync pull requests.`,
				nowSecs,
			);
			continue;
		}
		if (subrequests >= MAX_SUBREQUESTS_PER_RUN) break;
		subrequests++;

		const perms = installation.permissions;
		const hasPermsMap = Object.keys(perms).length > 0;
		const canReadChecks = !hasPermsMap || Boolean(perms.checks || perms.statuses);
		if (hasPermsMap && !canReadChecks) {
			checksPermissionMissingOwners.push(owner);
		}

		const { token } = await mintInstallationToken(jwt, installation.id, fetchImpl);
		let ownerCheckErrors = false;

		for (let i = 0; i < targets.length; i += GRAPHQL_BATCH_SIZE) {
			if (subrequests >= MAX_SUBREQUESTS_PER_RUN) break;
			subrequests++;
			const batch = targets.slice(i, i + GRAPHQL_BATCH_SIZE);
			const { repos: resultMap, hadCheckErrors } = await fetchGraphqlBatch(
				batch,
				token,
				canReadChecks,
				fetchImpl,
			);
			if (hadCheckErrors) ownerCheckErrors = true;
			for (const [repoKey, repoRes] of resultMap.entries()) {
				syncedRepos++;
				openPrs += repoRes.openPrs.length;
				if (repoRes.canonicalRepoKey && repoRes.canonicalRepoKey !== repoKey.toLowerCase()) {
					await recordRepoAlias(
						env.DB,
						repoKey,
						repoRes.canonicalRepoKey,
						"github_redirect",
						nowSecs,
					);
				}
				await persistRepoPulls(env.DB, repoKey, repoRes.openPrs, nowSecs);
				await persistMergedPulls(
					env.DB,
					repoRes.canonicalRepoKey ?? repoKey,
					repoRes.mergedPrs,
					nowSecs,
				);
			}
		}

		const statusMsg =
			!canReadChecks || ownerCheckErrors
				? `GitHub App installation on '${owner}' lacks Checks/Commit statuses read permission; PR checks state shows as unknown.`
				: null;
		await upsertSyncStatus(env.DB, owner, "ok", statusMsg, nowSecs);
	}

	try {
		const existingStatuses = await env.DB.prepare("SELECT owner FROM github_sync_status").all<{
			owner: string;
		}>();
		for (const row of existingStatuses.results) {
			if (!targetsByOwner.has(row.owner.trim().toLowerCase())) {
				await env.DB.prepare("DELETE FROM github_sync_status WHERE owner = ?1")
					.bind(row.owner)
					.run();
			}
		}
	} catch {
		// Ignore if migration 0006 is not applied yet
	}

	return { syncedRepos, openPrs, missingOwners, checksPermissionMissingOwners };
}

export async function syncGitHubPullRequests(
	env: Env,
	nowSecs: number,
	fetchImpl: FetchFn = fetch,
): Promise<{
	syncedRepos: number;
	openPrs: number;
	missingOwners?: string[];
	checksPermissionMissingOwners?: string[];
	skippedReason?: string;
}> {
	const hasApp = Boolean(env.GITHUB_APP_ID?.trim() && env.GITHUB_APP_PRIVATE_KEY?.trim());
	const pat = env.GITHUB_TOKEN?.trim();
	if (!hasApp && !pat) {
		return {
			syncedRepos: 0,
			openPrs: 0,
			skippedReason: "GITHUB_APP_ID/GITHUB_APP_PRIVATE_KEY or GITHUB_TOKEN not configured",
		};
	}

	const keysRes = await env.DB.prepare(
		"SELECT DISTINCT repo_key FROM latest_repo_state ORDER BY repo_key ASC",
	).all<{ repo_key: string }>();

	const targets: RepoTarget[] = [];
	const targetsByOwner = new Map<string, RepoTarget[]>();
	for (const row of keysRes.results) {
		const match = GITHUB_KEY_RE.exec(row.repo_key);
		if (!match?.[1] || !match[2]) continue;
		const owner = match[1].toLowerCase();
		const target: RepoTarget = { repoKey: row.repo_key, owner, repo: match[2] };
		targets.push(target);
		const list = targetsByOwner.get(owner) ?? [];
		list.push(target);
		targetsByOwner.set(owner, list);
	}

	if (hasApp) {
		return syncWithGitHubApp(env, targetsByOwner, nowSecs, fetchImpl);
	}

	let subrequests = 0;
	let syncedRepos = 0;
	let openPrs = 0;
	const token = pat ?? "";

	for (const target of targets) {
		if (subrequests >= MAX_SUBREQUESTS_PER_RUN) break;
		subrequests++;
		const pulls = await githubGet<GitHubPullApi[]>(
			`https://api.github.com/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/pulls?state=open&per_page=30`,
			token,
			fetchImpl,
		);
		if (!pulls) continue;
		syncedRepos++;

		const normalized: NormalizedPr[] = [];
		for (const pr of pulls) {
			openPrs++;
			let checksState = "unknown";
			const headSha = pr.head?.sha;
			if (headSha && subrequests < MAX_SUBREQUESTS_PER_RUN) {
				subrequests++;
				const checks = await githubGet<GitHubCheckRunsApi>(
					`https://api.github.com/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/commits/${encodeURIComponent(headSha)}/check-runs?per_page=50`,
					token,
					fetchImpl,
				);
				if (checks) checksState = summarizeChecks(checks);
			}
			normalized.push({
				number: pr.number,
				title: pr.title,
				author: pr.user?.login ?? "unknown",
				draft: Boolean(pr.draft),
				reviewState: (pr.requested_reviewers?.length ?? 0) > 0 ? "review_required" : "open",
				checksState,
				createdAt: parseUnixSecs(pr.created_at),
				updatedAt: parseUnixSecs(pr.updated_at),
				url: pr.html_url,
			});
		}
		await persistRepoPulls(env.DB, target.repoKey, normalized, nowSecs);
	}

	return { syncedRepos, openPrs };
}
