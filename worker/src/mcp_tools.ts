import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { queryAttentionChanges } from "./attention_changes";
import type { McpScope } from "./auth";
import { queryRepoHandoff } from "./handoff";
import { registerAdminMcpTools } from "./mcp_admin_tools";
import {
	normBool,
	normInt,
	normOptionalInt,
	normStr,
	optBool,
	optInt,
	optString,
	READ_ONLY_ANNOTATIONS,
	wrapTool,
} from "./mcp_helpers";
import { registerJobMcpTools } from "./mcp_job_tools";
import { registerOverlapMcpTools } from "./mcp_overlaps_tools";
import { registerPinMcpTools } from "./mcp_pin_tools";
import { registerPrepAndHealthMcpTools } from "./mcp_prep_tools";
import { queryPullSafety } from "./mcp_pull_safety";
import {
	queryCompareMachines,
	queryHistory,
	queryPullRequests,
	queryRepoDetail,
	queryStashes,
	queryWorktrees,
} from "./mcp_queries_detail";
import {
	queryAttention,
	queryMachines,
	queryOverview,
	queryRepos,
	ToolRefusalError,
} from "./mcp_queries_overview";
import { registerSnoozeAndPlanMcpTools } from "./mcp_snooze_tools";
import { registerTagAndReviewMcpTools } from "./mcp_tags_tools";
import type { Env } from "./types";

