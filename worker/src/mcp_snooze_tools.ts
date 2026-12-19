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
import { queryPlans } from "./plans";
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
				"RepoTracker plans: list Markdown plan files in tasks/ and plans/ across repositories with title, open checkbox count, done count, committed status, and last modified time. Duplicate plans across machines are grouped by default with a machines array and machine_details (pass deduplicate: false for raw per-machine rows).",
			inputSchema: z.object({
				machine: optString(),
				repo_key: optString(),
				committed: optBool(),
				has_open_tasks: optBool(),
				include_handoffs: optBool(),
				pinned_only: optBool(),
				deduplicate: optBool(),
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
					pinned_only: normBool(args.pinned_only),
					deduplicate: normBool(args.deduplicate) ?? true,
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
