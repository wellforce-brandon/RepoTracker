import { toInt } from "./db";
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

export type FetchFn = typeof fetch;

function parseUnixSecs(iso: string): number {
	const ms = Date.parse(iso);
	return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
}

function summarizeChecks(data: GitHubCheckRunsApi): string {
	const runs = data.check_runs ?? [];
	if (runs.length === 0) return "unknown";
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

async function githubGet<T>(
	url: string,
	token: string,
	fetchImpl: FetchFn,
): Promise<T | null> {
	const res = await fetchImpl(url, {
		headers: {
			Authorization: `Bearer ${token}`,
			Accept: "application/vnd.github+json",
			"User-Agent": "RepoTracker-Worker/1.6",
		},
	});
	if (!res.ok) {
		return null;
	}
	return (await res.json()) as T;
}

export async function syncGitHubPullRequests(
	env: Env,
	nowSecs: number,
	fetchImpl: FetchFn = fetch,
): Promise<{ syncedRepos: number; openPrs: number; skippedReason?: string }> {
	const token = env.GITHUB_TOKEN?.trim();
	if (!token) {
		return { syncedRepos: 0, openPrs: 0, skippedReason: "GITHUB_TOKEN not configured" };
	}

	const keysRes = await env.DB.prepare(
		"SELECT DISTINCT repo_key FROM latest_repo_state ORDER BY repo_key ASC",
	).all<{ repo_key: string }>();

	let subrequests = 0;
	let syncedRepos = 0;
	let openPrs = 0;

	for (const row of keysRes.results) {
		if (subrequests >= MAX_SUBREQUESTS_PER_RUN) break;
		const match = GITHUB_KEY_RE.exec(row.repo_key);
		if (!match || !match[1] || !match[2]) continue;

		const owner = match[1];
		const repo = match[2];
		subrequests++;
		const pulls = await githubGet<GitHubPullApi[]>(
			`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls?state=open&per_page=30`,
			token,
			fetchImpl,
		);
		if (!pulls) continue;
		syncedRepos++;

		const existingRows = await env.DB.prepare(
			"SELECT pr_number FROM pull_requests WHERE repo_key = ?1",
		)
			.bind(row.repo_key)
			.all<{ pr_number: unknown }>();
		const openNumbers = new Set(pulls.map((p) => p.number));

		const stmts: D1PreparedStatement[] = [];
		for (const existing of existingRows.results) {
			const num = toInt(existing.pr_number);
			if (!openNumbers.has(num)) {
				stmts.push(
					env.DB.prepare(
						"DELETE FROM pull_requests WHERE repo_key = ?1 AND pr_number = CAST(?2 AS INTEGER)",
					).bind(row.repo_key, num),
				);
			}
		}

		for (const pr of pulls) {
			openPrs++;
			let checksState = "unknown";
			const headSha = pr.head?.sha;
			if (headSha && subrequests < MAX_SUBREQUESTS_PER_RUN) {
				subrequests++;
				const checks = await githubGet<GitHubCheckRunsApi>(
					`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(headSha)}/check-runs?per_page=50`,
					token,
					fetchImpl,
				);
				if (checks) {
					checksState = summarizeChecks(checks);
				}
			}

			const reviewState =
				(pr.requested_reviewers?.length ?? 0) > 0 ? "review_required" : "open";
			stmts.push(
				env.DB.prepare(
					`INSERT INTO pull_requests
           (repo_key, pr_number, title, author, draft, review_state, checks_state, created_at, updated_at, url, synced_at)
           VALUES (?1, CAST(?2 AS INTEGER), ?3, ?4, CAST(?5 AS INTEGER), ?6, ?7, CAST(?8 AS INTEGER), CAST(?9 AS INTEGER), ?10, CAST(?11 AS INTEGER))
           ON CONFLICT(repo_key, pr_number) DO UPDATE SET
             title = excluded.title,
             author = excluded.author,
             draft = excluded.draft,
             review_state = excluded.review_state,
             checks_state = excluded.checks_state,
             updated_at = excluded.updated_at,
             url = excluded.url,
             synced_at = excluded.synced_at`,
				).bind(
					row.repo_key,
					pr.number,
					pr.title,
					pr.user?.login ?? "unknown",
					pr.draft ? 1 : 0,
					reviewState,
					checksState,
					parseUnixSecs(pr.created_at),
					parseUnixSecs(pr.updated_at),
					pr.html_url,
					nowSecs,
				),
			);
		}

		if (stmts.length > 0) {
			await env.DB.batch(stmts);
		}
	}

	return { syncedRepos, openPrs };
}
