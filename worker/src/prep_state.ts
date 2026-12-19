import type { Context } from "hono";
import { authenticateMachine, authenticateRead } from "./auth";
import { toInt, toNullableInt } from "./db";
import { DomainError } from "./enrollment";
import { loadRepoAliasMap, resolveCanonicalRepoKey } from "./repo_identity";
import type { Env, RepoState } from "./types";

const DAY_SECS = 86400;
const STALE_PREP_BRANCH_DAYS = 14;
const VALID_PREP_STATES = new Set([
	"not_started",
	"handoff_sent",
	"agent_says_done",
	"done",
	"needs_attention",
	"outdated",
	"local_only",
]);

export interface PrepStateRecord {
	repo_key: string;
	state: string;
	convention_version: number;
	target_version: number;
	branch: string | null;
	sent_at: number | null;
	sent_via: string | null;
	agent_done_at: number | null;
	verified_at: number | null;
	updated_at: number;
	notes: string | null;
	answer_check_status: string | null;
}

export interface PrepAnswerEntry {
	id: string;
	question?: string;
	before_answer: string;
	after_answer: string;
}

export function getTargetConventionVersion(env: Env): number {
	const parsed = Number.parseInt(env.CONVENTION_VERSION ?? "1", 10);
	return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
}

function mapPrepRow(
	row: Record<string, unknown>,
	targetVersion: number,
	nowSecs: number,
): PrepStateRecord {
	const rawState = String(row.state ?? "not_started");
	const ver = toInt(row.convention_version, 0);
	const sentAt = toNullableInt(row.sent_at);
	const agentDoneAt = toNullableInt(row.agent_done_at);
	let effectiveState = rawState;

	if (rawState === "done" && ver < targetVersion) {
		effectiveState = "outdated";
	} else if (
		(rawState === "handoff_sent" || rawState === "agent_says_done") &&
		sentAt !== null &&
		nowSecs - sentAt >= STALE_PREP_BRANCH_DAYS * DAY_SECS
	) {
		effectiveState = "needs_attention";
	}

	return {
		repo_key: String(row.repo_key ?? ""),
		state: effectiveState,
		convention_version: ver,
		target_version: targetVersion,
		branch: row.branch ? String(row.branch) : null,
		sent_at: sentAt,
		sent_via: row.sent_via ? String(row.sent_via) : null,
		agent_done_at: agentDoneAt,
		verified_at: toNullableInt(row.verified_at),
		updated_at: toInt(row.updated_at),
		notes: row.notes ? String(row.notes) : null,
		answer_check_status: row.answer_check_status ? String(row.answer_check_status) : null,
	};
}

