import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { McpScope } from "./auth";
import { DomainError } from "./enrollment";
import {
	normStr,
	optString,
	READ_ONLY_ANNOTATIONS,
	WRITE_ANNOTATIONS,
	wrapTool,
} from "./mcp_helpers";
import { ToolRefusalError } from "./mcp_queries_overview";
import { listPinnedRepos, pinRepos, unpinRepos } from "./pins";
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

function parseKeysInput(repoKeyRaw: unknown, repoKeysRaw: unknown): string[] {
	const out: string[] = [];
	const single = normStr(repoKeyRaw);
	if (single) out.push(single);
	if (Array.isArray(repoKeysRaw)) {
		for (const item of repoKeysRaw) {
			if (typeof item === "string") {
				const s = normStr(item);
				if (s) out.push(s);
			}
		}
	} else {
		const str = normStr(repoKeysRaw);
		if (str) {
			for (const part of str.split(",")) {
				const s = part.trim();
				if (s) out.push(s);
			}
		}
	}
	return out;
}

export function registerPinMcpTools(server: McpServer, env: Env, scope: McpScope = "write"): void {
	server.registerTool(
		"list_pinned_repos",
		{
			title: "RepoTracker: List Pinned Repositories",
			description:
				"RepoTracker pins: list all repositories pinned or favorited across the Desktop App, CLI, and MCP (synced via D1).",
			inputSchema: z.object({}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		() => wrapDomain(() => listPinnedRepos(env)),
	);

	if (scope !== "write") {
		return;
	}

	server.registerTool(
		"pin_repo",
		{
			title: "RepoTracker: Pin Repository",
			description:
				"RepoTracker pins: pin or favorite one or more repositories by repo_key so they float to the top and can be targeted with pinned_only: true.",
			inputSchema: z.object({
				repo_key: optString(),
				repo_keys: z.union([z.array(z.string()), z.string(), z.null()]).optional(),
			}),
			annotations: WRITE_ANNOTATIONS,
		},
		(args) =>
			wrapDomain(() => {
				const keys = parseKeysInput(args.repo_key, args.repo_keys);
				return pinRepos(env, keys, "mcp");
			}),
	);

	server.registerTool(
		"unpin_repo",
		{
			title: "RepoTracker: Unpin Repository",
			description: "RepoTracker pins: remove one or more repositories from the synced pinned list.",
			inputSchema: z.object({
				repo_key: optString(),
				repo_keys: z.union([z.array(z.string()), z.string(), z.null()]).optional(),
			}),
			annotations: WRITE_ANNOTATIONS,
		},
		(args) =>
			wrapDomain(() => {
				const keys = parseKeysInput(args.repo_key, args.repo_keys);
				return unpinRepos(env, keys);
			}),
	);
}
