import { toInt } from "./db";
import {
	type FetchFn,
	fetchAppInstallations,
	mintGitHubAppJwt,
	mintInstallationToken,
} from "./github_app";
import type { Env } from "./types";

const MAX_SUBREQUESTS_PER_RUN = 40;
const GRAPHQL_BATCH_SIZE = 20;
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

interface GraphqlPrNode {
	number: number;
	title: string;
	isDraft?: boolean;
	url: string;
	createdAt: string;
	updatedAt: string;
	author?: { login?: string } | null;
	reviewDecision?: string | null;
	reviewRequests?: { totalCount?: number } | null;
	commits?: {
		nodes?: Array<{
			commit?: {
				statusCheckRollup?: { state?: string | null } | null;
			} | null;
		}>;
	} | null;
}

interface NormalizedPr {
	number: number;
	title: string;
	author: string;
	draft: boolean;
	reviewState: string;
	checksState: string;
	createdAt: number;
	updatedAt: number;
	url: string;
}

interface RepoTarget {
	repoKey: string;
	owner: string;
	repo: string;
}

export type { FetchFn };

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

function mapGraphqlCheckState(state: string | null | undefined): string {
	switch (state) {
		case "SUCCESS":
			return "success";
		case "FAILURE":
		case "ERROR":
			return "failure";
		case "PENDING":
		case "EXPECTED":
			return "pending";
		default:
			return "unknown";
	}
}

function mapGraphqlReviewState(pr: GraphqlPrNode): string {
	if (pr.reviewDecision === "APPROVED") return "approved";
	if (pr.reviewDecision === "CHANGES_REQUESTED") return "changes_requested";
	if (pr.reviewDecision === "REVIEW_REQUIRED" || (pr.reviewRequests?.totalCount ?? 0) > 0) {
		return "review_required";
	}
	return "open";
}

async function githubGet<T>(url: string, token: string, fetchImpl: FetchFn): Promise<T | null> {
	const res = await fetchImpl(url, {
		headers: {
			Authorization: `Bearer ${token}`,
			Accept: "application/vnd.github+json",
			"User-Agent": "RepoTracker-Worker/1.15",
		},
	});
	if (!res.ok) {
		return null;
	}
	return (await res.json()) as T;
}

async function persistRepoPulls(
	db: D1Database,
	repoKey: string,
	pulls: NormalizedPr[],
	nowSecs: number,
): Promise<void> {
	const existingRows = await db
		.prepare("SELECT pr_number FROM pull_requests WHERE repo_key = ?1")
		.bind(repoKey)
		.all<{ pr_number: unknown }>();
	const openNumbers = new Set(pulls.map((p) => p.number));

	const stmts: D1PreparedStatement[] = [];
	for (const existing of existingRows.results) {
		const num = toInt(existing.pr_number);
		if (!openNumbers.has(num)) {
			stmts.push(
				db
					.prepare(
						"DELETE FROM pull_requests WHERE repo_key = ?1 AND pr_number = CAST(?2 AS INTEGER)",
					)
					.bind(repoKey, num),
			);
		}
	}

	for (const pr of pulls) {
		stmts.push(
			db
				.prepare(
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
				)
				.bind(
					repoKey,
					pr.number,
					pr.title,
					pr.author,
					pr.draft ? 1 : 0,
					pr.reviewState,
					pr.checksState,
					pr.createdAt,
					pr.updatedAt,
					pr.url,
					nowSecs,
				),
		);
	}

	if (stmts.length > 0) {
		await db.batch(stmts);
	}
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
		// Ignore if migration 0006 is not applied yet in an older DB
	}
}

async function fetchGraphqlBatch(
	batch: RepoTarget[],
	token: string,
	fetchImpl: FetchFn,
): Promise<Map<string, NormalizedPr[]>> {
	const fields = batch.map(
		(target, idx) =>
			`r${idx}: repository(owner: ${JSON.stringify(target.owner)}, name: ${JSON.stringify(target.repo)}) {
        pullRequests(states: OPEN, first: 30, orderBy: { field: UPDATED_AT, direction: DESC }) {
          nodes {
            number title isDraft url createdAt updatedAt
            author { login }
            reviewDecision
            reviewRequests(first: 1) { totalCount }
            commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
          }
        }
      }`,
	);
	const query = `query { ${fields.join("\n")} }`;
	const res = await fetchImpl("https://api.github.com/graphql", {
		method: "POST",
		headers: {
			Authorization: `Bearer ${token}`,
			Accept: "application/vnd.github+json",
			"Content-Type": "application/json",
			"User-Agent": "RepoTracker-Worker/1.15",
		},
		body: JSON.stringify({ query }),
	});
	if (!res.ok) {
		throw new Error(`GitHub GraphQL sync failed (${res.status})`);
	}
	const body = (await res.json()) as {
		data?: Record<string, { pullRequests?: { nodes?: GraphqlPrNode[] } } | null>;
	};
	const out = new Map<string, NormalizedPr[]>();
	if (!body.data) return out;
	for (let i = 0; i < batch.length; i++) {
		const target = batch[i];
		if (!target) continue;
		const repoData = body.data[`r${i}`];
		if (!repoData) continue;
		const nodes = repoData.pullRequests?.nodes ?? [];
		const prs: NormalizedPr[] = nodes.map((pr) => ({
			number: pr.number,
			title: pr.title,
			author: pr.author?.login ?? "unknown",
			draft: Boolean(pr.isDraft),
			reviewState: mapGraphqlReviewState(pr),
			checksState: mapGraphqlCheckState(
				pr.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state ?? null,
			),
			createdAt: parseUnixSecs(pr.createdAt),
			updatedAt: parseUnixSecs(pr.updatedAt),
			url: pr.url,
		}));
		out.set(target.repoKey, prs);
	}
	return out;
}

async function syncWithGitHubApp(
	env: Env,
	targetsByOwner: Map<string, RepoTarget[]>,
	nowSecs: number,
	fetchImpl: FetchFn,
): Promise<{ syncedRepos: number; openPrs: number; missingOwners: string[] }> {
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

	for (const [owner, targets] of targetsByOwner.entries()) {
		const installationId = installations.get(owner);
		if (!installationId) {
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
		const { token } = await mintInstallationToken(jwt, installationId, fetchImpl);
		await upsertSyncStatus(env.DB, owner, "ok", null, nowSecs);

		for (let i = 0; i < targets.length; i += GRAPHQL_BATCH_SIZE) {
			if (subrequests >= MAX_SUBREQUESTS_PER_RUN) break;
			subrequests++;
			const batch = targets.slice(i, i + GRAPHQL_BATCH_SIZE);
			const resultMap = await fetchGraphqlBatch(batch, token, fetchImpl);
			for (const [repoKey, prs] of resultMap.entries()) {
				syncedRepos++;
				openPrs += prs.length;
				await persistRepoPulls(env.DB, repoKey, prs, nowSecs);
			}
		}
	}

	// Clean up status rows for owners no longer present in snapshots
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

	return { syncedRepos, openPrs, missingOwners };
}

export async function syncGitHubPullRequests(
	env: Env,
	nowSecs: number,
	fetchImpl: FetchFn = fetch,
): Promise<{
	syncedRepos: number;
	openPrs: number;
	missingOwners?: string[];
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

	// Legacy PAT fallback (REST per repo) until GitHub App secrets are configured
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
