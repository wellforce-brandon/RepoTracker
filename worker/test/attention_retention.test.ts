import { describe, expect, it } from "vitest";
import {
	defaultThresholds,
	evaluatePullRequestAttention,
	evaluateRepoAttention,
	recomputeAllAttention,
} from "../src/attention";
import { queryAttentionChanges } from "../src/attention_changes";
import { syncGitHubPullRequests } from "../src/github_sync";
import { applyRetention } from "../src/retention";
import type { Env, RepoState } from "../src/types";
import { createTestD1 } from "./d1-shim";

const DAY = 86400;

function makeFullRepo(overrides: Partial<RepoState> = {}): RepoState {
	return {
		repo_key: "github.com/boardpandas/tcg",
		name: "tcg",
		path: "/home/brandon/Repos/tcg",
		remote_url: "git@github.com:boardpandas/tcg.git",
		current_branch: "main",
		detached: false,
		default_branch: "main",
		upstream: "origin/main",
		ahead: 0,
		behind: 0,
		default_behind_origin: 0,
		default_ahead_origin: 0,
		last_commit: { sha: "123", committed_at: 1_700_000_000, subject: "msg" },
		last_fetch_at: 1_700_000_000,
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
		error: null,
		...overrides,
	};
}

describe("attention rules, retention, and PR sync", () => {
	it("computes all repo and PR attention kinds and aggregates >5 idle worktrees", () => {
		const now = 1_800_000_000;
		const t = defaultThresholds();
		const manyWorktrees = Array.from({ length: 12 }, (_, idx) => ({
			path: `/tmp/wt-${idx}`,
			branch: `feat/${idx}`,
			head: "abc",
			is_main: idx === 0,
			locked: false,
			prunable: idx === 1,
			staged: 0,
			unstaged: 0,
			untracked: 0,
			conflicted: 0,
			status_skipped: false,
			last_commit_at: now - 40 * DAY,
			merged_into_default: idx % 2 === 0,
		}));

		const repo = makeFullRepo({
			ahead: 3,
			default_behind_origin: 35,
			last_commit: { sha: "123", committed_at: now - 10 * DAY, subject: "old" },
			working_tree: {
				staged: 1,
				unstaged: 0,
				untracked: 1,
				conflicted: 0,
				latest_dirty_mtime: now - 9 * DAY,
				plan_files: ["tasks/loose.md"],
			},
			stashes: [
				{
					index: 0,
					ref_name: "stash@{0}",
					created_at: now - 20 * DAY,
					subject: "WIP on main: old",
					branch: "main",
				},
			],
			worktrees: manyWorktrees,
			branches: [
				{
					name: "feature/unpushed",
					upstream: "origin/feature/unpushed",
					ahead_upstream: 2,
					behind_upstream: 0,
					upstream_gone: false,
					ahead_default: 2,
					behind_default: 0,
					last_commit_at: now - 10 * DAY,
					merged: false,
				},
			],
		});

		const items = evaluateRepoAttention("pendragon", repo, now, t);
		const kinds = new Set(items.map((i) => i.kind));
		expect(kinds.has("unpushed_work")).toBe(true);
		expect(kinds.has("dirty_default_branch")).toBe(true);
		expect(kinds.has("old_stash")).toBe(true);
		expect(kinds.has("idle_worktree")).toBe(true);
		expect(kinds.has("far_behind")).toBe(true);
		expect(kinds.has("loose_plan_files")).toBe(true);
		// Summary item instead of 11 individual items
		expect(items.filter((i) => i.kind === "idle_worktree")).toHaveLength(1);

		const prItem = evaluatePullRequestAttention(
			{
				repo_key: "github.com/boardpandas/tcg",
				pr_number: 42,
				title: "Fix deck export",
				author: "wellforce-brandon",
				draft: false,
				review_state: "open",
				checks_state: "failure",
				created_at: now - 5 * DAY,
				updated_at: now - 4 * DAY,
				url: "https://github.com/boardpandas/tcg/pull/42",
				synced_at: now,
			},
			now,
			t,
		);
		expect(prItem?.kind).toBe("pr_waiting");
		expect(prItem?.severity).toBe(3);
	});

	it("flags stale machines during recomputeAllAttention", async () => {
		const db = createTestD1();
		const now = 1_800_000_000;
		await db
			.prepare(
				`INSERT INTO machines (machine_id, display_name, os, git_version, app_version, last_seen_at, last_snapshot_id, scan_interval_secs)
         VALUES ('pendragon', 'Pendragon', 'linux', '2.56.1', '1.6.0', CAST(?1 AS INTEGER), 's1', 1800)`,
			)
			.bind(now - 5000)
			.run();

		await recomputeAllAttention(db, now, 1800);
		const row = await db
			.prepare("SELECT kind, severity FROM attention_items WHERE machine_id = 'pendragon'")
			.first<{ kind: string; severity: number }>();
		expect(row?.kind).toBe("stale_machine");
		expect(row?.severity).toBe(3);
	});

	it("applies 14d full retention, 14-90d daily retention, and >90d deletion", async () => {
		const db = createTestD1();
		const now = 1_800_000_000;
		const dayBucket = Math.floor((now - 30 * DAY) / DAY) * DAY;

		const insertSnap = (id: string, receivedAt: number) => {
			db.sqlite
				.prepare(
					`INSERT INTO snapshots (snapshot_id, machine_id, scanned_at, received_at, duration_ms, repo_count, error_count, completed)
           VALUES (?, 'colt-shine', ?, ?, 10, 1, 0, 1)`,
				)
				.run(id, receivedAt, receivedAt);
			db.sqlite
				.prepare(
					`INSERT INTO repo_snapshots (snapshot_id, machine_id, repo_key, name, path, received_at, scanned_at, dirty_count, ahead_count, behind_count, default_behind_origin, worktree_count, stash_count, plan_file_count, has_error, state_json)
           VALUES (?, 'colt-shine', 'github.com/a/b', 'b', 'C:\\b', ?, ?, 0, 0, 0, 0, 1, 0, 0, 0, '{}')`,
				)
				.run(id, receivedAt, receivedAt);
		};

		// Recent (<14d): keep both
		insertSnap("recent-1", now - 2 * DAY);
		insertSnap("recent-2", now - 2 * DAY - 3600);
		// Mid (14-90d, same UTC day): keep only newest
		insertSnap("mid-old", dayBucket + 100);
		insertSnap("mid-new", dayBucket + 200);
		// Expired (>90d): delete
		insertSnap("expired-1", now - 95 * DAY);

		await applyRetention(db, now);

		const surviving = db.sqlite
			.prepare("SELECT snapshot_id FROM snapshots ORDER BY snapshot_id ASC")
			.all() as Array<{ snapshot_id: string }>;
		expect(surviving.map((r) => r.snapshot_id)).toEqual(["mid-new", "recent-1", "recent-2"]);
	});

	it("skips GitHub PR sync without token and syncs/removes closed PRs with token", async () => {
		const db = createTestD1();
		const env: Env = { DB: db };
		const skipped = await syncGitHubPullRequests(env, 1_800_000_000);
		expect(skipped.skippedReason).toContain("GITHUB_TOKEN");

		db.sqlite
			.prepare(
				`INSERT INTO latest_repo_state
         (machine_id, repo_key, snapshot_id, name, path, received_at, scanned_at, dirty_count, ahead_count, behind_count, default_behind_origin, worktree_count, stash_count, plan_file_count, has_error, state_json)
         VALUES ('colt-shine', 'github.com/wellforce-brandon/repotracker', 's1', 'RepoTracker', 'C:\\RepoTracker', 1800000000, 1800000000, 0, 0, 0, 0, 1, 0, 0, 0, '{}')`,
			)
			.run();
		db.sqlite
			.prepare(
				`INSERT INTO pull_requests (repo_key, pr_number, title, author, draft, review_state, checks_state, created_at, updated_at, url, synced_at)
         VALUES ('github.com/wellforce-brandon/repotracker', 99, 'Closed PR', 'user', 0, 'open', 'success', 100, 100, 'https://github.com/x', 100)`,
			)
			.run();

		const mockFetch = async (input: RequestInfo | URL): Promise<Response> => {
			const url = String(input);
			if (url.includes("/pulls?")) {
				return Response.json([
					{
						number: 12,
						title: "Add Phase 2",
						draft: false,
						html_url: "https://github.com/wellforce-brandon/RepoTracker/pull/12",
						created_at: "2026-12-10T00:00:00Z",
						updated_at: "2026-12-12T00:00:00Z",
						user: { login: "wellforce-brandon" },
						head: { sha: "deadbeef" },
						requested_reviewers: [],
					},
				]);
			}
			if (url.includes("/check-runs")) {
				return Response.json({
					check_runs: [{ status: "completed", conclusion: "failure" }],
				});
			}
			return new Response("Not Found", { status: 404 });
		};

		const synced = await syncGitHubPullRequests(
			{ ...env, GITHUB_TOKEN: "ghp_test" },
			1_800_000_000,
			mockFetch as typeof fetch,
		);
		expect(synced.syncedRepos).toBe(1);
		expect(synced.openPrs).toBe(1);

		const rows = db.sqlite
			.prepare("SELECT pr_number, checks_state FROM pull_requests")
			.all() as Array<{ pr_number: number; checks_state: string }>;
		expect(rows).toEqual([{ pr_number: 12, checks_state: "failure" }]);
	});

	it("preserves first_seen_at, soft-resolves cleared attention items, serves list_changes, and prunes resolved rows after 30d", async () => {
		const db = createTestD1();
		const env: Env = { DB: db };
		const t0 = 1_800_000_000;

		db.sqlite
			.prepare(
				`INSERT INTO machines (machine_id, display_name, os, git_version, app_version, last_seen_at, last_snapshot_id, scan_interval_secs)
         VALUES ('pendragon', 'Pendragon', 'linux', '2.56.1', '1.15.0', ?, 's1', 1800)`,
			)
			.run(t0 - 5000);

		// First recompute: stale_machine appears at t0
		await recomputeAllAttention(db, t0, 1800);
		// Second recompute: still stale at t0 + 60, first_seen_at stays t0
		await recomputeAllAttention(db, t0 + 60, 1800);
		const activeRow = db.sqlite
			.prepare(
				"SELECT first_seen_at, resolved_at, computed_at FROM attention_items WHERE item_key = 'stale_machine:pendragon'",
			)
			.get() as { first_seen_at: number; resolved_at: number | null; computed_at: number };
		expect(activeRow.first_seen_at).toBe(t0);
		expect(activeRow.resolved_at).toBeNull();
		expect(activeRow.computed_at).toBe(t0 + 60);

		// Machine reports back in at t0 + 120 -> item resolves
		db.sqlite
			.prepare("UPDATE machines SET last_seen_at = ? WHERE machine_id = 'pendragon'")
			.run(t0 + 120);
		await recomputeAllAttention(db, t0 + 120, 1800);

		const changes = await queryAttentionChanges(env, { since: t0 + 100 }, t0 + 120);
		expect(changes.appeared_count).toBe(0);
		expect(changes.resolved_count).toBe(1);
		expect(changes.resolved[0]?.item_key).toBe("stale_machine:pendragon");
		expect(changes.resolved[0]?.resolved_at).toBe(t0 + 120);

		const fullChanges = await queryAttentionChanges(env, { since: t0 }, t0 + 120);
		expect(fullChanges.resolved_count).toBe(1);

		// Retention deletes resolved row older than 30 days
		const pruneRes = await applyRetention(db, t0 + 120 + 31 * DAY);
		expect(pruneRes.deletedResolvedAttention).toBe(1);
	});
});
