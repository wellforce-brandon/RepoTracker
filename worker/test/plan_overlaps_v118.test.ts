import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { sha256Hex } from "../src/auth";
import {
	findSimilarPlans,
	getOverlapCluster,
	listOverlapCandidates,
	listOverlaps,
	recordOverlap,
	resolveOverlap,
} from "../src/plan_overlaps";
import type { Env, RepoState } from "../src/types";
import { createTestD1 } from "./d1-shim";

async function seedOverlapEnv() {
	const db = createTestD1();
	const token = "overlap-test-token";
	const env: Env = {
		DB: db,
		MCP_TOKEN_HASH: await sha256Hex(token),
		DEFAULT_SCAN_INTERVAL_SECS: "1800",
	};
	const now = 1_766_210_000;

	db.sqlite
		.prepare(
			`INSERT INTO machines (machine_id, display_name, os, git_version, app_version, last_seen_at, last_snapshot_id, scan_interval_secs)
       VALUES ('colt-shine', 'Colt-Shine', 'windows', '2.56.1', '1.18.0', ?, 'snap-1', 1800)`,
		)
		.run(now);

	const repoA: RepoState = {
		repo_key: "github.com/wellforce-brandon/repotracker",
		name: "RepoTracker",
		path: "C:\\Github\\RepoTracker",
		remote_url: "https://github.com/wellforce-brandon/repotracker.git",
		current_branch: "main",
		detached: false,
		default_branch: "main",
		upstream: "origin/main",
		ahead: 0,
		behind: 0,
		default_behind_origin: 0,
		default_ahead_origin: 0,
		last_commit: null,
		last_fetch_at: now - 60,
		working_tree: {
			staged: 0,
			unstaged: 0,
			untracked: 0,
			conflicted: 0,
			latest_dirty_mtime: null,
			plan_files: ["tasks/2026-11-01-mcp-oauth-sync.md", "tasks/2026-12-19-mcp-oauth-sync-v2.md"],
		},
		worktrees: [],
		stashes: [],
		branches: [],
		plans: [
			{
				path: "tasks/2026-11-01-mcp-oauth-sync.md",
				title: "MCP OAuth Token Sync Migration",
				open_tasks: 2,
				done_tasks: 1,
				modified_at: now - 30 * 86400,
				committed: true,
				is_handoff: false,
				keyword_tags: ["ai-agents", "security"],
				content_hash: "hash_a_11111111",
				excerpt: "Migrate MCP OAuth token sync to Cloudflare D1 with scope enforcement.",
				open_task_items: ["Add token rotation endpoint", "Update docs"],
				phases: [
					{
						id: "p1",
						label: "Phase 1",
						title: "Cloudflare D1 OAuth Token Storage",
						keyword: "phase",
						level: 2,
					},
				],
			},
			{
				path: "tasks/2026-12-19-mcp-oauth-sync-v2.md",
				title: "MCP OAuth Token Sync Migration v2",
				open_tasks: 1,
				done_tasks: 3,
				modified_at: now - 100,
				committed: true,
				is_handoff: false,
				keyword_tags: ["ai-agents", "security"],
				content_hash: "hash_b_22222222",
				excerpt: "Migrate MCP OAuth token sync to Cloudflare D1 with read and write scopes.",
				open_task_items: ["Update docs"],
				phases: [
					{
						id: "p1",
						label: "Phase 1",
						title: "Cloudflare D1 OAuth Token Storage",
						keyword: "phase",
						level: 2,
					},
				],
			},
		],
		error: null,
	};

	const repoOtherOwner: RepoState = {
		...repoA,
		repo_key: "github.com/external-org/other",
		name: "other",
		plans: [
			{
				path: "tasks/2026-12-19-mcp-oauth-sync.md",
				title: "MCP OAuth Token Sync Migration",
				open_tasks: 1,
				done_tasks: 0,
				modified_at: now - 50,
				committed: true,
				is_handoff: false,
				keyword_tags: ["ai-agents", "security"],
				content_hash: "hash_ext_33333333",
				excerpt: "Migrate MCP OAuth token sync to Cloudflare D1.",
			},
		],
	};

	const stmt = db.sqlite.prepare(
		`INSERT INTO latest_repo_state
     (machine_id, repo_key, snapshot_id, name, path, received_at, scanned_at, dirty_count, ahead_count, behind_count, default_behind_origin, worktree_count, stash_count, plan_file_count, has_error, state_json)
     VALUES ('colt-shine', ?, 'snap-1', ?, ?, ?, ?, 0, 0, 0, 0, 0, 0, ?, 0, ?)`,
	);
	stmt.run(repoA.repo_key, repoA.name, repoA.path, now, now, 2, JSON.stringify(repoA));
	stmt.run(
		repoOtherOwner.repo_key,
		repoOtherOwner.name,
		repoOtherOwner.path,
		now,
		now,
		1,
		JSON.stringify(repoOtherOwner),
	);

	return { db, env, token, now };
}

