import type { Context } from "hono";
import { authenticateRead } from "./auth";
import { parseRepoStateJson, toInt } from "./db";
import { ToolRefusalError } from "./mcp_queries_overview";
import type { Env, PullSafetyVerdict, RepoState } from "./types";

interface HandoffRow {
	machine_id: string;
	display_name: string;
	os: string;
	repo_key: string;
	name: string;
	path: string;
	dirty_count: unknown;
	ahead_count: unknown;
	behind_count: unknown;
	default_behind_origin: unknown;
	state_json: string;
}

export const DEFAULT_HANDOFF_DIR = "tasks/handoffs";

function hasControlChar(raw: string): boolean {
	for (let i = 0; i < raw.length; i += 1) {
		const code = raw.charCodeAt(i);
		if (code < 0x20 || code === 0x7f) return true;
	}
	return false;
}

export function sanitizeHandoffDir(raw: string): string | null {
	if (hasControlChar(raw)) return null;
	const normalized = raw.replace(/\\/g, "/").trim();
	if (!normalized || normalized.startsWith("/") || normalized.includes(":")) return null;
	const segments: string[] = [];
	for (const seg of normalized.split("/")) {
		const part = seg.trim();
		if (!part) continue;
		if (part === "." || part === ".." || part.toLowerCase() === ".git") return null;
		segments.push(part);
	}
	return segments.length > 0 ? segments.join("/") : null;
}

export function buildHandoffFilename(repoName: string, dateYmd: string): string {
	const slug = repoName
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
	return `${dateYmd}-${slug || "repo"}-resolution.md`;
}

export interface WorkerHandoffContext {
	machine_id: string;
	display_name: string;
	os: string;
	is_remote: boolean;
	handoff_dir?: string;
	date_ymd?: string;
}

const VERDICT_LABELS: Record<PullSafetyVerdict, string> = {
	up_to_date: "Up to date",
	safe_fast_forward: "Safe to fast-forward",
	needs_stash_non_overlapping: "Needs stash before pull",
	blocked_collision: "Blocked: local file collision",
	blocked_conflict: "Blocked: merge conflict",
	diverged_unpushed: "Diverged: unpushed commits",
	not_on_default_branch: "On feature branch",
	no_remote_target: "No remote target",
	unknown: "Pull safety unknown",
};

function pushCappedList(lines: string[], heading: string, items: string[], cap: number): void {
	if (items.length === 0) return;
	lines.push("", `### ${heading} (${items.length})`, "");
	for (const item of items.slice(0, cap)) {
		lines.push(`- \`${item}\``);
	}
	if (items.length > cap) {
		lines.push(`- ...and ${items.length - cap} more`);
	}
}

function playbookSteps(verdict: PullSafetyVerdict, defaultBranch: string): string[] {
	switch (verdict) {
		case "blocked_collision":
			return [
				`Run \`git status\` and inspect each colliding file against \`origin/${defaultBranch}\` (\`git diff origin/${defaultBranch} -- <path>\` or compare contents for untracked files).`,
				"Categorize every colliding file as: identical to remote, stale duplicate, or unique local work that must be kept.",
				`Present the categorization and ask the user before moving, backing up, merging, or deleting any file; only pull \`origin/${defaultBranch}\` once collisions are cleared.`,
			];
		case "blocked_conflict":
			return [
				"Inspect each simulated merge conflict file and check local uncommitted changes with `git status` and `git diff`.",
				"Propose a safety branch or labeled stash before attempting any merge or rebase.",
				"Explain the conflict plan and wait for confirmation before editing files or finalizing the merge.",
			];
		case "needs_stash_non_overlapping":
			return [
				"Run `git status` and `git diff` to inspect every modified tracked file and review any loose plan files or untracked files.",
				'Ask the user whether to commit the tracked edits on a branch, keep them aside, or run a labeled `git stash push --include-untracked -m "pre-pull-review"`.',
				`After confirmation and clean status, run \`git fetch origin && git merge --ff-only origin/${defaultBranch}\`. Keep all stashes intact until the user reviews them.`,
			];
		case "diverged_unpushed":
			return [
				`Inspect unpushed local commits (\`git log --oneline origin/${defaultBranch}..HEAD\`) and incoming remote commits (\`git log --oneline HEAD..origin/${defaultBranch}\`).`,
				"Check whether local commits belong on a backup/feature branch or PR rather than directly on the default branch.",
				"Present options (backup branch, rebase, merge, or push to PR) and wait for approval before rewriting history.",
			];
		case "not_on_default_branch":
			return [
				"Inspect uncommitted changes and unpushed commits on the currently checked-out branch.",
				`Note that \`origin/${defaultBranch}\` can be fetched safely without switching branches (\`git fetch origin ${defaultBranch}:${defaultBranch}\` only when clean/fast-forwardable).`,
				`Confirm with the user whether to stay on this branch or finish/stash work before switching to \`${defaultBranch}\`.`,
			];
		case "safe_fast_forward":
			return [
				"Confirm `git status` is still clean (non-overlapping untracked files remain untouched).",
				`Run \`git fetch origin && git merge --ff-only origin/${defaultBranch}\`.`,
				"If loose plan files, stashes, or idle worktrees are listed below, offer a read-only triage plan without running cleanup commands.",
			];
		case "up_to_date":
		case "no_remote_target":
		case "unknown":
			return [
				"Audit uncommitted changes, loose plan files, stashes, unmerged branches, and idle/prunable worktrees read-only.",
				"Group findings into safe-to-keep, needs-review, and cleanup candidates with exact commands for the user to approve.",
				"Do not delete branches, drop stashes, or prune worktrees until explicitly approved.",
			];
	}
}

