import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { McpScope } from "./auth";
import {
	normBool,
	normInt,
	normStr,
	optBool,
	optInt,
	optString,
	READ_ONLY_ANNOTATIONS,
	WRITE_ANNOTATIONS,
	wrapTool,
} from "./mcp_helpers";
import { ToolRefusalError } from "./mcp_queries_overview";
import {
	getPlanForReview,
	listPlansNeedingReview,
	markPlanReviewed,
	setPlanStatusOverride,
	setPlanTags,
} from "./plan_tags";
import { listTagSuggestions, listTags } from "./plan_tags_proposals";
import type { Env } from "./types";

function parseTagList(raw: unknown): string[] {
	if (raw === null || raw === undefined || raw === "" || raw === "null") return [];
	if (Array.isArray(raw)) return raw.map((x) => String(x).trim()).filter(Boolean);
	if (typeof raw === "string") {
		return raw
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean);
	}
	return [];
}

export function registerTagAndReviewMcpTools(
	server: McpServer,
	env: Env,
	scope: McpScope = "write",
): void {
	server.registerTool(
		"list_plans_needing_review",
		{
			title: "RepoTracker: List Plans Needing Review",
			description:
				"List plans whose content_hash changed since last AI review (or never reviewed), excluding counts_only/local_only repos.",
			inputSchema: z.object({
				repo_key: optString(),
				limit: optInt(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapTool(() =>
				listPlansNeedingReview(env, {
					repo_key: normStr(args.repo_key),
					limit: normInt(args.limit, 25, 1, 100),
				}),
			),
	);

	server.registerTool(
		"get_plan_for_review",
		{
			title: "RepoTracker: Get Plan For Review",
			description:
				"Return a plan's title, excerpt, phase headings, content_hash, current tags, and available taxonomy for MCP agent review.",
			inputSchema: z.object({
				repo_key: z.string().min(1),
				path: z.string().min(1),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapTool(async () => {
				const repoKey = normStr(args.repo_key);
				const relPath = normStr(args.path);
				if (!repoKey || !relPath) {
					throw new ToolRefusalError("invalid_arguments", "repo_key and path are required.");
				}
				const detail = await getPlanForReview(env, repoKey, relPath);
				if (!detail) return { found: false, repo_key: repoKey, path: relPath };
				return detail;
			}),
	);

	server.registerTool(
		"list_tags",
		{
			title: "RepoTracker: List Topic Tags Taxonomy",
			description:
				"List the active tag taxonomy (categories, subtopics, caps, plan counts, and near-duplicate merge suggestions).",
			inputSchema: z.object({}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		() => wrapTool(() => listTags(env)),
	);

	server.registerTool(
		"list_tag_suggestions",
		{
			title: "RepoTracker: List Tag Suggestions",
			description: "List grouped new-tag proposals submitted by agents, sorted by plan_count.",
			inputSchema: z.object({
				status: optString(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) => wrapTool(() => listTagSuggestions(env, normStr(args.status) ?? "pending")),
	);

	if (scope === "read") return;

	server.registerTool(
		"set_plan_tags",
		{
			title: "RepoTracker: Set Plan Tags",
			description:
				"Write AI or manual topic tags for a plan in D1 (manual-always-wins precedence, stale-hash guard, unknown tags routed to tag_proposals).",
			inputSchema: z.object({
				repo_key: z.string().min(1),
				path: z.string().min(1),
				tags: z.union([z.array(z.string()), z.string()]).optional(),
				source: optString(),
				model: optString(),
				content_hash: optString(),
				clear_manual: optBool(),
			}),
			annotations: WRITE_ANNOTATIONS,
		},
		(args) =>
			wrapTool(() => {
				const repoKey = normStr(args.repo_key);
				const relPath = normStr(args.path);
				if (!repoKey || !relPath) {
					throw new ToolRefusalError("invalid_arguments", "repo_key and path are required.");
				}
				return setPlanTags(env, {
					repo_key: repoKey,
					path: relPath,
					tags: parseTagList(args.tags),
					source: normStr(args.source) === "manual" ? "manual" : "ai",
					model: normStr(args.model),
					content_hash: normStr(args.content_hash),
					clear_manual: normBool(args.clear_manual),
				});
			}),
	);

	server.registerTool(
		"set_plan_tag",
		{
			title: "RepoTracker: Set Manual Plan Tag",
			description:
				"Set or clear manual tags for a single plan (manual overrides AI/keyword until cleared).",
			inputSchema: z.object({
				repo_key: z.string().min(1),
				path: z.string().min(1),
				tags: z.union([z.array(z.string()), z.string()]).optional(),
				clear_manual: optBool(),
			}),
			annotations: WRITE_ANNOTATIONS,
		},
		(args) =>
			wrapTool(() => {
				const repoKey = normStr(args.repo_key);
				const relPath = normStr(args.path);
				if (!repoKey || !relPath) {
					throw new ToolRefusalError("invalid_arguments", "repo_key and path are required.");
				}
				return setPlanTags(env, {
					repo_key: repoKey,
					path: relPath,
					tags: parseTagList(args.tags),
					source: "manual",
					clear_manual: normBool(args.clear_manual),
				});
			}),
	);

	server.registerTool(
		"set_plan_status",
		{
			title: "RepoTracker: Set Plan Status Override",
			description:
				"Record an agent-verified or manual plan status in D1 (respects frontmatter precedence and stale-hash guard).",
			inputSchema: z.object({
				repo_key: z.string().min(1),
				path: z.string().min(1),
				status: z.string().min(1),
				source: optString(),
				model: optString(),
				content_hash: optString(),
			}),
			annotations: WRITE_ANNOTATIONS,
		},
		(args) =>
			wrapTool(() => {
				const repoKey = normStr(args.repo_key);
				const relPath = normStr(args.path);
				const status = normStr(args.status);
				if (!repoKey || !relPath || !status) {
					throw new ToolRefusalError(
						"invalid_arguments",
						"repo_key, path, and status are required.",
					);
				}
				return setPlanStatusOverride(env, {
					repo_key: repoKey,
					path: relPath,
					status,
					source: normStr(args.source) === "manual" ? "manual" : "ai",
					model: normStr(args.model),
					content_hash: normStr(args.content_hash),
				});
			}),
	);

	server.registerTool(
		"mark_reviewed",
		{
			title: "RepoTracker: Mark Plan Reviewed",
			description: "Record that a plan at its current content_hash has been reviewed by an agent.",
			inputSchema: z.object({
				repo_key: z.string().min(1),
				path: z.string().min(1),
				content_hash: optString(),
				model: optString(),
			}),
			annotations: WRITE_ANNOTATIONS,
		},
		(args) =>
			wrapTool(() => {
				const repoKey = normStr(args.repo_key);
				const relPath = normStr(args.path);
				if (!repoKey || !relPath) {
					throw new ToolRefusalError("invalid_arguments", "repo_key and path are required.");
				}
				return markPlanReviewed(env, {
					repo_key: repoKey,
					path: relPath,
					content_hash: normStr(args.content_hash),
					model: normStr(args.model),
				});
			}),
	);
}
