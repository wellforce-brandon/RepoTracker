import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { getAttentionConfigData, updateAttentionConfigData } from "./attention_config";
import type { McpScope } from "./auth";
import {
	createPairingCode,
	DomainError,
	listPairingCodes,
	removeMachine,
	revokeMachineTokens,
	revokePairingCode,
	updateMachineMeta,
} from "./enrollment";
import {
	DESTRUCTIVE_ANNOTATIONS,
	normBool,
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

export function registerAdminMcpTools(
	server: McpServer,
	env: Env,
	scope: McpScope = "write",
): void {
	const allowWrites = scope === "write";
	if (allowWrites) {
		server.registerTool(
			"create_pairing_code",
			{
				title: "RepoTracker: Create Machine Pairing Code",
				description:
					"RepoTracker onboarding: generate a short-lived one-time pairing code (RT-XXXX-XXXX-XXXX) to enroll a new machine (Windows app or Linux CLI) into RepoTracker without manual Wrangler commands.",
				inputSchema: z.object({
					suggested_machine_id: optString(),
					suggested_display_name: optString(),
					expires_minutes: optInt(),
				}),
				annotations: WRITE_ANNOTATIONS,
			},
			(args) =>
				wrapDomain(() =>
					createPairingCode(env, {
						suggestedMachineId: normStr(args.suggested_machine_id) ?? null,
						suggestedDisplayName: normStr(args.suggested_display_name) ?? null,
						expiresMinutes: normOptionalInt(args.expires_minutes) ?? null,
						createdBy: "mcp",
					}),
				),
		);
	}

	server.registerTool(
		"list_pairing_codes",
		{
			title: "RepoTracker: List Pairing Codes",
			description:
				"RepoTracker onboarding: list active, used, and expired machine pairing codes with public code_id, masked hint, expiry, and creator (never returns raw secret codes).",
			inputSchema: z.object({}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		() => wrapDomain(() => listPairingCodes(env)),
	);

	if (allowWrites) {
		server.registerTool(
			"revoke_pairing_code",
			{
				title: "RepoTracker: Revoke Pairing Code",
				description:
					"RepoTracker onboarding: cancel an unused pairing code by code_id so it can no longer be redeemed.",
				inputSchema: z.object({
					code_id: z.string().min(1),
				}),
				annotations: DESTRUCTIVE_ANNOTATIONS,
			},
			(args) =>
				wrapDomain(() => {
					const codeId = normStr(args.code_id);
					if (!codeId) {
						throw new ToolRefusalError("invalid_arguments", "code_id is required.");
					}
					return revokePairingCode(env, codeId);
				}),
		);

		server.registerTool(
			"update_machine",
			{
				title: "RepoTracker: Update Machine Metadata",
				description:
					"RepoTracker fleet admin: update a registered machine's display_name, scan_interval_secs, or accept_jobs_from policy ('any', 'mcp_only', or machine_id array).",
				inputSchema: z.object({
					machine_id: z.string().min(1),
					display_name: optString(),
					scan_interval_secs: optInt(),
					accept_jobs_from: z.union([z.string(), z.array(z.string()), z.null()]).optional(),
				}),
				annotations: WRITE_ANNOTATIONS,
			},
			(args) =>
				wrapDomain(() => {
					const machineId = normStr(args.machine_id);
					if (!machineId) {
						throw new ToolRefusalError("invalid_arguments", "machine_id is required.");
					}
					return updateMachineMeta(env, machineId, {
						display_name: normStr(args.display_name) ?? null,
						scan_interval_secs: normOptionalInt(args.scan_interval_secs) ?? null,
						accept_jobs_from: args.accept_jobs_from ?? null,
					});
				}),
		);

		server.registerTool(
			"revoke_machine_tokens",
			{
				title: "RepoTracker: Revoke Machine D1 Tokens",
				description:
					"RepoTracker security: immediately revoke all D1-issued bearer tokens for a machine_id so the machine can no longer push or read snapshots until re-paired.",
				inputSchema: z.object({
					machine_id: z.string().min(1),
				}),
				annotations: DESTRUCTIVE_ANNOTATIONS,
			},
			(args) =>
				wrapDomain(() => {
					const machineId = normStr(args.machine_id);
					if (!machineId) {
						throw new ToolRefusalError("invalid_arguments", "machine_id is required.");
					}
					return revokeMachineTokens(env, machineId);
				}),
		);

		server.registerTool(
			"remove_machine",
			{
				title: "RepoTracker: Remove Connected Machine",
				description:
					"RepoTracker fleet cleanup: remove a machine record, revoke its D1 tokens, and purge its stored snapshots and attention items (requires confirm: true).",
				inputSchema: z.object({
					machine_id: z.string().min(1),
					confirm: optBool(),
				}),
				annotations: DESTRUCTIVE_ANNOTATIONS,
			},
			(args) =>
				wrapDomain(() => {
					const machineId = normStr(args.machine_id);
					if (!machineId) {
						throw new ToolRefusalError("invalid_arguments", "machine_id is required.");
					}
					if (normBool(args.confirm) !== true) {
						throw new ToolRefusalError(
							"confirmation_required",
							"Refusing to remove machine without confirm: true.",
							"Pass confirm: true after confirming with the user.",
						);
					}
					return removeMachine(env, machineId);
				}),
		);
	}

	server.registerTool(
		"get_attention_config",
		{
			title: "RepoTracker: Get Attention Thresholds",
			description:
				"RepoTracker configuration: inspect server attention rule thresholds (unpushed_days, dirty_default_days, old_stash_days, idle_worktree_days, far_behind_commits, pr_waiting_days, stale_machine_intervals).",
			inputSchema: z.object({}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		() => wrapDomain(() => getAttentionConfigData(env)),
	);

	if (allowWrites) {
		server.registerTool(
			"update_attention_config",
			{
				title: "RepoTracker: Update Attention Thresholds",
				description:
					"RepoTracker configuration: update one or more server attention thresholds and immediately recompute attention items across all machines.",
				inputSchema: z.object({
					unpushed_days: optInt(),
					dirty_default_days: optInt(),
					old_stash_days: optInt(),
					idle_worktree_days: optInt(),
					far_behind_commits: optInt(),
					pr_waiting_days: optInt(),
					stale_machine_intervals: optInt(),
				}),
				annotations: WRITE_ANNOTATIONS,
			},
			(args) =>
				wrapDomain(() =>
					updateAttentionConfigData(env, {
						unpushed_days: normOptionalInt(args.unpushed_days) ?? null,
						dirty_default_days: normOptionalInt(args.dirty_default_days) ?? null,
						old_stash_days: normOptionalInt(args.old_stash_days) ?? null,
						idle_worktree_days: normOptionalInt(args.idle_worktree_days) ?? null,
						far_behind_commits: normOptionalInt(args.far_behind_commits) ?? null,
						pr_waiting_days: normOptionalInt(args.pr_waiting_days) ?? null,
						stale_machine_intervals: normOptionalInt(args.stale_machine_intervals) ?? null,
					}),
				),
		);
	}
}
