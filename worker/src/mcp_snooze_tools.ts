import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import {
	listAttentionSnoozes,
	snoozeAttentionItem,
	unsnoozeAttentionItem,
} from "./attention_snooze";
import type { McpScope } from "./auth";
import { DomainError } from "./enrollment";
import {
	normBool,
	normInt,
	normOptionalInt,
	normStr,
	optBool,
	optInt,
	optString,
	READ_ONLY_ANNOTATIONS,
	WRITE_ANNOTATIONS,
	wrapTool,
} from "./mcp_helpers";
import { ToolRefusalError } from "./mcp_queries_overview";
import { queryPlanDetail, queryPlans } from "./plans";
import { queryOpenPlanItems, queryPlanProgress } from "./plans_progress";
import type { Env } from "./types";

function wrapDomain(run: () => Promise<unknown>) {
	return wrapTool(async () => {
		try {
			return await run();
		} catch (err) {
			if (err instanceof DomainError) {
				throw new ToolRefusalError(err.code, err.message, err.hint);
			}
			throw err;
		}
	});
}

export function registerSnoozeAndPlanMcpTools(
	server: McpServer,
	env: Env,
	scope: McpScope = "write",
): void {
	server.registerTool(
		"list_plans",
		{
			title: "RepoTracker: List Plans and Unfinished Ideas",
			description:
				"RepoTracker plans: list Markdown plan files across tasks/, plans/, planning/, docs/plans/, .claude/plans/, root plan files, and worktrees with inferred status, source/confidence, family grouping (-plan/-spec/-handoff), checkbox counts, and cross-machine deduplication.",
			inputSchema: z.object({
				machine: optString(),
				repo_key: optString(),
				committed: optBool(),
				has_open_tasks: optBool(),
				include_handoffs: optBool(),
				include_reference: optBool(),
				status: optString(),
				tag: optString(),
				needs_review: optBool(),
				stale_days: optInt(),
				stuck_in_phase_days: optInt(),
				pinned_only: optBool(),
				deduplicate: optBool(),
				group_families: optBool(),
				limit: optInt(),
				cursor: optString(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapDomain(() =>
				queryPlans(env, {
					machine: normStr(args.machine),
					repo_key: normStr(args.repo_key),
					committed: normBool(args.committed),
					has_open_tasks: normBool(args.has_open_tasks),
					include_handoffs: normBool(args.include_handoffs),
					include_reference: normBool(args.include_reference),
					status: normStr(args.status),
					tag: normStr(args.tag),
					needs_review: normBool(args.needs_review),
					stale_days: normOptionalInt(args.stale_days),
					stuck_in_phase_days: normOptionalInt(args.stuck_in_phase_days),
					pinned_only: normBool(args.pinned_only),
					deduplicate: normBool(args.deduplicate) ?? true,
					group_families: normBool(args.group_families),
					limit: normInt(args.limit, 50, 1, 200),
					cursor: normStr(args.cursor),
				}),
			),
	);

	server.registerTool(
		"get_plan",
		{
			title: "RepoTracker: Get Plan Details and Open Items",
			description:
				"RepoTracker plan detail: return one plan's title, inferred status with source/confidence, linked branch/PR, family members, machine states, and unchecked checklist item texts.",
			inputSchema: z.object({
				repo_key: z.string().min(1),
				path: z.string().min(1),
				machine: optString(),
				stale_days: optInt(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapDomain(() => {
				const repoKey = normStr(args.repo_key);
				const planPath = normStr(args.path);
				if (!repoKey || !planPath) {
					throw new ToolRefusalError("invalid_arguments", "repo_key and path are required.");
				}
				return queryPlanDetail(env, {
					repo_key: repoKey,
					path: planPath,
					machine: normStr(args.machine),
					stale_days: normOptionalInt(args.stale_days),
				});
			}),
	);

	server.registerTool(
		"get_plan_progress",
		{
			title: "RepoTracker: Get Phase-Aware Plan Progress",
			description:
				"RepoTracker plan progress: return a plan's parsed phase tree, per-phase status, percent done, current phase, open items, and repo evidence with source and confidence.",
			inputSchema: z.object({
				repo_key: z.string().min(1),
				path: z.string().min(1),
				machine: optString(),
				stale_days: optInt(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapDomain(() => {
				const repoKey = normStr(args.repo_key);
				const planPath = normStr(args.path);
				if (!repoKey || !planPath) {
					throw new ToolRefusalError("invalid_arguments", "repo_key and path are required.");
				}
				return queryPlanProgress(env, {
					repo_key: repoKey,
					path: planPath,
					machine: normStr(args.machine),
					stale_days: normOptionalInt(args.stale_days),
				});
			}),
	);

	server.registerTool(
		"list_open_items",
		{
			title: "RepoTracker: List Open Plan Checklist Items",
			description:
				"RepoTracker open items: list open and in-progress items across active plans (omitting deferred and ignored items unless include_deferred is true), with phase context and file-exists hints.",
			inputSchema: z.object({
				repo_key: optString(),
				machine: optString(),
				include_deferred: optBool(),
				pinned_only: optBool(),
				limit: optInt(),
				cursor: optString(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapDomain(() =>
				queryOpenPlanItems(env, {
					repo_key: normStr(args.repo_key),
					machine: normStr(args.machine),
					include_deferred: normBool(args.include_deferred),
					pinned_only: normBool(args.pinned_only),
					limit: normInt(args.limit, 50, 1, 200),
					cursor: normStr(args.cursor),
				}),
			),
	);

	server.registerTool(
		"list_snoozes",
		{
			title: "RepoTracker: List Snoozed Attention Items",
			description:
				"RepoTracker snooze: list currently active snoozed or acknowledged attention items with expiration timestamps and reasons.",
			inputSchema: z.object({}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		() => wrapDomain(() => listAttentionSnoozes(env)),
	);

	if (scope === "write") {
		server.registerTool(
			"snooze_attention",
			{
				title: "RepoTracker: Snooze Attention Item",
				description:
					"RepoTracker snooze: temporarily hide an attention item (by item_key) for a number of days (default 30, 1 to 365) with an optional short reason.",
				inputSchema: z.object({
					item_key: z.string().min(1),
					days: optInt(),
					reason: optString(),
				}),
				annotations: WRITE_ANNOTATIONS,
			},
			(args) =>
				wrapDomain(() => {
					const itemKey = normStr(args.item_key);
					if (!itemKey) {
						throw new ToolRefusalError("invalid_arguments", "item_key is required.");
					}
					return snoozeAttentionItem(env, {
						itemKey,
						days: normOptionalInt(args.days),
						reason: normStr(args.reason) ?? "",
						snoozedBy: "mcp",
					});
				}),
		);

		server.registerTool(
			"unsnooze_attention",
			{
				title: "RepoTracker: Unsnooze Attention Item",
				description:
					"RepoTracker snooze: remove an active snooze by item_key so the attention item immediately reappears in Radar and reports.",
				inputSchema: z.object({
					item_key: z.string().min(1),
				}),
				annotations: WRITE_ANNOTATIONS,
			},
			(args) =>
				wrapDomain(() => {
					const itemKey = normStr(args.item_key);
					if (!itemKey) {
						throw new ToolRefusalError("invalid_arguments", "item_key is required.");
					}
					return unsnoozeAttentionItem(env, itemKey);
				}),
		);
	}
}