describe("Phase 5: MCP-first overlap detection, clusters, dismissals, and resurface rule", () => {
	it("finds same-repo candidates above 0.82, excludes different-owner cross-repo, clusters confirmed pairs, and honors dismissals", async () => {
		const { env, token, now } = await seedOverlapEnv();

		// 1. Candidate finder finds the same-repo pair (with phase match) and ignores external-org
		const cands = await listOverlapCandidates(env, { min_similarity: 0.82 }, now);
		expect(cands.total_candidates).toBe(1);
		const pair = cands.candidates[0];
		expect(pair?.scope).toBe("same_repo");
		expect(pair?.similarity).toBeGreaterThanOrEqual(0.82);
		expect(pair?.matched_phases.length).toBeGreaterThanOrEqual(1);

		// 2. findSimilarPlans finds the twin plan
		const sim = await findSimilarPlans(
			env,
			"github.com/wellforce-brandon/repotracker",
			"tasks/2026-11-01-mcp-oauth-sync.md",
		);
		expect(sim.found).toBe(true);
		expect(sim.matches).toHaveLength(1);

		// 3. Record confirmed overlap -> appears in clusters with Likely superseded badge
		if (!pair) throw new Error("expected candidate pair");
		await recordOverlap(
			env,
			{
				plan_a_key: pair.plan_a.plan_key,
				plan_b_key: pair.plan_b.plan_key,
				relationship: "supersedes",
				similarity: pair.similarity,
				reason: "v2 supersedes v1",
				matched_phases: pair.matched_phases,
				model: "claude-sonnet",
				hash_a: pair.plan_a.content_hash ?? undefined,
				hash_b: pair.plan_b.content_hash ?? undefined,
			},
			now,
		);

		const clusters = await listOverlaps(env, {}, now);
		expect(clusters.cluster_count).toBe(1);
		expect(clusters.clusters[0]?.badge).toBe("Likely superseded");
		expect(clusters.clusters[0]?.members).toHaveLength(2);

		const clusterDetail = await getOverlapCluster(env, clusters.clusters[0]?.cluster_id ?? "");
		expect(clusterDetail?.members).toHaveLength(2);

		// HTTP GET /v1/overlaps matches
		const app = createApp();
		const httpRes = await app.fetch(
			new Request("https://worker.test/v1/overlaps", {
				headers: { Authorization: `Bearer ${token}` },
			}),
			env,
		);
		expect(httpRes.status).toBe(200);
		const httpJson = (await httpRes.json()) as { cluster_count: number };
		expect(httpJson.cluster_count).toBe(1);

		// 4. Dismiss as not_duplicate hides cluster and candidate pair
		await resolveOverlap(
			env,
			{
				plan_a_key: pair.plan_a.plan_key,
				plan_b_key: pair.plan_b.plan_key,
				action: "not_duplicate",
				reason: "distinct milestones",
			},
			now + 10,
		);
		const afterDismiss = await listOverlaps(env, {}, now + 20);
		expect(afterDismiss.cluster_count).toBe(0);
	});
});
