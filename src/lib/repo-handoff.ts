import type { RepoRow } from "@/hooks/useRepos";
import { getVerdictMeta, type PullSafetyVerdict } from "@/types/pull-safety";

export const DEFAULT_HANDOFF_DIR = "tasks/handoffs";

function hasControlChar(raw: string): boolean {
	for (let i = 0; i < raw.length; i += 1) {
		const code = raw.charCodeAt(i);
		if (code < 0x20 || code === 0x7f) return true;
	}
	return false;
}

export function sanitizeHandoffDir(raw?: string | null): string | null {
	if (!raw) return null;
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

export function buildHandoffFilename(
	repoName: string,
	dateYmd = new Date().toISOString().slice(0, 10),
): string {
	const slug = repoName
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
	return `${dateYmd}-${slug || "repo"}-resolution.md`;
}

export interface RepoHandoffInput {
	repo: RepoRow;
	machineId?: string;
	machineName?: string;
	machineOs?: string;
	handoffDir?: string;
	dateYmd?: string;
}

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

function inferVerdict(repo: RepoRow): PullSafetyVerdict {
	if (repo.pullSafety) return repo.pullSafety.verdict;
	const behind = repo.defaultBehindOrigin ?? repo.behindCount;
	const ahead = repo.defaultAheadOrigin ?? repo.aheadCount;
	if (repo.detached || (repo.currentBranch && repo.currentBranch !== repo.defaultBranch)) {
		return "not_on_default_branch";
	}
	if (ahead > 0) return "diverged_unpushed";
	if (behind > 0) return repo.hasUncommitted ? "needs_stash_non_overlapping" : "safe_fast_forward";
	return "up_to_date";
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

export function needsResolutionHandoff(repo: RepoRow): boolean {
	const verdict = inferVerdict(repo);
	if (verdict !== "up_to_date" && verdict !== "safe_fast_forward") return true;
	const wt = repo.workingTree;
	const dirty = wt ? wt.staged + wt.unstaged + wt.untracked + wt.conflicted : 0;
	if (dirty > 0 || repo.hasUncommitted) return true;
	if ((wt?.plan_files.length ?? 0) > 0) return true;
	if ((repo.stashes?.length ?? 0) > 0) return true;
	if ((repo.defaultBehindOrigin ?? repo.behindCount) > 0) return true;
	return Boolean(
		repo.branches?.some((b) => b.ahead_upstream > 0 || b.upstream === null || b.upstream_gone),
	);
}

export function buildRepoHandoffMarkdown(input: RepoHandoffInput): string {
	const { repo } = input;
	const ps = repo.pullSafety ?? null;
	const verdict = inferVerdict(repo);
	const verdictLabel = getVerdictMeta(verdict).label;
	const reason =
		ps?.reason ?? "No Pull Safety report available yet; start with a read-only git inspection.";
	const targetRef = ps?.target_ref ?? "none";
	const behind = ps?.behind_count ?? repo.defaultBehindOrigin ?? repo.behindCount;
	const ahead = ps?.ahead_count ?? repo.defaultAheadOrigin ?? repo.aheadCount;
	const currentBranch = repo.detached ? "detached HEAD" : (repo.currentBranch ?? "unknown");
	const machineId = input.machineId ?? (repo.isRemote ? "remote" : "local");
	const machineName = input.machineName ?? machineId;
	const machineOs = input.machineOs ?? (repo.localPath?.startsWith("/") ? "linux" : "windows");

	const lines: string[] = [
		`# AI Resolution Handoff: ${repo.name}`,
		"",
		`Goal: Resolve pull safety blockers for \`${repo.name}\` (\`${verdictLabel}\`), bring \`${repo.defaultBranch}\` cleanly up to date if safe, and triage local state without losing forgotten work.`,
		"",
		"## Repository & Environment",
		"",
		`- **Repo:** \`${repo.name}\`${repo.repoKey ? ` (\`${repo.repoKey}\`)` : ""}`,
	];

	if (repo.cloneUrl) {
		lines.push(`- **Remote:** \`${repo.cloneUrl}\``);
	}
	lines.push(`- **Machine:** ${machineName} (\`${machineId}\`, \`${machineOs}\`)`);
	if (repo.isRemote) {
		if (machineOs.toLowerCase() === "linux") {
			lines.push(
				'- **Access Note:** Remote Linux host (wrap compound SSH commands in `bash -lc "..."` if the default shell is `fish`).',
			);
		} else {
			lines.push(
				`- **Access Note:** Remote host; run inspection commands on \`${machineId}\` directly.`,
			);
		}
	}
	if (repo.localPath) {
		lines.push(`- **Path:** \`${repo.localPath}\``);
	}
	lines.push(
		`- **Branch State:** current \`${currentBranch}\` | default \`${repo.defaultBranch}\` | target \`${targetRef}\` | behind \`${behind}\` | ahead \`${ahead}\``,
	);
	if (repo.lastCommitSha || repo.lastCommitMessage) {
		const shaPart = repo.lastCommitSha ? `\`${repo.lastCommitSha.slice(0, 7)}\` ` : "";
		const subject = repo.lastCommitMessage ?? "(subject redacted)";
		lines.push(`- **Last Commit:** ${shaPart}${subject}`);
	}

	lines.push(
		"",
		"## Why This Repo Needs Attention",
		"",
		`- **Verdict:** ${verdictLabel}`,
		`- **Details:** ${reason}`,
		"",
		"### Recommended Safe Playbook",
		"",
	);
	for (const [idx, step] of playbookSteps(verdict, repo.defaultBranch).entries()) {
		lines.push(`${idx + 1}. ${step}`);
	}

	const wt = repo.workingTree;
	const stashes = repo.stashes ?? [];
	const worktrees = repo.worktrees ?? [];
	const branches = repo.branches ?? [];

	lines.push(
		"",
		"## Exact Evidence From RepoTracker Snapshot",
		"",
		`- **Working tree counts:** staged \`${wt?.staged ?? 0}\` | unstaged \`${wt?.unstaged ?? 0}\` | untracked \`${wt?.untracked ?? 0}\` | conflicted \`${wt?.conflicted ?? 0}\` | stashes \`${stashes.length}\` | worktrees \`${worktrees.length}\` | local branches \`${branches.length}\``,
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
				lines.push(`- \`${commit.sha.slice(0, 7)}\` ${commit.subject ?? "(subject redacted)"}`);
			}
		}
		pushCappedList(lines, "Incoming Remote Files", ps.incoming_files, 25);
		if (ps.incoming_files_truncated) {
			lines.push("", "*Note: incoming file list was capped at 50 paths by the scanner.*");
		}
	}

	pushCappedList(lines, "Loose Plan Files", wt?.plan_files ?? [], 25);

	if (stashes.length > 0) {
		lines.push("", `### Stashes (${stashes.length})`, "");
		for (const stash of stashes.slice(0, 10)) {
			lines.push(
				`- \`${stash.ref_name}\` (${stash.branch ?? "unknown"}): ${stash.subject ?? "(subject redacted)"}`,
			);
		}
		if (stashes.length > 10) {
			lines.push(`- ...and ${stashes.length - 10} more stash(es)`);
		}
	}

	if (worktrees.length > 0) {
		const dirty = worktrees.filter(
			(w) => w.staged + w.unstaged + w.untracked + w.conflicted > 0,
		).length;
		const prunable = worktrees.filter((w) => w.prunable).length;
		const merged = worktrees.filter((w) => w.merged_into_default === true).length;
		const locked = worktrees.filter((w) => w.locked).length;
		lines.push(
			"",
			`### Worktrees (${worktrees.length} total: ${dirty} dirty, ${prunable} prunable, ${merged} merged, ${locked} locked)`,
			"",
		);
		const notable = worktrees.filter(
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

	const attentionBranches = branches.filter(
		(b) => b.ahead_upstream > 0 || b.upstream === null || b.upstream_gone,
	);
	if (attentionBranches.length > 0) {
		lines.push(
			"",
			`### Unpushed or Local-Only Branches (${attentionBranches.length} of ${branches.length} local branches)`,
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
		(input.handoffDir ? sanitizeHandoffDir(input.handoffDir) : null) ?? DEFAULT_HANDOFF_DIR;
	const targetFile = `${effectiveDir}/${buildHandoffFilename(repo.name, input.dateYmd)}`;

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

	return lines.join("\n");
}
