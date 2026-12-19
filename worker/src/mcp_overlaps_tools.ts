import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { McpScope } from "./auth";
import {
	normInt,
	normStr,
	optInt,
	optString,
	READ_ONLY_ANNOTATIONS,
	WRITE_ANNOTATIONS,
	wrapTool,
} from "./mcp_helpers";
import { ToolRefusalError } from "./mcp_queries_overview";
import {
	findSimilarPlans,
	getOverlapCluster,
	listOverlapCandidates,
	listOverlaps,
	recordOverlap,
	resolveOverlap,
} from "./plan_overlaps";
import type { Env } from "./types";

const optFloat = () =>
	z.preprocess((v) => {
		if (v === null || v === undefined || v === "" || v === "null") return undefined;
		const n = typeof v === "number" ? v : Number(v);
		return Number.isFinite(n) ? n : undefined;
	}, z.number().optional());

export function registerOverlapMcpTools(
	server: McpServer,
	env: Env,
	scope: McpScope = "write",
): void {
	server.registerTool(
		"list_overlap_candidates",
		{
			title: "RepoTracker: List Overlap Candidates",
			description:
				"Find unconfirmed plan and phase-level overlap candidates above the similarity threshold (default 0.82), scoped to same-repo or same-owner shared-category plans.",
			inputSchema: z.object({
				repo_key: optString(),
				min_similarity: optFloat(),
				limit: optInt(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapTool(() =>
				listOverlapCandidates(env, {
					repo_key: normStr(args.repo_key),
					min_similarity: args.min_similarity,
					limit: normInt(args.limit, 25, 1, 100),
				}),
			),
	);

	server.registerTool(
		"list_overlaps",
		{
			title: "RepoTracker: List Confirmed Overlap Clusters",
			description:
				"List confirmed overlapping plan clusters with Likely superseded / Potential overlap badges and member phase alignments.",
			inputSchema: z.object({
				repo_key: optString(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) => wrapTool(() => listOverlaps(env, { repo_key: normStr(args.repo_key) })),
	);

	server.registerTool(
		"get_overlap_cluster",
		{
			title: "RepoTracker: Get Overlap Cluster",
			description:
				"Return one confirmed overlap cluster by cluster_id with all member plans and aligned phases.",
			inputSchema: z.object({
				cluster_id: z.string().min(1),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapTool(async () => {
				const cid = normStr(args.cluster_id);
				if (!cid) throw new ToolRefusalError("invalid_arguments", "cluster_id is required.");
				const cluster = await getOverlapCluster(env, cid);
				if (!cluster) return { found: false, cluster_id: cid };
				return { found: true, cluster };
			}),
	);

	server.registerTool(
		"find_similar_plans",
		{
			title: "RepoTracker: Find Similar Plans",
			description:
				"Find existing plans in the same repo or same owner that overlap in title, body, or phase headings with a given plan.",
			inputSchema: z.object({
				repo_key: z.string().min(1),
				path: z.string().min(1),
				min_similarity: optFloat(),
				limit: optInt(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapTool(() => {
				const repoKey = normStr(args.repo_key);
				const relPath = normStr(args.path);
				if (!repoKey || !relPath) {
					throw new ToolRefusalError("invalid_arguments", "repo_key and path are required.");
				}
				return findSimilarPlans(
					env,
					repoKey,
					relPath,
					args.min_similarity ?? 0.35,
					normInt(args.limit, 10, 1, 50),
				);
			}),
	);

	if (scope === "read") return;

	server.registerTool(
		"record_overlap",
		{
			title: "RepoTracker: Record Confirmed Plan Overlap",
			description:
				"Record a confirmed overlap relationship (duplicate, supersedes, partial_overlap, related) between two plans in D1.",
			inputSchema: z.object({
				plan_a_key: optString(),
				plan_b_key: optString(),
				repo_a: optString(),
				path_a: optString(),
				repo_b: optString(),
				path_b: optString(),
				relationship: z.string().min(1),
				similarity: optFloat(),
				reason: optString(),
				model: optString(),
				hash_a: optString(),
				hash_b: optString(),
			}),
			annotations: WRITE_ANNOTATIONS,
		},
		(args) =>
			wrapTool(() =>
				recordOverlap(env, {
					plan_a_key: normStr(args.plan_a_key),
					plan_b_key: normStr(args.plan_b_key),
					repo_a: normStr(args.repo_a),
					path_a: normStr(args.path_a),
					repo_b: normStr(args.repo_b),
					path_b: normStr(args.path_b),
					relationship: normStr(args.relationship) ?? "partial_overlap",
					similarity: args.similarity ?? 0.85,
					reason: normStr(args.reason),
					model: normStr(args.model),
					hash_a: normStr(args.hash_a),
					hash_b: normStr(args.hash_b),
				}),
			),
	);

	server.registerTool(
		"dismiss_overlap",
		{
			title: "RepoTracker: Dismiss Overlap Pair",
			description:
				"Mark a candidate or confirmed overlap pair as not a duplicate so it does not resurface unless hashes change and similarity jumps by >= 0.1.",
			inputSchema: z.object({
				plan_a_key: z.string().min(1),
				plan_b_key: z.string().min(1),
				reason: optString(),
				similarity: optFloat(),
				hash_a: optString(),
				hash_b: optString(),
			}),
			annotations: WRITE_ANNOTATIONS,
		},
		(args) =>
			wrapTool(() =>
				resolveOverlap(env, {
					plan_a_key: normStr(args.plan_a_key) ?? "",
					plan_b_key: normStr(args.plan_b_key) ?? "",
					action: "not_duplicate",
					reason: normStr(args.reason),
					similarity: args.similarity,
					hash_a: normStr(args.hash_a),
					hash_b: normStr(args.hash_b),
				}),
			),
	);

	server.registerTool(
		"resolve_overlap",
		{
			title: "RepoTracker: Resolve Overlap Pair",
			description:
				"Resolve an overlap pair in D1 with action not_duplicate, snooze (default 30 days), or mark_superseded.",
			inputSchema: z.object({
				plan_a_key: z.string().min(1),
				plan_b_key: z.string().min(1),
				action: z.enum(["not_duplicate", "snooze", "mark_superseded"]),
				snooze_days: optInt(),
				reason: optString(),
			}),
			annotations: WRITE_ANNOTATIONS,
		},
		(args) =>
			wrapTool(() =>
				resolveOverlap(env, {
					plan_a_key: normStr(args.plan_a_key) ?? "",
					plan_b_key: normStr(args.plan_b_key) ?? "",
					action: args.action,
					snooze_days: normInt(args.snooze_days, 30, 1, 365),
					reason: normStr(args.reason),
				}),
			),
	);
}
