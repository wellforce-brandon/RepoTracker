import { describe, expect, it } from "vitest";
import {
	buildWorktreeCleanupCommand,
	classifyWorktreeBucket,
	detectWorktreeAgentKind,
	isPlanArchiveOutcome,
	isPlanCleanupInspection,
	isPlanDeleteOutcome,
} from "./cleanup";
import type { WorktreeState } from "./snapshot";

function makeWt(overrides: Partial<WorktreeState> = {}): WorktreeState {
	return {
		path: "C:\\Github\\tcg\\.claude\\worktrees\\wt1",
		branch: "claude/done-task",
		head: "abcdef12",
		is_main: false,
		locked: false,
		prunable: false,
		staged: 0,
		unstaged: 0,
		untracked: 0,
		conflicted: 0,
		status_skipped: false,
		last_commit_at: 1797500000,
		merged_into_default: true,
		ahead_of_default: 0,
		agent_kind: "claude",
		...overrides,
	};
}

describe("cleanup worktree helpers", () => {
	it("detects agent kinds from branch and path", () => {
		expect(detectWorktreeAgentKind("claude/fix-1", "/tmp/a")).toBe("claude");
		expect(detectWorktreeAgentKind("codex/run-2", "/tmp/b")).toBe("codex");
		expect(detectWorktreeAgentKind("agent-abc", "/tmp/c")).toBe("agent");
		expect(detectWorktreeAgentKind("feature/x", "/repo/.claude/worktrees/w1")).toBe("claude");
		expect(detectWorktreeAgentKind("feature/x", "/repo/other")).toBeNull();
	});

	it("classifies worktree triage buckets accurately", () => {
		expect(classifyWorktreeBucket(makeWt({ is_main: true }))).toBe("main");
		expect(classifyWorktreeBucket(makeWt())).toBe("safe_to_remove");
		expect(classifyWorktreeBucket(makeWt({ prunable: true, merged_into_default: false }))).toBe(
			"safe_to_remove",
		);
		expect(classifyWorktreeBucket(makeWt({ unstaged: 1 }))).toBe("dirty");
		expect(
			classifyWorktreeBucket(makeWt({ merged_into_default: false, ahead_of_default: 3 })),
		).toBe("unique_commits");
		expect(classifyWorktreeBucket(makeWt({ locked: true, merged_into_default: true }))).toBe(
			"other",
		);
	});

	it("builds safe cleanup commands without force flags", () => {
		expect(buildWorktreeCleanupCommand(makeWt({ prunable: true }))).toBe("git worktree prune");
		expect(buildWorktreeCleanupCommand(makeWt(), true)).toBe(
			"git worktree remove C:\\Github\\tcg\\.claude\\worktrees\\wt1 && git branch -d claude/done-task",
		);
		expect(buildWorktreeCleanupCommand(makeWt(), false)).toBe(
			"git worktree remove C:\\Github\\tcg\\.claude\\worktrees\\wt1",
		);
	});

	it("validates plan cleanup IPC payloads with runtime type guards", () => {
		expect(
			isPlanCleanupInspection({
				path: "tasks/old.md",
				git_state: "committed_clean",
				recoverable_from_git: true,
				archive_target_path: "tasks/archive/old.md",
				already_archived: false,
				size_bytes: 512,
			}),
		).toBe(true);
		expect(
			isPlanCleanupInspection({
				path: "tasks/old.md",
				git_state: "bogus",
				recoverable_from_git: true,
				archive_target_path: "tasks/archive/old.md",
				already_archived: false,
				size_bytes: 512,
			}),
		).toBe(false);
		expect(
			isPlanArchiveOutcome({ source_path: "tasks/a.md", archive_path: "tasks/archive/a.md" }),
		).toBe(true);
		expect(
			isPlanDeleteOutcome({
				path: "tasks/a.md",
				deleted: true,
				git_state: "untracked",
				recoverable_from_git: false,
			}),
		).toBe(true);
	});
});
