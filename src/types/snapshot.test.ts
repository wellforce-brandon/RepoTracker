import { describe, expect, it } from "vitest";
import snapshotSchema from "../../schema/snapshot.schema.json";
import { enrichLocalRepoRow, isSnapshot, repoStateToRepoRow, type Snapshot } from "./snapshot";

function makeValidSnapshot(): Snapshot {
	return {
		schema_version: 1,
		snapshot_id: "11111111-2222-4333-8444-555555555555",
		machine: {
			machine_id: "pendragon",
			display_name: "Pendragon",
			os: "linux",
			git_version: "2.56.1",
			app_version: "1.5.1",
		},
		scanned_at: 1797542400,
		duration_ms: 420,
		repo_count: 2,
		error_count: 1,
		repos: [
			{
				repo_key: "github.com/wellforce-brandon/tcg",
				name: "tcg",
				path: "/home/brandon/Repos/tcg",
				remote_url: "git@github.com:wellforce-brandon/tcg.git",
				current_branch: null,
				detached: true,
				default_branch: "main",
				upstream: null,
				ahead: 2,
				behind: 0,
				default_behind_origin: 77,
				default_ahead_origin: 0,
				last_commit: {
					sha: "abcdef123456",
					committed_at: 1797500000,
					subject: null,
				},
				last_fetch_at: 1797400000,
				working_tree: {
					staged: 1,
					unstaged: 0,
					untracked: 3,
					conflicted: 0,
					latest_dirty_mtime: 1797501000,
					plan_files: ["tasks/idea.md"],
				},
				worktrees: [
					{
						path: "/home/brandon/Repos/tcg",
						branch: null,
						head: "abcdef123456",
						is_main: true,
						locked: false,
						prunable: false,
						staged: 1,
						unstaged: 0,
						untracked: 3,
						conflicted: 0,
						status_skipped: false,
						last_commit_at: 1797500000,
						merged_into_default: null,
					},
				],
				stashes: [
					{
						index: 0,
						ref_name: "stash@{0}",
						created_at: 1797400000,
						subject: null,
						branch: "main",
					},
				],
				branches: [
					{
						name: "main",
						upstream: "origin/main",
						ahead_upstream: 0,
						behind_upstream: 77,
						upstream_gone: false,
						ahead_default: 0,
						behind_default: 77,
						last_commit_at: 1797450000,
						merged: false,
					},
				],
				error: null,
			},
			{
				repo_key: "local:pendragon:/home/brandon/Repos/broken",
				name: "broken",
				path: "/home/brandon/Repos/broken",
				remote_url: null,
				current_branch: null,
				detached: false,
				default_branch: "main",
				upstream: null,
				ahead: 0,
				behind: 0,
				default_behind_origin: null,
				default_ahead_origin: null,
				last_commit: null,
				last_fetch_at: null,
				working_tree: {
					staged: 0,
					unstaged: 0,
					untracked: 0,
					conflicted: 0,
					latest_dirty_mtime: null,
					plan_files: [],
				},
				worktrees: [],
				stashes: [],
				branches: [],
				error: "fatal: not a git repository",
			},
		],
	};
}

describe("snapshot type guards and schema contract", () => {
	it("should accept a valid Snapshot payload", () => {
		const valid = makeValidSnapshot();
		expect(isSnapshot(valid)).toBe(true);
	});

	it("should reject malformed or partial Snapshot payloads", () => {
		expect(isSnapshot(null)).toBe(false);
		expect(isSnapshot("not-an-object")).toBe(false);

		const missingMachine = { ...makeValidSnapshot(), machine: null };
		expect(isSnapshot(missingMachine)).toBe(false);

		const badRepo = makeValidSnapshot();
		badRepo.repos = [{ name: "incomplete" } as unknown as Snapshot["repos"][number]];
		expect(isSnapshot(badRepo)).toBe(false);
	});

	it("should map RepoState into RepoRow for remote display", () => {
		const snap = makeValidSnapshot();
		const tcg = snap.repos[0];
		const broken = snap.repos[1];
		expect(tcg).toBeDefined();
		expect(broken).toBeDefined();
		if (!tcg || !broken) return;

		const row = repoStateToRepoRow(tcg, 0);
		expect(row.id).toBe(-1);
		expect(row.isRemote).toBe(true);
		expect(row.currentBranch).toBe("(detached)");
		expect(row.syncStatus).toBe("ahead");
		expect(row.hasUncommitted).toBe(true);
		expect(row.lastCommitMessage).toBeNull();
		expect(row.workingTree?.plan_files).toEqual(["tasks/idea.md"]);
		expect(row.worktrees).toHaveLength(1);
		expect(row.stashes).toHaveLength(1);

		const brokenRow = repoStateToRepoRow(broken, 1);
		expect(brokenRow.id).toBe(-2);
		expect(brokenRow.syncStatus).toBe("unknown");
		expect(brokenRow.probeError).toBe("fatal: not a git repository");
	});

	it("should match required fields in schema/snapshot.schema.json", () => {
		const snap = makeValidSnapshot();
		for (const key of snapshotSchema.required) {
			expect(snap).toHaveProperty(key);
		}
		const firstRepo = snap.repos[0];
		expect(firstRepo).toBeDefined();
		if (!firstRepo) return;
		for (const key of snapshotSchema.definitions.RepoState.required) {
			expect(firstRepo).toHaveProperty(key);
		}
	});

	it("accepts populated pull_safety and refreshes live local row metrics", () => {
		const snap = makeValidSnapshot();
		const first = snap.repos[0];
		if (!first) return;
		first.ahead = 0;
		first.behind = 3;
		first.current_branch = "main";
		first.detached = false;
		first.pull_safety = {
			target_ref: "origin/main",
			verdict: "safe_fast_forward",
			safe_to_ff: true,
			reason: "Safe to fast-forward 3 commits.",
			behind_count: 3,
			ahead_count: 0,
			local_staged_files: [],
			local_modified_files: [],
			local_untracked_files: [],
			local_files_truncated: false,
			incoming_files: ["README.md"],
			incoming_files_truncated: false,
			incoming_commits: [],
			overlapping_local_files: [],
			merge_tree_conflicts: [],
			stash_count: 0,
		};

		expect(isSnapshot(snap)).toBe(true);
		const remoteRow = repoStateToRepoRow(first, 0);
		expect(remoteRow.pullSafety?.verdict).toBe("safe_fast_forward");

		const staleLocal = repoStateToRepoRow({ ...first, behind: 0, pull_safety: null }, 0);
		staleLocal.isRemote = false;
		const refreshed = enrichLocalRepoRow(staleLocal, first);
		expect(refreshed.behindCount).toBe(3);
		expect(refreshed.syncStatus).toBe("behind");
		expect(refreshed.pullSafety?.verdict).toBe("safe_fast_forward");
	});
});
