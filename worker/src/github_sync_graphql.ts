import { toInt } from "./db";
import type { FetchFn } from "./github_app";

export const GRAPHQL_BATCH_SIZE = 20;

export interface GraphqlContextNode {
	__typename?: string;
	status?: string | null;
	conclusion?: string | null;
	state?: string | null;
}

export interface GraphqlStatusRollup {
	state?: string | null;
	contexts?: {
		totalCount?: number;
		nodes?: Array<GraphqlContextNode | null>;
	} | null;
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
	headRef?: {
		target?: {
			statusCheckRollup?: GraphqlStatusRollup | null;
		} | null;
	} | null;
	commits?: {
		nodes?: Array<{
			commit?: {
				statusCheckRollup?: GraphqlStatusRollup | null;
			} | null;
		}>;
	} | null;
}

interface GraphqlMergedPrNode {
	number: number;
	title: string;
	headRefName?: string | null;
	mergedAt?: string | null;
	url: string;
}

export interface NormalizedPr {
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

export interface NormalizedMergedPr {
	number: number;
	title: string;
	headRefName: string | null;
	mergedAt: number;
	url: string;
}

export interface RepoTarget {
	repoKey: string;
	owner: string;
	repo: string;
}

export interface GraphqlBatchRepoResult {
	openPrs: NormalizedPr[];
	mergedPrs: NormalizedMergedPr[];
	canonicalRepoKey: string | null;
}

export function parseUnixSecs(iso: string | null | undefined): number {
	if (!iso) return 0;
	const ms = Date.parse(iso);
	return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
}

function summarizeRollupContexts(rollup: GraphqlStatusRollup): string | null {
	const nodes = rollup.contexts?.nodes ?? [];
	const totalCount = rollup.contexts?.totalCount ?? nodes.length;
	if (totalCount === 0 && nodes.length === 0) return "none";

	let hasPending = false;
	let hasAny = false;
	for (const node of nodes) {
		if (!node) continue;
		hasAny = true;
		if (node.__typename === "StatusContext" || node.state) {
			const st = (node.state ?? "").toUpperCase();
			if (st === "FAILURE" || st === "ERROR") return "failure";
			if (st === "PENDING" || st === "EXPECTED") hasPending = true;
		} else {
			const status = (node.status ?? "").toUpperCase();
			const conclusion = (node.conclusion ?? "").toUpperCase();
			if (status && status !== "COMPLETED") {
				hasPending = true;
				continue;
			}
			if (
				conclusion === "FAILURE" ||
				conclusion === "TIMED_OUT" ||
				conclusion === "ACTION_REQUIRED" ||
				conclusion === "STARTUP_FAILURE"
			) {
				return "failure";
			}
		}
	}
	if (!hasAny) return null;
	return hasPending ? "pending" : "success";
}

export function mapGraphqlCheckState(
	rollup: GraphqlStatusRollup | null | undefined,
	canReadChecks = true,
): string {
	if (!rollup) {
		return canReadChecks ? "none" : "unknown";
	}
	switch (rollup.state?.toUpperCase()) {
		case "SUCCESS":
			return "success";
		case "FAILURE":
		case "ERROR":
			return "failure";
		case "PENDING":
		case "EXPECTED":
			return "pending";
		default: {
			const fromContexts = summarizeRollupContexts(rollup);
			if (fromContexts) return fromContexts;
			return canReadChecks ? "none" : "unknown";
		}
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

export async function persistRepoPulls(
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

export async function persistMergedPulls(
	db: D1Database,
	repoKey: string,
	merged: NormalizedMergedPr[],
	nowSecs: number,
): Promise<void> {
	if (merged.length === 0) return;
	try {
		const stmts = merged.map((pr) =>
			db
				.prepare(
					`INSERT INTO merged_pull_requests
           (repo_key, pr_number, title, head_ref_name, merged_at, url, synced_at)
           VALUES (?1, CAST(?2 AS INTEGER), ?3, ?4, CAST(?5 AS INTEGER), ?6, CAST(?7 AS INTEGER))
           ON CONFLICT(repo_key, pr_number) DO UPDATE SET
             title = excluded.title,
             head_ref_name = excluded.head_ref_name,
             merged_at = excluded.merged_at,
             url = excluded.url,
             synced_at = excluded.synced_at`,
				)
				.bind(repoKey, pr.number, pr.title, pr.headRefName, pr.mergedAt, pr.url, nowSecs),
		);
		await db.batch(stmts);
	} catch {
		// Gracefully ignore if migration 0009 is not applied yet
	}
}

export async function fetchGraphqlBatch(
	batch: RepoTarget[],
	token: string,
	canReadChecks: boolean,
	fetchImpl: FetchFn,
): Promise<{ repos: Map<string, GraphqlBatchRepoResult>; hadCheckErrors: boolean }> {
	const fields = batch.map(
		(target, idx) =>
			`r${idx}: repository(owner: ${JSON.stringify(target.owner)}, name: ${JSON.stringify(target.repo)}) {
        nameWithOwner
        pullRequests(states: OPEN, first: 30, orderBy: { field: UPDATED_AT, direction: DESC }) {
          nodes {
            number title isDraft url createdAt updatedAt
            author { login }
            reviewDecision
            reviewRequests(first: 1) { totalCount }
            headRef {
              target {
                ... on Commit {
                  statusCheckRollup {
                    state
                    contexts(first: 25) {
                      totalCount
                      nodes {
                        __typename
                        ... on CheckRun { status conclusion }
                        ... on StatusContext { state }
                      }
                    }
                  }
                }
              }
            }
            commits(last: 1) {
              nodes {
                commit {
                  statusCheckRollup {
                    state
                    contexts(first: 25) {
                      totalCount
                      nodes {
                        __typename
                        ... on CheckRun { status conclusion }
                        ... on StatusContext { state }
                      }
                    }
                  }
                }
              }
            }
          }
        }
        mergedPrs: pullRequests(states: MERGED, first: 20, orderBy: { field: UPDATED_AT, direction: DESC }) {
          nodes { number title headRefName mergedAt url }
        }
      }`,
	);
	const res = await fetchImpl("https://api.github.com/graphql", {
		method: "POST",
		headers: {
			Authorization: `Bearer ${token}`,
			Accept: "application/vnd.github+json",
			"Content-Type": "application/json",
			"User-Agent": "RepoTracker-Worker/1.18",
		},
		body: JSON.stringify({ query: `query { ${fields.join("\n")} }` }),
	});
	if (!res.ok) {
		throw new Error(`GitHub GraphQL sync failed (${res.status})`);
	}
	const body = (await res.json()) as {
		data?: Record<
			string,
			{
				nameWithOwner?: string | null;
				pullRequests?: { nodes?: GraphqlPrNode[] };
				mergedPrs?: { nodes?: GraphqlMergedPrNode[] };
			} | null
		>;
		errors?: Array<{ message?: string; path?: unknown[] }>;
	};

	const hadCheckErrors = Boolean(
		body.errors?.some((e) => {
			const msg = (e.message ?? "").toLowerCase();
			return (
				msg.includes("check") || msg.includes("status") || msg.includes("resource not accessible")
			);
		}),
	);
	const effectiveCanReadChecks = canReadChecks && !hadCheckErrors;

	const out = new Map<string, GraphqlBatchRepoResult>();
	if (!body.data) return { repos: out, hadCheckErrors };
	for (let i = 0; i < batch.length; i++) {
		const target = batch[i];
		if (!target) continue;
		const repoData = body.data[`r${i}`];
		if (!repoData) continue;

		const canonicalRepoKey = repoData.nameWithOwner
			? `github.com/${repoData.nameWithOwner.trim().toLowerCase()}`
			: null;

		const openPrs: NormalizedPr[] = (repoData.pullRequests?.nodes ?? []).map((pr) => {
			const rollup =
				pr.commits?.nodes?.[0]?.commit?.statusCheckRollup ??
				pr.headRef?.target?.statusCheckRollup ??
				null;
			return {
				number: pr.number,
				title: pr.title,
				author: pr.author?.login ?? "unknown",
				draft: Boolean(pr.isDraft),
				reviewState: mapGraphqlReviewState(pr),
				checksState: mapGraphqlCheckState(rollup, effectiveCanReadChecks),
				createdAt: parseUnixSecs(pr.createdAt),
				updatedAt: parseUnixSecs(pr.updatedAt),
				url: pr.url,
			};
		});

		const mergedPrs: NormalizedMergedPr[] = (repoData.mergedPrs?.nodes ?? []).map((pr) => ({
			number: pr.number,
			title: pr.title,
			headRefName: pr.headRefName ?? null,
			mergedAt: parseUnixSecs(pr.mergedAt),
			url: pr.url,
		}));

		out.set(target.repoKey, { openPrs, mergedPrs, canonicalRepoKey });
	}
	return { repos: out, hadCheckErrors };
}