export function buildWorkerRepoHandoff(
	ctx: WorkerHandoffContext,
	repo: RepoState,
	fallbackVerdict?: PullSafetyVerdict,
): { verdict: PullSafetyVerdict; markdown: string } {
	const ps = repo.pull_safety ?? null;
	const verdict: PullSafetyVerdict = ps?.verdict ?? fallbackVerdict ?? "unknown";
	const reason =
		ps?.reason ?? "No Pull Safety report available yet; start with a read-only git inspection.";
	const targetRef = ps?.target_ref ?? "none";
	const behind = ps?.behind_count ?? repo.default_behind_origin ?? repo.behind;
	const ahead = ps?.ahead_count ?? repo.default_ahead_origin ?? repo.ahead;
	const currentBranch = repo.detached ? "detached HEAD" : (repo.current_branch ?? "unknown");

	const lines: string[] = [
		`# AI Resolution Handoff: ${repo.name}`,
		"",
		`Goal: Resolve pull safety blockers for \`${repo.name}\` (\`${VERDICT_LABELS[verdict]}\`), bring \`${repo.default_branch}\` cleanly up to date if safe, and triage local state without losing forgotten work.`,
		"",
		"## Repository & Environment",
		"",
		`- **Repo:** \`${repo.name}\` (\`${repo.repo_key}\`)`,
	];

	if (repo.remote_url) {
		lines.push(`- **Remote:** \`${repo.remote_url}\``);
	}
	lines.push(`- **Machine:** ${ctx.display_name} (\`${ctx.machine_id}\`, \`${ctx.os}\`)`);
	if (ctx.is_remote) {
		if (ctx.os.toLowerCase() === "linux") {
			lines.push(
				'- **Access Note:** Remote Linux host (wrap compound SSH commands in `bash -lc "..."` if the default shell is `fish`).',
			);
		} else {
			lines.push(
				`- **Access Note:** Remote host; run inspection commands on \`${ctx.machine_id}\` directly.`,
			);
		}
	}
	lines.push(
		`- **Path:** \`${repo.path}\``,
		`- **Branch State:** current \`${currentBranch}\` | default \`${repo.default_branch}\` | target \`${targetRef}\` | behind \`${behind}\` | ahead \`${ahead}\``,
	);
	if (repo.last_commit) {
		const shortSha = repo.last_commit.sha.slice(0, 7);
		const subject = repo.last_commit.subject ?? "(subject redacted)";
		lines.push(`- **Last Commit:** \`${shortSha}\` ${subject}`);
	}

	lines.push(
		"",
		"## Why This Repo Needs Attention",
		"",
		`- **Verdict:** ${VERDICT_LABELS[verdict]}`,
		`- **Details:** ${reason}`,
		"",
		"### Recommended Safe Playbook",
		"",
	);
	for (const [idx, step] of playbookSteps(verdict, repo.default_branch).entries()) {
		lines.push(`${idx + 1}. ${step}`);
	}

	const wt = repo.working_tree;
	lines.push(
		"",
		"## Exact Evidence From RepoTracker Snapshot",
		"",
		`- **Working tree counts:** staged \`${wt.staged}\` | unstaged \`${wt.unstaged}\` | untracked \`${wt.untracked}\` | conflicted \`${wt.conflicted}\` | stashes \`${repo.stashes.length}\` | worktrees \`${repo.worktrees.length}\` | local branches \`${repo.branches.length}\``,
	);

	if (ps) {
		pushCappedList(lines, "Colliding Local Files", ps.overlapping_local_files, 30);
		pushCappedList(lines, "Simulated Merge Conflicts", ps.merge_tree_conflicts, 30);
		pushCappedList(lines, "Local Staged Files", ps.local_staged_files, 25);
		pushCappedList(lines, "Local Modified Files", ps.local_modified_files, 25);
		pushCappedList(lines, "Local Untracked Files", ps.local_untracked_files, 25);
		if (ps.local_files_truncated) {
			lines.push("", "*Note: local file lists were capped at 50 paths by the scanner.*");
		}
		if (ps.incoming_commits.length > 0) {
			lines.push("", `### Incoming Remote Commits (${ps.incoming_commits.length})`, "");
			for (const commit of ps.incoming_commits.slice(0, 10)) {
				const subject = commit.subject ?? "(subject redacted)";
				lines.push(`- \`${commit.sha.slice(0, 7)}\` ${subject}`);
			}
		}
		pushCappedList(lines, "Incoming Remote Files", ps.incoming_files, 25);
		if (ps.incoming_files_truncated) {
			lines.push("", "*Note: incoming file list was capped at 50 paths by the scanner.*");
		}
	}

	pushCappedList(lines, "Loose Plan Files", wt.plan_files, 25);

	if (repo.stashes.length > 0) {
		lines.push("", `### Stashes (${repo.stashes.length})`, "");
		for (const stash of repo.stashes.slice(0, 10)) {
			const branch = stash.branch ?? "unknown";
			const subject = stash.subject ?? "(subject redacted)";
			lines.push(`- \`${stash.ref_name}\` (${branch}): ${subject}`);
		}
		if (repo.stashes.length > 10) {
			lines.push(`- ...and ${repo.stashes.length - 10} more stash(es)`);
		}
	}

	if (repo.worktrees.length > 0) {
		const dirty = repo.worktrees.filter(
			(w) => w.staged + w.unstaged + w.untracked + w.conflicted > 0,
		).length;
		const prunable = repo.worktrees.filter((w) => w.prunable).length;
		const merged = repo.worktrees.filter((w) => w.merged_into_default === true).length;
		const locked = repo.worktrees.filter((w) => w.locked).length;
		lines.push(
			"",
			`### Worktrees (${repo.worktrees.length} total: ${dirty} dirty, ${prunable} prunable, ${merged} merged, ${locked} locked)`,
			"",
		);
		const notable = repo.worktrees.filter(
			(w) =>
				!w.is_main &&
				(w.staged + w.unstaged + w.untracked + w.conflicted > 0 ||
					w.prunable ||
					w.locked ||
					w.merged_into_default === true),
		);
		for (const w of notable.slice(0, 8)) {
			const flags: string[] = [];
			const d = w.staged + w.unstaged + w.untracked + w.conflicted;
			if (d > 0) flags.push(`${d} dirty`);
			if (w.prunable) flags.push("prunable");
			if (w.locked) flags.push("locked");
			if (w.merged_into_default === true) flags.push("merged");
			lines.push(`- \`${w.branch ?? "(detached)"}\` at \`${w.path}\` [${flags.join(", ")}]`);
		}
		if (notable.length > 8) {
			lines.push(`- ...and ${notable.length - 8} more notable worktree(s)`);
		}
	}

	const attentionBranches = repo.branches.filter(
		(b) => b.ahead_upstream > 0 || b.upstream === null || b.upstream_gone,
	);
	if (attentionBranches.length > 0) {
		lines.push(
			"",
			`### Unpushed or Local-Only Branches (${attentionBranches.length} of ${repo.branches.length} local branches)`,
			"",
		);
		for (const b of attentionBranches.slice(0, 10)) {
			const st = b.upstream_gone
				? "upstream gone"
				: b.upstream === null
					? "no upstream"
					: `+${b.ahead_upstream} ahead of upstream`;
			lines.push(`- \`${b.name}\` (${st})`);
		}
		if (attentionBranches.length > 10) {
			lines.push(`- ...and ${attentionBranches.length - 10} more branch(es)`);
		}
	}

	const effectiveDir =
		(ctx.handoff_dir ? sanitizeHandoffDir(ctx.handoff_dir) : null) ?? DEFAULT_HANDOFF_DIR;
	const dateYmd = ctx.date_ymd ?? new Date().toISOString().slice(0, 10);
	const targetFile = `${effectiveDir}/${buildHandoffFilename(repo.name, dateYmd)}`;

	lines.push(
		"",
		"## Handoff Tracking & Designated Folder",
		"",
		`- **Designated Folder:** \`${effectiveDir}/\``,
		`- **Target Handoff File:** \`${targetFile}\``,
		`1. Create \`${effectiveDir}/\` if it does not already exist (\`mkdir -p ${effectiveDir}\` on Linux/macOS or \`New-Item -ItemType Directory -Force ${effectiveDir}\` on Windows).`,
		`2. Check the repository's \`CLAUDE.md\` and \`AGENTS.md\` for repo-specific rules, then record your read-only audit, proposed resolution plan, and final outcome in \`${targetFile}\` so any AI tool can resume cleanly.`,
		`3. Before finishing, ask the user whether to commit, archive, or remove \`${targetFile}\` once the repo is cleanly synced.`,
		"",
		"## Hard Safety Guardrails",
		"",
		"1. Start strictly read-only (`git status`, `git diff`, `git log`, `git stash show`). Present your findings and proposed plan before changing files or Git state.",
		"2. Do NOT run `git reset --hard`, `git checkout --`, `git clean -fd`, stash drop, branch delete, worktree prune, or force-push without explicit user confirmation.",
		"3. Preserve all forgotten local work and loose plan files, then report the final `git status` and every item preserved.",
		"",
	);

	return { verdict, markdown: lines.join("\n") };
}

