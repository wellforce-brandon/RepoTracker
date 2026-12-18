import { describe, expect, it } from "vitest";
import type { RepoRow } from "@/hooks/useRepos";
import {
	buildHandoffFilename,
	buildRepoHandoffMarkdown,
	needsResolutionHandoff,
	sanitizeHandoffDir,
} from "./repo-handoff";

function makeRepo(overrides: Partial<RepoRow> = {}): RepoRow {
	return {
		id: 1,
		name: "tcg",
		localPath: "/home/brandon/Repos/tcg",
		githubUrl: "https://github.com/BoardPandas/tcg",
		defaultBranch: "main",
		currentBranch: "main",
		syncStatus: "behind",
		aheadCount: 0,
		behindCount: 125,
		hasUncommitted: true,
		lastCommitDate: "2026-12-15T21:06:51.000Z",
		lastCommitMessage: null,
		primaryLanguage: null,
		description: null,
		cloneUrl: "https://github.com/BoardPandas/tcg.git",
		notes: null,
		tags: [],
		repoKey: "github.com/boardpandas/tcg",
		lastCommitSha: "4830436abcdef",
		isRemote: true,
		workingTree: {
			staged: 0,
			unstaged: 1,
			untracked: 144,
			conflicted: 0,
			latest_dirty_mtime: null,
			plan_files: ["tasks/2026-12-13-decks-page-brief.md", "tasks/i-was-crazy-once.md"],
		},
		stashes: Array.from({ length: 12 }, (_, idx) => ({
			index: idx,
			ref_name: `stash@{${idx}}`,
			created_at: 1797400000 - idx * 3600,
			subject: idx === 0 ? null : `WIP ${idx}`,
			branch: "main",
		})),
		pullSafety: {
			target_ref: "origin/main",
			verdict: "needs_stash_non_overlapping",
			safe_to_ff: false,
			reason: "1 modified tracked file(s) exist cleanly outside incoming origin/main changes.",
			behind_count: 125,
			ahead_count: 0,
			local_staged_files: [],
			local_modified_files: ["deck-reviews/README.md"],
			local_untracked_files: ["notes.md"],
			local_files_truncated: true,
			incoming_files: ["README.md"],
			incoming_files_truncated: true,
			incoming_commits: [{ sha: "4830436111", committed_at: 1797540000, subject: null }],
			overlapping_local_files: [],
			merge_tree_conflicts: [],
			stash_count: 12,
		},
		...overrides,
	};
}

describe("deterministic repo handoff generator", () => {
	it("builds a remote Linux stash handoff with plan files, stashes, redaction, and fish note", () => {
		const repo = makeRepo();
		expect(needsResolutionHandoff(repo)).toBe(true);
		const md = buildRepoHandoffMarkdown({
			repo,
			machineId: "pendragon",
			machineName: "Pendragon",
			machineOs: "linux",
		});
		expect(md).toContain("# AI Resolution Handoff: tcg");
		expect(md).toContain("Pendragon (`pendragon`, `linux`)");
		expect(md).toContain("bash -lc");
		expect(md).toContain("deck-reviews/README.md");
		expect(md).toContain("tasks/2026-12-13-decks-page-brief.md");
		expect(md).toContain("...and 2 more stash(es)");
		expect(md).toContain("(subject redacted)");
		expect(md).toContain("## Handoff Tracking & Designated Folder");
		expect(md).toContain("tasks/handoffs/");
		expect(md).toContain("Hard Safety Guardrails");
		expect(md).not.toContain("—");
	});

	it("validates custom handoff folders and blocks path traversal", () => {
		expect(sanitizeHandoffDir("docs/ai-handoffs/")).toBe("docs/ai-handoffs");
		expect(sanitizeHandoffDir("../escape")).toBeNull();
		expect(sanitizeHandoffDir("C:\\Temp\\x")).toBeNull();
		expect(sanitizeHandoffDir(".git/hooks")).toBeNull();
		expect(buildHandoffFilename("Repo Tracker!", "2026-12-18")).toBe(
			"2026-12-18-repo-tracker-resolution.md",
		);
		const custom = buildRepoHandoffMarkdown({
			repo: makeRepo(),
			machineId: "pendragon",
			machineName: "Pendragon",
			machineOs: "linux",
			handoffDir: "docs/ai-handoffs",
			dateYmd: "2026-12-18",
		});
		expect(custom).toContain("docs/ai-handoffs/2026-12-18-tcg-resolution.md");
	});

	it("builds a local collision handoff listing colliding files cleanly", () => {
		const repo = makeRepo({
			name: "BP",
			localPath: "C:\\Github\\BP",
			isRemote: false,
			repoKey: "github.com/boardpandas/bp",
			stashes: [],
			workingTree: {
				staged: 0,
				unstaged: 0,
				untracked: 45,
				conflicted: 0,
				latest_dirty_mtime: null,
				plan_files: [],
			},
			pullSafety: {
				target_ref: "origin/main",
				verdict: "blocked_collision",
				safe_to_ff: false,
				reason: "45 local file(s) collide with incoming changes from origin/main.",
				behind_count: 44,
				ahead_count: 0,
				local_staged_files: [],
				local_modified_files: [],
				local_untracked_files: ["AGENTS.md"],
				local_files_truncated: false,
				incoming_files: ["AGENTS.md"],
				incoming_files_truncated: false,
				incoming_commits: [],
				overlapping_local_files: ["AGENTS.md"],
				merge_tree_conflicts: [],
				stash_count: 0,
			},
		});
		const md = buildRepoHandoffMarkdown({
			repo,
			machineId: "colt-shine",
			machineName: "Colt-Shine",
			machineOs: "windows",
		});
		expect(md).toContain("Blocked: local file collision");
		expect(md).toContain("### Colliding Local Files (1)");
		expect(md).toContain("`AGENTS.md`");
		expect(md).not.toContain("bash -lc");
	});

	it("marks clean up-to-date repos as not needing resolution handoff", () => {
		const clean = makeRepo({
			behindCount: 0,
			hasUncommitted: false,
			stashes: [],
			branches: [],
			workingTree: {
				staged: 0,
				unstaged: 0,
				untracked: 0,
				conflicted: 0,
				latest_dirty_mtime: null,
				plan_files: [],
			},
			pullSafety: {
				target_ref: "origin/main",
				verdict: "up_to_date",
				safe_to_ff: false,
				reason: "main is up to date.",
				behind_count: 0,
				ahead_count: 0,
				local_staged_files: [],
				local_modified_files: [],
				local_untracked_files: [],
				local_files_truncated: false,
				incoming_files: [],
				incoming_files_truncated: false,
				incoming_commits: [],
				overlapping_local_files: [],
				merge_tree_conflicts: [],
				stash_count: 0,
			},
		});
		expect(needsResolutionHandoff(clean)).toBe(false);
	});
});
