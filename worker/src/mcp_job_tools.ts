import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { McpScope } from "./auth";
import { DomainError } from "./enrollment";
import { cancelRemoteJob, createRemoteJob, listRemoteJobs } from "./jobs";
import {
	DESTRUCTIVE_ANNOTATIONS,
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
import { loadPinnedSet } from "./pins";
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

function parseRepoKeysArg(value: unknown): string[] | undefined {
	if (value === null || value === undefined) return undefined;
	if (Array.isArray(value)) {
		const keys = value
			.filter((item): item is string => typeof item === "string")
			.map((s) => s.trim())
			.filter((s) => s.length > 0 && s !== "null" && s !== "undefined");
		return keys.length > 0 ? keys : undefined;
	}
	const str = normStr(value);
	if (!str) return undefined;
	const parts = str
		.split(",")
		.map((s) => s.trim())
		.filter((s) => s.length > 0);
	return parts.length > 0 ? parts : undefined;
}

export function registerJobMcpTools(server: McpServer, env: Env, scope: McpScope = "write"): void {
	const allowWrites = scope === "write";
	if (allowWrites) {
		server.registerTool(
			"request_remote_pull_safe",
			{
				title: "RepoTracker: Queue Remote Safe Fast-Forward",
				description:
					"RepoTracker remote jobs: queue a safe --ff-only pull job on a paired machine (for specific repo_keys, pinned_only: true, or all clean safe repos). Target machine re-verifies safety live and never touches dirty, colliding, or diverged repos.",
				inputSchema: z.object({
					machine_id: z.string().min(1),
					repo_keys: z.union([z.array(z.string()), z.string(), z.null()]).optional(),
					pinned_only: optBool(),
					fetch: optBool(),
					ttl_minutes: optInt(),
				}),
				annotations: WRITE_ANNOTATIONS,
			},
			(args) =>
				wrapDomain(async () => {
					const machineId = normStr(args.machine_id);
					if (!machineId) {
						throw new ToolRefusalError("invalid_arguments", "machine_id is required.");
					}
					let repoKeys = parseRepoKeysArg(args.repo_keys);
					if (normBool(args.pinned_only) === true) {
						const pinnedSet = await loadPinnedSet(env.DB);
						if (pinnedSet.size === 0) {
							throw new ToolRefusalError(
								"no_pinned_repos",
								"No repositories are pinned yet.",
								"Pin one or more repositories first with pin_repo or in RepoTracker.",
							);
						}
						if (repoKeys && repoKeys.length > 0) {
							repoKeys = repoKeys.filter((k) => pinnedSet.has(k.trim().toLowerCase()));
							if (repoKeys.length === 0) {
								throw new ToolRefusalError(
									"no_matching_pinned_repos",
									"None of the supplied repo_keys are currently pinned.",
								);
							}
						} else {
							repoKeys = Array.from(pinnedSet);
						}
					}
					const payload: { repo_keys?: string[]; fetch?: boolean } = {};
					if (repoKeys) payload.repo_keys = repoKeys;
					const fetchVal = normBool(args.fetch);
					if (fetchVal !== undefined) payload.fetch = fetchVal;
					return createRemoteJob(env, {
						machineId,
						action: "pull_safe",
						payload,
						requestedBy: "mcp",
						caller: { kind: "mcp", scope: "write", tokenId: null },
						ttlMinutes: normOptionalInt(args.ttl_minutes) ?? null,
					});
				}),
		);

		server.registerTool(
			"request_remote_rescan",
			{
				title: "RepoTracker: Queue Remote Rescan",
				description:
					"RepoTracker remote jobs: queue an on-demand repository scan and snapshot push on a paired machine.",
				inputSchema: z.object({
					machine_id: z.string().min(1),
					fetch: optBool(),
					ttl_minutes: optInt(),
				}),
				annotations: WRITE_ANNOTATIONS,
			},
			(args) =>
				wrapDomain(() => {
					const machineId = normStr(args.machine_id);
					if (!machineId) {
						throw new ToolRefusalError("invalid_arguments", "machine_id is required.");
					}
					const payload: { fetch?: boolean } = {};
					const fetchVal = normBool(args.fetch);
					if (fetchVal !== undefined) payload.fetch = fetchVal;
					return createRemoteJob(env, {
						machineId,
						action: "rescan",
						payload,
						requestedBy: "mcp",
						caller: { kind: "mcp", scope: "write", tokenId: null },
						ttlMinutes: normOptionalInt(args.ttl_minutes) ?? null,
					});
				}),
		);

		server.registerTool(
			"request_remote_t3_handoff",
			{
				title: "RepoTracker: Launch Remote T3 Code Handoff",
				description:
					"RepoTracker remote jobs: queue a T3 Code handoff thread launch on a paired machine for a specific repo_key. The target machine builds the fresh handoff locally inside its configured scan roots and opens a T3 thread.",
				inputSchema: z.object({
					machine_id: z.string().min(1),
					repo_key: z.string().min(1),
					title: optString(),
					handoff_dir: optString(),
					save_handoff_file: optBool(),
					provider: optString(),
					model: optString(),
					ttl_minutes: optInt(),
				}),
				annotations: WRITE_ANNOTATIONS,
			},
			(args) =>
				wrapDomain(() => {
					const machineId = normStr(args.machine_id);
					const repoKey = normStr(args.repo_key);
					if (!machineId || !repoKey) {
						throw new ToolRefusalError(
							"invalid_arguments",
							"machine_id and repo_key are required.",
						);
					}
					const payload: Record<string, unknown> = { repo_key: repoKey };
					const title = normStr(args.title);
					if (title) payload.title = title;
					const handoffDir = normStr(args.handoff_dir);
					if (handoffDir) payload.handoff_dir = handoffDir;
					const saveFile = normBool(args.save_handoff_file);
					if (saveFile !== undefined) payload.save_handoff_file = saveFile;
					const provider = normStr(args.provider);
					if (provider) payload.provider = provider;
					const model = normStr(args.model);
					if (model) payload.model = model;
					return createRemoteJob(env, {
						machineId,
						action: "launch_t3_handoff",
						payload,
						requestedBy: "mcp",
						caller: { kind: "mcp", scope: "write", tokenId: null },
						ttlMinutes: normOptionalInt(args.ttl_minutes) ?? null,
					});
				}),
		);

		server.registerTool(
			"request_remote_update",
			{
				title: "RepoTracker: Update App or CLI on Remote Machine",
				description:
					"RepoTracker remote jobs: queue a self-update job on a paired machine (e.g. colt-shine desktop app via signed Tauri updater, or pendragon Linux CLI via clean git pull --ff-only + cargo build --release). Pass check_only: true to check for updates without restarting.",
				inputSchema: z.object({
					machine_id: z.string().min(1),
					check_only: optBool(),
					ttl_minutes: optInt(),
				}),
				annotations: WRITE_ANNOTATIONS,
			},
			(args) =>
				wrapDomain(() => {
					const machineId = normStr(args.machine_id);
					if (!machineId) {
						throw new ToolRefusalError("invalid_arguments", "machine_id is required.");
					}
					const payload: { check_only?: boolean } = {};
					const checkOnly = normBool(args.check_only);
					if (checkOnly !== undefined) payload.check_only = checkOnly;
					return createRemoteJob(env, {
						machineId,
						action: "self_update",
						payload,
						requestedBy: "mcp",
						caller: { kind: "mcp", scope: "write", tokenId: null },
						ttlMinutes: normOptionalInt(args.ttl_minutes) ?? null,
					});
				}),
		);
	}

	server.registerTool(
		"list_remote_jobs",
		{
			title: "RepoTracker: List Remote Jobs",
			description:
				"RepoTracker remote jobs: list queued, running, completed, failed, cancelled, or expired remote pull_safe and rescan jobs across paired machines.",
			inputSchema: z.object({
				machine: optString(),
				status: optString(),
				limit: optInt(),
				cursor: optString(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapDomain(() =>
				listRemoteJobs(env, {
					machineId: normStr(args.machine),
					status: normStr(args.status),
					limit: normInt(args.limit, 25, 1, 100),
					cursor: normStr(args.cursor),
				}),
			),
	);

	if (allowWrites) {
		server.registerTool(
			"cancel_remote_job",
			{
				title: "RepoTracker: Cancel Pending Remote Job",
				description:
					"RepoTracker remote jobs: cancel a queued pending remote job by job_id before the target machine claims it.",
				inputSchema: z.object({
					job_id: z.string().min(1),
				}),
				annotations: DESTRUCTIVE_ANNOTATIONS,
			},
			(args) =>
				wrapDomain(() => {
					const jobId = normStr(args.job_id);
					if (!jobId) {
						throw new ToolRefusalError("invalid_arguments", "job_id is required.");
					}
					return cancelRemoteJob(env, jobId, { kind: "mcp", scope: "write", tokenId: null });
				}),
		);
	}
}