export function createRepoTrackerMcpServer(env: Env, scope: McpScope = "write"): McpServer {
	const server = new McpServer({
		name: "repotracker",
		version: "1.18.1",
	});

	server.registerTool(
		"list_machines",
		{
			title: "RepoTracker: List Machines",
			description:
				"RepoTracker radar: list registered machines (such as Colt-Shine and Pendragon) with OS, git version, last snapshot time, and stale flag.",
			inputSchema: z.object({
				limit: optInt(),
				cursor: optString(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) => wrapTool(() => queryMachines(env, normOptionalInt(args.limit), normStr(args.cursor))),
	);

	server.registerTool(
		"get_overview",
		{
			title: "RepoTracker: Get Machine Overview",
			description:
				"RepoTracker radar: return per-machine git summary counts of repositories, dirty trees, unpushed commits, stashes, worktrees, loose plan files, and attention items.",
			inputSchema: z.object({
				machine: optString(),
				pinned_only: optBool(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) => wrapTool(() => queryOverview(env, normStr(args.machine), normBool(args.pinned_only))),
	);

	server.registerTool(
		"list_attention",
		{
			title: "RepoTracker: List Attention Items",
			description:
				"RepoTracker radar: list prioritized git attention items (unpushed work, dirty default branches, old stashes, idle worktrees, far-behind branches, loose plan files, waiting PRs, stale machines) sorted by severity and age.",
			inputSchema: z.object({
				machine: optString(),
				kind: optString(),
				severity: optInt(),
				pinned_only: optBool(),
				include_snoozed: optBool(),
				limit: optInt(),
				cursor: optString(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapTool(() =>
				queryAttention(env, {
					machine: normStr(args.machine),
					kind: normStr(args.kind),
					severity: normOptionalInt(args.severity),
					pinned_only: normBool(args.pinned_only),
					include_snoozed: normBool(args.include_snoozed),
					limit: normInt(args.limit, 25, 1, 100),
					cursor: normStr(args.cursor),
				}),
			),
	);

	server.registerTool(
		"list_repos",
		{
			title: "RepoTracker: List Repositories",
			description:
				"RepoTracker git inventory: list tracked repositories with branch, dirty, ahead, behind, worktree, stash, and plan-file counts, filtered by machine, dirty, ahead, or behind.",
			inputSchema: z.object({
				machine: optString(),
				dirty: optBool(),
				ahead: optBool(),
				behind: optBool(),
				pinned_only: optBool(),
				limit: optInt(),
				cursor: optString(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapTool(() =>
				queryRepos(env, {
					machine: normStr(args.machine),
					dirty: normBool(args.dirty),
					ahead: normBool(args.ahead),
					behind: normBool(args.behind),
					pinned_only: normBool(args.pinned_only),
					limit: normInt(args.limit, 25, 1, 100),
					cursor: normStr(args.cursor),
				}),
			),
	);

	server.registerTool(
		"get_repo",
		{
			title: "RepoTracker: Get Repository Details",
			description:
				"RepoTracker git detail: get full state of one repository on one machine or across all machines, including branches, worktrees, stashes, working tree counts, and open PRs (inline arrays capped at 25; use list_worktrees/list_stashes for paging).",
			inputSchema: z.object({
				repo_key: z.string().min(1),
				machine: optString(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapTool(() => {
				const repoKey = normStr(args.repo_key);
				if (!repoKey) {
					throw new ToolRefusalError("invalid_arguments", "repo_key is required.");
				}
				return queryRepoDetail(env, repoKey, normStr(args.machine));
			}),
	);

	server.registerTool(
		"list_worktrees",
		{
			title: "RepoTracker: List Git Worktrees",
			description:
				"RepoTracker worktrees: list git worktrees for a repository or machine with branch, dirty counts, locked/prunable status, and idle or merged-into-default filters.",
			inputSchema: z.object({
				machine: optString(),
				repo_key: optString(),
				idle: optBool(),
				prunable: optBool(),
				merged: optBool(),
				bucket: optString(),
				agent_only: optBool(),
				pinned_only: optBool(),
				limit: optInt(),
				cursor: optString(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapTool(() =>
				queryWorktrees(env, {
					machine: normStr(args.machine),
					repo_key: normStr(args.repo_key),
					idle: normBool(args.idle),
					prunable: normBool(args.prunable),
					merged: normBool(args.merged),
					bucket: normStr(args.bucket),
					agent_only: normBool(args.agent_only),
					pinned_only: normBool(args.pinned_only),
					limit: normInt(args.limit, 25, 1, 100),
					cursor: normStr(args.cursor),
				}),
			),
	);

	server.registerTool(
		"list_stashes",
		{
			title: "RepoTracker: List Git Stashes",
			description:
				"RepoTracker stashes: list git stash entries with age, ref, branch, and subject (null when redacted), optionally filtered by repo_key or machine.",
			inputSchema: z.object({
				machine: optString(),
				repo_key: optString(),
				pinned_only: optBool(),
				limit: optInt(),
				cursor: optString(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapTool(() =>
				queryStashes(env, {
					machine: normStr(args.machine),
					repo_key: normStr(args.repo_key),
					pinned_only: normBool(args.pinned_only),
					limit: normInt(args.limit, 25, 1, 100),
					cursor: normStr(args.cursor),
				}),
			),
	);

	server.registerTool(
		"compare_machines",
		{
			title: "RepoTracker: Compare Machines",
			description:
				"RepoTracker cross-machine check: compare repositories across machines (Colt-Shine vs Pendragon) by repo_key for branch drift, ahead/behind counts, dirty state, and commit SHA mismatches.",
			inputSchema: z.object({
				repo_key: optString(),
				only_diff: optBool(),
				pinned_only: optBool(),
				limit: optInt(),
				cursor: optString(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapTool(() =>
				queryCompareMachines(env, {
					repo_key: normStr(args.repo_key),
					only_diff: normBool(args.only_diff),
					pinned_only: normBool(args.pinned_only),
					limit: normInt(args.limit, 25, 1, 100),
					cursor: normStr(args.cursor),
				}),
			),
	);

	server.registerTool(
		"list_prs",
		{
			title: "RepoTracker: List Open Pull Requests",
			description:
				"RepoTracker GitHub PRs: list synced open GitHub pull requests with draft status, review state, CI checks state, and bot PR grouping/summary (dependabot, Vercel, renovate, etc.).",
			inputSchema: z.object({
				repo_key: optString(),
				failing_only: optBool(),
				pinned_only: optBool(),
				include_bots: optBool(),
				group_bots: optBool(),
				limit: optInt(),
				cursor: optString(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapTool(() =>
				queryPullRequests(env, {
					repo_key: normStr(args.repo_key),
					failing_only: normBool(args.failing_only),
					pinned_only: normBool(args.pinned_only),
					include_bots: normBool(args.include_bots),
					group_bots: normBool(args.group_bots),
					limit: normInt(args.limit, 25, 1, 100),
					cursor: normStr(args.cursor),
				}),
			),
	);

	server.registerTool(
		"get_history",
		{
			title: "RepoTracker: Get Repository History",
			description:
				"RepoTracker trend history: return how a repository's dirty, ahead, behind, worktree, stash, and plan-file counts changed across retained snapshots.",
			inputSchema: z.object({
				repo_key: z.string().min(1),
				machine: optString(),
				limit: optInt(),
				cursor: optString(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapTool(() => {
				const repoKey = normStr(args.repo_key);
				if (!repoKey) {
					throw new ToolRefusalError("invalid_arguments", "repo_key is required.");
				}
				return queryHistory(env, {
					repo_key: repoKey,
					machine: normStr(args.machine),
					limit: normInt(args.limit, 25, 1, 100),
					cursor: normStr(args.cursor),
				});
			}),
	);

	server.registerTool(
		"review_pull_safety",
		{
			title: "RepoTracker: Review Pull Safety",
			description:
				"RepoTracker pull safety: audit behind or out-of-sync repositories read-only to classify safe fast-forwards vs overlapping modified/untracked files, in-memory merge conflicts, and unpushed local commits before pulling.",
			inputSchema: z.object({
				machine: optString(),
				repo_key: optString(),
				only_behind: optBool(),
				verdict: optString(),
				pinned_only: optBool(),
				limit: optInt(),
				cursor: optString(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapTool(() =>
				queryPullSafety(env, {
					machine: normStr(args.machine),
					repo_key: normStr(args.repo_key),
					only_behind: normBool(args.only_behind),
					verdict: normStr(args.verdict),
					pinned_only: normBool(args.pinned_only),
					limit: normInt(args.limit, 25, 1, 100),
					cursor: normStr(args.cursor),
				}),
			),
	);

	server.registerTool(
		"generate_repo_handoff",
		{
			title: "RepoTracker: Generate AI Resolution Handoff",
			description:
				"RepoTracker handoff template: generate a deterministic, paste-ready Markdown handoff brief for resolving a stuck or dirty repository without calling an LLM or modifying any repo.",
			inputSchema: z.object({
				repo_key: z.string().min(1),
				machine: optString(),
				handoff_dir: optString(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapTool(() => {
				const repoKey = normStr(args.repo_key);
				if (!repoKey) {
					throw new ToolRefusalError("invalid_arguments", "repo_key is required.");
				}
				return queryRepoHandoff(env, {
					repo_key: repoKey,
					machine: normStr(args.machine),
					handoff_dir: normStr(args.handoff_dir),
				});
			}),
	);

	server.registerTool(
		"list_changes",
		{
			title: "RepoTracker: List Attention Changes",
			description:
				"RepoTracker monitoring delta: list attention items that newly appeared or resolved at or after a Unix timestamp (seconds).",
			inputSchema: z.object({
				since: z.union([z.number(), z.string()]),
				machine: optString(),
				pinned_only: optBool(),
				limit: optInt(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapTool(() => {
				const since = normOptionalInt(args.since);
				if (since === undefined || since < 0) {
					throw new ToolRefusalError(
						"invalid_arguments",
						"since must be a non-negative unix timestamp in seconds.",
					);
				}
				return queryAttentionChanges(env, {
					since,
					machine: normStr(args.machine),
					pinned_only: normBool(args.pinned_only),
					limit: normInt(args.limit, 50, 1, 200),
				});
			}),
	);

	registerAdminMcpTools(server, env, scope);
	registerJobMcpTools(server, env, scope);
	registerPinMcpTools(server, env, scope);
	registerSnoozeAndPlanMcpTools(server, env, scope);
	registerPrepAndHealthMcpTools(server, env, scope);
	registerTagAndReviewMcpTools(server, env, scope);
	registerOverlapMcpTools(server, env, scope);

	return server;
}