function inferFallbackVerdict(row: HandoffRow, state: RepoState): PullSafetyVerdict {
	const behind = toInt(row.default_behind_origin, toInt(row.behind_count));
	const ahead = state.default_ahead_origin ?? toInt(row.ahead_count);
	const dirty = toInt(row.dirty_count);
	if (!state.remote_url || state.default_behind_origin === null) return "no_remote_target";
	if (state.detached || state.current_branch !== state.default_branch) {
		return "not_on_default_branch";
	}
	if (behind === 0 && ahead === 0) return "up_to_date";
	if (ahead > 0) return "diverged_unpushed";
	return dirty === 0 ? "safe_fast_forward" : "needs_stash_non_overlapping";
}

export async function queryRepoHandoff(
	env: Env,
	opts: { repo_key: string; machine?: string; handoff_dir?: string },
) {
	const repoKey = opts.repo_key.trim();
	if (!repoKey) {
		throw new ToolRefusalError("invalid_arguments", "repo_key is required.");
	}
	let effectiveHandoffDir = DEFAULT_HANDOFF_DIR;
	if (opts.handoff_dir && opts.handoff_dir.trim().length > 0) {
		const clean = sanitizeHandoffDir(opts.handoff_dir);
		if (!clean) {
			throw new ToolRefusalError(
				"invalid_arguments",
				"handoff_dir must be a safe relative path without '.', '..', drive letters, or '.git'.",
			);
		}
		effectiveHandoffDir = clean;
	}

	const binds: unknown[] = [repoKey];
	let where = "LOWER(l.repo_key) = LOWER(?1)";
	if (opts.machine?.trim()) {
		binds.push(opts.machine.trim());
		where += ` AND l.machine_id = ?${binds.length}`;
	}

	const res = await env.DB.prepare(
		`SELECT l.machine_id, m.display_name, m.os, l.repo_key, l.name, l.path,
            l.dirty_count, l.ahead_count, l.behind_count, l.default_behind_origin, l.state_json
     FROM latest_repo_state l
     JOIN machines m ON m.machine_id = l.machine_id
     WHERE ${where}
     ORDER BY l.machine_id ASC
     LIMIT 5`,
	)
		.bind(...binds)
		.all<HandoffRow>();

	const items = [];
	for (const row of res.results) {
		const state = parseRepoStateJson(row.state_json);
		if (!state) continue;
		const fallback = state.pull_safety ? undefined : inferFallbackVerdict(row, state);
		const built = buildWorkerRepoHandoff(
			{
				machine_id: row.machine_id,
				display_name: row.display_name,
				os: row.os,
				is_remote: true,
				handoff_dir: effectiveHandoffDir,
			},
			state,
			fallback,
		);
		items.push({
			machine_id: row.machine_id,
			display_name: row.display_name,
			os: row.os,
			repo_key: row.repo_key,
			name: row.name,
			path: row.path,
			verdict: built.verdict,
			handoff_dir: effectiveHandoffDir,
			markdown: built.markdown,
		});
	}

	return { count: items.length, items };
}

export async function handleGetHandoff(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const repoKey = c.req.query("repo_key")?.trim() ?? "";
	if (!repoKey) {
		return c.json({ error: "repo_key query parameter is required" }, 400);
	}
	const machine = c.req.query("machine")?.trim() || undefined;
	const handoffDir = c.req.query("handoff_dir")?.trim() || undefined;
	try {
		const result = await queryRepoHandoff(c.env, {
			repo_key: repoKey,
			machine,
			handoff_dir: handoffDir,
		});
		if (result.count === 0) {
			return c.json({ error: "Repository not found" }, 404);
		}
		return c.json(result);
	} catch (err) {
		if (err instanceof ToolRefusalError) {
			return c.json({ error: err.message }, 400);
		}
		console.error("get_handoff_error", err instanceof Error ? err.name : typeof err);
		return c.json({ error: "Internal storage error" }, 500);
	}
}
