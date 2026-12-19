import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { McpScope } from "./auth";
import { DomainError } from "./enrollment";
import { queryConventionHealth } from "./health_score";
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
	getPrepQuestions,
	listPrepStatus,
	markRepoPreppedByAgent,
	recordPrepAnswers,
} from "./prep_state";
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

export function registerPrepAndHealthMcpTools(
	server: McpServer,
	env: Env,
	scope: McpScope = "write",
): void {
	server.registerTool(
		"list_prep_status",
		{
			title: "RepoTracker: List Repo Prep Status",
			description:
				"RepoTracker Prep: list per-repo convention Prep states (not_started, handoff_sent, agent_says_done, done, needs_attention, outdated, local_only) with convention version and answer-check status.",
			inputSchema: z.object({
				repo_key: optString(),
				state: optString(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapDomain(() =>
				listPrepStatus(env, {
					repo_key: normStr(args.repo_key),
					state: normStr(args.state),
				}),
			),
	);

	server.registerTool(
		"get_prep_questions",
		{
			title: "RepoTracker: Get Repo Prep Key Questions",
			description:
				"RepoTracker Prep: return the 8-12 key verification questions for a repository to compare answers between backed-up original instruction files and restructured files.",
			inputSchema: z.object({
				repo_key: z.string().min(1),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) =>
			wrapDomain(() => {
				const repoKey = normStr(args.repo_key);
				if (!repoKey) {
					throw new ToolRefusalError("invalid_arguments", "repo_key is required.");
				}
				return getPrepQuestions(env, repoKey);
			}),
	);

	server.registerTool(
		"get_convention_health",
		{
			title: "RepoTracker: Get Convention Health Score",
			description:
				"RepoTracker health: compute the informational 0-100 convention health score per repository with concrete one-line fixes for missing points.",
			inputSchema: z.object({
				repo_key: optString(),
			}),
			annotations: READ_ONLY_ANNOTATIONS,
		},
		(args) => wrapDomain(() => queryConventionHealth(env, normStr(args.repo_key))),
	);

	if (scope === "write") {
		server.registerTool(
			"mark_repo_prepped",
			{
				title: "RepoTracker: Mark Repo Prepped (Agent Signal)",
				description:
					"RepoTracker Prep: signal that an agent finished Prep on a branch. Sets state to agent_says_done only; RepoTracker's own scan must still confirm config, passing coverage report, and backup folder.",
				inputSchema: z.object({
					repo_key: z.string().min(1),
					branch: z.string().min(1),
					convention_version: optInt(),
				}),
				annotations: WRITE_ANNOTATIONS,
			},
			(args) =>
				wrapDomain(() => {
					const repoKey = normStr(args.repo_key);
					const branch = normStr(args.branch);
					if (!repoKey || !branch) {
						throw new ToolRefusalError("invalid_arguments", "repo_key and branch are required.");
					}
					return markRepoPreppedByAgent(env, {
						repo_key: repoKey,
						branch,
						convention_version: normInt(args.convention_version, 1, 1, 100),
					});
				}),
		);

		server.registerTool(
			"record_prep_answers",
			{
				title: "RepoTracker: Record Prep Key-Question Answers",
				description:
					"RepoTracker Prep: record before/after answers for a repository's key questions. Any changed or disappeared answer marks answer_check_status failed and moves the repo to needs_attention.",
				inputSchema: z.object({
					repo_key: z.string().min(1),
					answers: z
						.array(
							z.object({
								id: z.string().min(1),
								question: z.string().optional(),
								before_answer: z.string(),
								after_answer: z.string(),
							}),
						)
						.min(1),
				}),
				annotations: WRITE_ANNOTATIONS,
			},
			(args) =>
				wrapDomain(() => {
					const repoKey = normStr(args.repo_key);
					if (!repoKey) {
						throw new ToolRefusalError("invalid_arguments", "repo_key is required.");
					}
					return recordPrepAnswers(env, {
						repo_key: repoKey,
						answers: args.answers,
					});
				}),
		);
	}
}
