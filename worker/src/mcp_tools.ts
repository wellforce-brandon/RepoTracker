import { type CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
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
import type { Env } from "./types";

const optString = () => z.string().nullable().optional();
const optBool = () => z.union([z.boolean(), z.literal("true"), z.literal("false"), z.literal("null"), z.literal(""), z.null()]).optional();
const optInt = () => z.union([z.number(), z.string(), z.null()]).optional();

function normStr(value: unknown): string | undefined {
	if (value === null || value === undefined) return undefined;
	const s = String(value).trim();
	if (s === "" || s === "null" || s === "undefined") return undefined;
	return s;
}

function normBool(value: unknown): boolean | undefined {
	if (value === true || value === "true") return true;
	if (value === false || value === "false") return false;
	return undefined;
}

function normInt(value: unknown, fallback: number, min: number, max: number): number {
	const str = normStr(value);
	if (str === undefined) return fallback;
	const n = Number(str);
	if (!Number.isFinite(n)) return fallback;
	return Math.max(min, Math.min(max, Math.trunc(n)));
}

function normOptionalInt(value: unknown): number | undefined {
	const str = normStr(value);
	if (str === undefined) return undefined;
	const n = Number(str);
	return Number.isFinite(n) ? Math.trunc(n) : undefined;
}

function toolOk(data: unknown): CallToolResult {
	return {
		content: [{ type: "text", text: JSON.stringify(data) }],
	};
}

function toolRefusal(code: string, message: string, hint?: string): CallToolResult {
	return {
		isError: true,
		content: [{ type: "text", text: JSON.stringify({ error: code, message, hint }) }],
	};
}

async function wrapTool(run: () => Promise<unknown>): Promise<CallToolResult> {
	try {
		return toolOk(await run());
	} catch (err) {
		if (err instanceof ToolRefusalError) {
			return toolRefusal(err.code, err.message, err.hint);
		}
		console.error("mcp_tool_error", err instanceof Error ? err.name : typeof err);
		return toolRefusal(
			"internal",
			"Could not complete this tool call.",
			"Retry once; if the issue persists check Worker logs.",
		);
	}
}

export function createRepoTrackerMcpServer(env: Env): McpServer {
	const server = new McpServer({
		name: "repotracker",
		version: "1.6.0",
	});

	server.registerTool(
		"list_machines",
		{
			description: "List registered machines with last snapshot time and stale flag.",
			inputSchema: z.object({
				limit: optInt(),
				cursor: optString(),
			}),
		},
		(args) =>
			wrapTool(() =>
				queryMachines(env, normOptionalInt(args.limit), normStr(args.cursor)),
			),
	);

	server.registerTool(
		"get_overview",
		{
			description: "Return per-machine counts of repos, dirty repos, unpushed repos, stashes, worktrees, plan files, and attention items.",
			inputSchema: z.object({
				machine: optString(),
			}),
		},
		(args) => wrapTool(() => queryOverview(env, normStr(args.machine))),
	);

	server.registerTool(
		"list_attention",
		{
			description: "List attention items sorted by severity and age, optionally filtered by machine, kind, or minimum severity.",
			inputSchema: z.object({
				machine: optString(),
				kind: optString(),
				severity: optInt(),
				limit: optInt(),
				cursor: optString(),
			}),
		},
		(args) =>
			wrapTool(() =>
				queryAttention(env, {
					machine: normStr(args.machine),
					kind: normStr(args.kind),
					severity: normOptionalInt(args.severity),
					limit: normInt(args.limit, 25, 1, 100),
					cursor: normStr(args.cursor),
				}),
			),
	);

	server.registerTool(
		"list_repos",
		{
			description: "List repositories with summary status counts, optionally filtered by machine, dirty, ahead, or behind.",
			inputSchema: z.object({
				machine: optString(),
				dirty: optBool(),
				ahead: optBool(),
				behind: optBool(),
				limit: optInt(),
				cursor: optString(),
			}),
		},
		(args) =>
			wrapTool(() =>
				queryRepos(env, {
					machine: normStr(args.machine),
					dirty: normBool(args.dirty),
					ahead: normBool(args.ahead),
					behind: normBool(args.behind),
					limit: normInt(args.limit, 25, 1, 100),
					cursor: normStr(args.cursor),
				}),
			),
	);

	server.registerTool(
		"get_repo",
		{
			description: "Get full state of one repository on one machine or across all machines, including PRs (inline arrays capped at 25; use list_worktrees/list_stashes for paging).",
			inputSchema: z.object({
				repo_key: z.string().min(1),
				machine: optString(),
			}),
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
			description: "List worktrees for a repo or machine, optionally filtering idle, prunable, or merged worktrees.",
			inputSchema: z.object({
				machine: optString(),
				repo_key: optString(),
				idle: optBool(),
				prunable: optBool(),
				merged: optBool(),
				limit: optInt(),
				cursor: optString(),
			}),
		},
		(args) =>
			wrapTool(() =>
				queryWorktrees(env, {
					machine: normStr(args.machine),
					repo_key: normStr(args.repo_key),
					idle: normBool(args.idle),
					prunable: normBool(args.prunable),
					merged: normBool(args.merged),
					limit: normInt(args.limit, 25, 1, 100),
					cursor: normStr(args.cursor),
				}),
			),
	);

	server.registerTool(
		"list_stashes",
		{
			description: "List git stashes with age and branch, optionally filtered by repo_key or machine.",
			inputSchema: z.object({
				machine: optString(),
				repo_key: optString(),
				limit: optInt(),
				cursor: optString(),
			}),
		},
		(args) =>
			wrapTool(() =>
				queryStashes(env, {
					machine: normStr(args.machine),
					repo_key: normStr(args.repo_key),
					limit: normInt(args.limit, 25, 1, 100),
					cursor: normStr(args.cursor),
				}),
			),
	);

	server.registerTool(
		"compare_machines",
		{
			description: "Compare repositories across machines by repo_key (branch, ahead, behind, dirty, commit SHA).",
			inputSchema: z.object({
				repo_key: optString(),
				only_diff: optBool(),
				limit: optInt(),
				cursor: optString(),
			}),
		},
		(args) =>
			wrapTool(() =>
				queryCompareMachines(env, {
					repo_key: normStr(args.repo_key),
					only_diff: normBool(args.only_diff),
					limit: normInt(args.limit, 25, 1, 100),
					cursor: normStr(args.cursor),
				}),
			),
	);

	server.registerTool(
		"list_prs",
		{
			description: "List synced open GitHub pull requests with review and checks state.",
			inputSchema: z.object({
				repo_key: optString(),
				failing_only: optBool(),
				limit: optInt(),
				cursor: optString(),
			}),
		},
		(args) =>
			wrapTool(() =>
				queryPullRequests(env, {
					repo_key: normStr(args.repo_key),
					failing_only: normBool(args.failing_only),
					limit: normInt(args.limit, 25, 1, 100),
					cursor: normStr(args.cursor),
				}),
			),
	);

	server.registerTool(
		"get_history",
		{
			description: "Return how a repository's dirty, ahead, behind, worktree, and stash counts changed over retained snapshots.",
			inputSchema: z.object({
				repo_key: z.string().min(1),
				machine: optString(),
				limit: optInt(),
				cursor: optString(),
			}),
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

	return server;
}