export async function listPrepStatus(
	env: Env,
	filters: { repo_key?: string; state?: string } = {},
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<{ target_convention_version: number; repos: PrepStateRecord[] }> {
	const targetVersion = getTargetConventionVersion(env);
	const aliasMap = await loadRepoAliasMap(env);
	const targetRepo = filters.repo_key
		? resolveCanonicalRepoKey(filters.repo_key, aliasMap)
		: undefined;
	const stateFilter = filters.state?.trim().toLowerCase() || undefined;

	const storedMap = new Map<string, PrepStateRecord>();
	try {
		const rows = await env.DB.prepare("SELECT * FROM repo_prep_state ORDER BY repo_key ASC").all<
			Record<string, unknown>
		>();
		for (const row of rows.results) {
			const canonical = resolveCanonicalRepoKey(String(row.repo_key ?? ""), aliasMap);
			storedMap.set(canonical, mapPrepRow({ ...row, repo_key: canonical }, targetVersion, nowSecs));
		}
	} catch {
		// Gracefully degrade if migration 0010 is not applied yet
	}

	// Ensure all known repos appear with not_started if no prep row exists
	const repoRows = await env.DB.prepare(
		"SELECT DISTINCT repo_key FROM latest_repo_state ORDER BY repo_key ASC",
	).all<{ repo_key: string }>();
	for (const r of repoRows.results) {
		const canonical = resolveCanonicalRepoKey(r.repo_key, aliasMap);
		if (!storedMap.has(canonical)) {
			storedMap.set(canonical, {
				repo_key: canonical,
				state: "not_started",
				convention_version: 0,
				target_version: targetVersion,
				branch: null,
				sent_at: null,
				sent_via: null,
				agent_done_at: null,
				verified_at: null,
				updated_at: 0,
				notes: null,
				answer_check_status: null,
			});
		}
	}

	const repos = Array.from(storedMap.values())
		.filter((r) => !targetRepo || r.repo_key === targetRepo)
		.filter((r) => !stateFilter || r.state === stateFilter)
		.sort((a, b) => a.repo_key.localeCompare(b.repo_key));

	return {
		target_convention_version: targetVersion,
		repos,
	};
}

export async function updatePrepState(
	env: Env,
	input: {
		repo_key: string;
		state: string;
		branch?: string | null;
		sent_via?: string | null;
		convention_version?: number | null;
		notes?: string | null;
		questions_json?: string | null;
	},
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<PrepStateRecord> {
	const aliasMap = await loadRepoAliasMap(env);
	const repoKey = resolveCanonicalRepoKey(input.repo_key, aliasMap);
	const state = input.state.trim().toLowerCase();
	if (!repoKey || !VALID_PREP_STATES.has(state)) {
		throw new DomainError(400, "invalid_arguments", `Invalid prep state '${input.state}'.`);
	}
	const targetVersion = getTargetConventionVersion(env);
	const existing = await env.DB.prepare("SELECT * FROM repo_prep_state WHERE repo_key = ?1")
		.bind(repoKey)
		.first<Record<string, unknown>>();

	const sentAt = state === "handoff_sent" ? nowSecs : toNullableInt(existing?.sent_at);
	const agentDoneAt =
		state === "agent_says_done" ? nowSecs : toNullableInt(existing?.agent_done_at);
	const verifiedAt = state === "done" ? nowSecs : toNullableInt(existing?.verified_at);
	const convVer =
		input.convention_version !== undefined && input.convention_version !== null
			? Math.max(0, Math.trunc(input.convention_version))
			: toInt(existing?.convention_version, 0);

	await env.DB.prepare(
		`INSERT INTO repo_prep_state
     (repo_key, state, convention_version, target_version, branch, sent_at, sent_via, agent_done_at, verified_at, updated_at, notes, questions_json, answer_check_status)
     VALUES (?1, ?2, CAST(?3 AS INTEGER), CAST(?4 AS INTEGER), ?5, ?6, ?7, ?8, ?9, CAST(?10 AS INTEGER), ?11, ?12, ?13)
     ON CONFLICT(repo_key) DO UPDATE SET
       state = excluded.state,
       convention_version = excluded.convention_version,
       target_version = excluded.target_version,
       branch = COALESCE(excluded.branch, repo_prep_state.branch),
       sent_at = COALESCE(excluded.sent_at, repo_prep_state.sent_at),
       sent_via = COALESCE(excluded.sent_via, repo_prep_state.sent_via),
       agent_done_at = COALESCE(excluded.agent_done_at, repo_prep_state.agent_done_at),
       verified_at = COALESCE(excluded.verified_at, repo_prep_state.verified_at),
       updated_at = excluded.updated_at,
       notes = COALESCE(excluded.notes, repo_prep_state.notes),
       questions_json = COALESCE(excluded.questions_json, repo_prep_state.questions_json)`,
	)
		.bind(
			repoKey,
			state,
			convVer,
			targetVersion,
			input.branch ?? null,
			sentAt,
			input.sent_via ?? null,
			agentDoneAt,
			verifiedAt,
			nowSecs,
			input.notes ?? null,
			input.questions_json ?? null,
			existing?.answer_check_status ? String(existing.answer_check_status) : null,
		)
		.run();

	const updated = await env.DB.prepare("SELECT * FROM repo_prep_state WHERE repo_key = ?1")
		.bind(repoKey)
		.first<Record<string, unknown>>();
	return mapPrepRow(
		updated ?? { repo_key: repoKey, state, updated_at: nowSecs },
		targetVersion,
		nowSecs,
	);
}

/** Agent-callable tool: ONLY sets `agent_says_done` (or `needs_attention`); never skips scan verification. */
export async function markRepoPreppedByAgent(
	env: Env,
	input: { repo_key: string; branch: string; convention_version: number },
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<PrepStateRecord> {
	return updatePrepState(
		env,
		{
			repo_key: input.repo_key,
			state: "agent_says_done",
			branch: input.branch,
			convention_version: input.convention_version,
			notes:
				"Agent reported Prep complete; awaiting scan confirmation of config, passing coverage report, and backup folder.",
		},
		nowSecs,
	);
}

/** Scan-driven done detection: only moves a repo to `done` when scan sees valid artifacts. */
export async function reconcilePrepStatesFromRepos(
	env: Env,
	repos: RepoState[],
	nowSecs: number,
): Promise<void> {
	const targetVersion = getTargetConventionVersion(env);
	const aliasMap = await loadRepoAliasMap(env);

	for (const repo of repos) {
		const summary = repo.prep_summary;
		if (!summary) continue;
		const canonical = resolveCanonicalRepoKey(repo.repo_key, aliasMap);
		const scanConfirmsDone =
			summary.config_present &&
			(summary.convention_version ?? 0) >= targetVersion &&
			summary.coverage_report_passed === true &&
			summary.backup_dir_present === true;

		try {
			const existing = await env.DB.prepare("SELECT * FROM repo_prep_state WHERE repo_key = ?1")
				.bind(canonical)
				.first<Record<string, unknown>>();
			const prevState = existing ? String(existing.state ?? "not_started") : "not_started";
			const answerStatus = existing?.answer_check_status
				? String(existing.answer_check_status)
				: null;

			if (summary.local_only && prevState === "not_started") {
				await updatePrepState(env, { repo_key: canonical, state: "local_only" }, nowSecs);
				continue;
			}

			if (scanConfirmsDone) {
				if (answerStatus === "failed") {
					await updatePrepState(
						env,
						{
							repo_key: canonical,
							state: "needs_attention",
							convention_version: summary.convention_version ?? targetVersion,
							notes: "Scan confirmed Prep files, but key-question answer check failed.",
						},
						nowSecs,
					);
				} else if (prevState !== "done" || toInt(existing?.convention_version) < targetVersion) {
					await updatePrepState(
						env,
						{
							repo_key: canonical,
							state: "done",
							convention_version: summary.convention_version ?? targetVersion,
							notes:
								"Scan confirmed config, passing coverage report, and backup folder; queued for key-question answer check.",
						},
						nowSecs,
					);
				}
			} else if (prevState === "agent_says_done") {
				await updatePrepState(
					env,
					{
						repo_key: canonical,
						state: "needs_attention",
						notes:
							"Agent reported done, but scan did not find config + passing coverage report + backup folder.",
					},
					nowSecs,
				);
			}
		} catch {
			// Gracefully ignore if migration 0010 is not applied yet
		}
	}
}

export async function getPrepQuestions(env: Env, repoKeyRaw: string) {
	const aliasMap = await loadRepoAliasMap(env);
	const repoKey = resolveCanonicalRepoKey(repoKeyRaw, aliasMap);
	const row = await env.DB.prepare(
		"SELECT state, convention_version, questions_json, answer_check_status FROM repo_prep_state WHERE repo_key = ?1",
	)
		.bind(repoKey)
		.first<Record<string, unknown>>();

	let questions: Array<{ id: string; question: string; category?: string }> = [];
	if (row?.questions_json && typeof row.questions_json === "string") {
		try {
			const parsed = JSON.parse(row.questions_json);
			if (Array.isArray(parsed)) questions = parsed;
		} catch {
			// Fallback to defaults below
		}
	}
	if (questions.length === 0) {
		questions = [
			{ id: "install", category: "build", question: "How do you install dependencies?" },
			{ id: "test", category: "test", question: "What command(s) run the test suite?" },
			{ id: "build", category: "build", question: "How do you build or typecheck the repo?" },
			{ id: "git_rules", category: "git", question: "What are the branch and commit rules?" },
			{ id: "never_do", category: "safety", question: "What must coding agents never do?" },
			{
				id: "plans",
				category: "planning",
				question: "Where do plans go and what format is required?",
			},
			{ id: "deploy", category: "deploy", question: "What are the deploy/release steps?" },
			{ id: "lessons", category: "lessons", question: "What are the top project lessons/gotchas?" },
		];
	}
	return {
		repo_key: repoKey,
		state: row ? String(row.state ?? "not_started") : "not_started",
		answer_check_status: row?.answer_check_status ? String(row.answer_check_status) : "pending",
		questions,
	};
}

function normalizeAnswer(raw: string): string {
	return raw.trim().replace(/\s+/g, " ").toLowerCase();
}

function isNotFoundAnswer(norm: string): boolean {
	return (
		norm.length === 0 ||
		norm === "not found" ||
		norm === "none" ||
		norm === "missing" ||
		norm === "n/a" ||
		norm === "unknown"
	);
}

export async function recordPrepAnswers(
	env: Env,
	input: { repo_key: string; answers: PrepAnswerEntry[] },
	nowSecs = Math.floor(Date.now() / 1000),
) {
	const aliasMap = await loadRepoAliasMap(env);
	const repoKey = resolveCanonicalRepoKey(input.repo_key, aliasMap);
	if (!Array.isArray(input.answers) || input.answers.length === 0) {
		throw new DomainError(400, "invalid_arguments", "answers must be a non-empty array.");
	}

	const failures: Array<{ id: string; reason: string; before: string; after: string }> = [];
	for (const ans of input.answers) {
		const before = normalizeAnswer(ans.before_answer);
		const after = normalizeAnswer(ans.after_answer);
		const beforeAnswered = !isNotFoundAnswer(before);
		const afterAnswered = !isNotFoundAnswer(after);

		if (beforeAnswered && !afterAnswered) {
			failures.push({
				id: ans.id,
				reason: "Answer disappeared (answered -> not found)",
				before: ans.before_answer,
				after: ans.after_answer,
			});
		} else if (beforeAnswered && before !== after) {
			failures.push({
				id: ans.id,
				reason: "Answer changed between originals and restructured files",
				before: ans.before_answer,
				after: ans.after_answer,
			});
		}
	}

	const passed = failures.length === 0;
	const checkStatus = passed ? "passed" : "failed";
	const targetVersion = getTargetConventionVersion(env);

	await env.DB.prepare(
		`INSERT INTO repo_prep_state (repo_key, state, target_version, updated_at, answers_json, answer_check_status, notes)
     VALUES (?1, ?2, CAST(?3 AS INTEGER), CAST(?4 AS INTEGER), ?5, ?6, ?7)
     ON CONFLICT(repo_key) DO UPDATE SET
       state = CASE WHEN ?6 = 'failed' THEN 'needs_attention' ELSE repo_prep_state.state END,
       updated_at = excluded.updated_at,
       answers_json = excluded.answers_json,
       answer_check_status = excluded.answer_check_status,
       notes = excluded.notes`,
	)
		.bind(
			repoKey,
			passed ? "done" : "needs_attention",
			targetVersion,
			nowSecs,
			JSON.stringify(input.answers),
			checkStatus,
			passed
				? "Key-question answer check passed."
				: `Key-question answer check failed on ${failures.length} question(s): ${failures.map((f) => f.id).join(", ")}`,
		)
		.run();

	return {
		repo_key: repoKey,
		passed,
		answer_check_status: checkStatus,
		failures,
	};
}

export async function handleListPrepStatus(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	try {
		return c.json(
			await listPrepStatus(c.env, {
				repo_key: c.req.query("repo_key")?.trim() || undefined,
				state: c.req.query("state")?.trim() || undefined,
			}),
		);
	} catch (err) {
		console.error("list_prep_status_error", err instanceof Error ? err.name : typeof err);
		return c.json({ error: "Internal storage error" }, 500);
	}
}

export async function handleUpdatePrepState(c: Context<{ Bindings: Env }>): Promise<Response> {
	const auth = await authenticateMachine(c.req.raw, c.env);
	if (!auth) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	let body: Record<string, unknown>;
	try {
		body = (await c.req.json()) as Record<string, unknown>;
	} catch {
		return c.json({ error: "Invalid JSON body" }, 400);
	}
	try {
		const prep = await updatePrepState(c.env, {
			repo_key: String(body.repo_key ?? ""),
			state: String(body.state ?? ""),
			branch: typeof body.branch === "string" ? body.branch : null,
			sent_via: typeof body.sent_via === "string" ? body.sent_via : null,
			convention_version:
				typeof body.convention_version === "number" ? body.convention_version : null,
			notes: typeof body.notes === "string" ? body.notes : null,
			questions_json: typeof body.questions_json === "string" ? body.questions_json : null,
		});
		return c.json({ ok: true, prep });
	} catch (err) {
		if (err instanceof DomainError) {
			return c.json({ error: err.message, code: err.code }, err.status as 400);
		}
		console.error("update_prep_state_error", err instanceof Error ? err.name : typeof err);
		return c.json({ error: "Internal storage error" }, 500);
	}
}
