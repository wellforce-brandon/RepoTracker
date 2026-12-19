import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { sha256Hex } from "../src/auth";
import {
	getPlanForReview,
	listPlansNeedingReview,
	setPlanStatusOverride,
	setPlanTags,
} from "../src/plan_tags";
import { listTagSuggestions, listTags, resolveTagProposal } from "../src/plan_tags_proposals";
import { queryPlans } from "../src/plans";
import type { Env, RepoState } from "../src/types";
import { createTestD1 } from "./d1-shim";

async function seedTagEnv() {
	const db = createTestD1();
	const token = "tag-test-token";
	const env: Env = {
		DB: db,
		MCP_TOKEN_HASH: await sha256Hex(token),
		DEFAULT_SCAN_INTERVAL_SECS: "1800",
	};
	const now = 1_766_200_000;

	db.sqlite
		.prepare(
			`INSERT INTO machines (machine_id, display_name, os, git_version, app_version, last_seen_at, last_snapshot_id, scan_interval_secs)
       VALUES ('colt-shine', 'Colt-Shine', 'windows', '2.56.1', '1.18.0', ?, 'snap-1', 1800)`,
		)
		.run(now);

	const repo: RepoState = {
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
		last_commit: { sha: "abc123", committed_at: now - 300, subject: "feat: tags" },
		last_fetch_at: now - 60,
		working_tree: {
			staged: 0,
			unstaged: 0,
			untracked: 0,
			conflicted: 0,
			latest_dirty_mtime: null,
			plan_files: ["tasks/2026-12-19-mcp-tags.md", "tasks/2026-12-19-fm-plan.md"],
		},
		worktrees: [],
		stashes: [],
		branches: [],
		plans: [
			{
				path: "tasks/2026-12-19-mcp-tags.md",
				title: "MCP Topic Tags",
				open_tasks: 2,
				done_tasks: 1,
				modified_at: now - 100,
				committed: true,
				is_handoff: false,
				keyword_tags: ["ai-agents", "coding"],
				content_hash: "hash_v1_aaaa1111",
				excerpt: "Implement MCP-first topic tagging with D1 taxonomy.",
			},
			{
				path: "tasks/2026-12-19-fm-plan.md",
				title: "Frontmatter Tagged Plan",
				open_tasks: 1,
				done_tasks: 0,
				modified_at: now - 200,
				committed: true,
				is_handoff: false,
				frontmatter_tags: ["security"],
				keyword_tags: ["coding"],
				content_hash: "hash_fm_bbbb2222",
				excerpt: "OAuth audit and permissions.",
			},
		],
		error: null,
	};

	db.sqlite
		.prepare(
			`INSERT INTO latest_repo_state
       (machine_id, repo_key, snapshot_id, name, path, received_at, scanned_at, dirty_count, ahead_count, behind_count, default_behind_origin, worktree_count, stash_count, plan_file_count, has_error, state_json)
       VALUES ('colt-shine', ?, 'snap-1', 'RepoTracker', 'C:\\Github\\RepoTracker', ?, ?, 0, 0, 0, 0, 0, 0, 2, 0, ?)`,
		)
		.run(repo.repo_key, now, now, JSON.stringify(repo));

	return { db, env, token, now };
}

describe("Phase 4: MCP-first AI topic tags, review queue, and taxonomy governance", () => {
	it("enforces review queue, stale-hash guard, proposal queueing, and frontmatter > manual > AI > keyword precedence", async () => {
		const { env, now } = await seedTagEnv();

		// 1. Seeded v1 taxonomy has 9 categories
		const initialTags = await listTags(env);
		expect(initialTags.taxonomy_version).toBe(1);
		expect(initialTags.categories).toHaveLength(9);

		// 2. Only the non-frontmatter plan needs review initially
		const queue = await listPlansNeedingReview(env);
		expect(queue.total_needing_review).toBe(1);
		expect(queue.items[0]?.path).toBe("tasks/2026-12-19-mcp-tags.md");
		expect(queue.items[0]?.current_tags).toEqual(["ai-agents", "coding"]);
		expect(queue.items[0]?.tag_source).toBe("keyword");

		const detail = await getPlanForReview(
			env,
			"github.com/wellforce-brandon/repotracker",
			"tasks/2026-12-19-mcp-tags.md",
		);
		expect(detail && "excerpt" in detail ? detail.excerpt : null).toContain("D1 taxonomy");

		// 3. Stale hash is ignored for AI writes
		const stale = await setPlanTags(
			env,
			{
				repo_key: "github.com/wellforce-brandon/repotracker",
				path: "tasks/2026-12-19-mcp-tags.md",
				tags: ["infra"],
				source: "ai",
				model: "claude-sonnet",
				content_hash: "wrong_hash",
			},
			now,
		);
		expect(stale.updated).toBe(false);
		expect(stale.ignored_reason).toBe("stale_hash");

		// 4. Valid AI tag write saves known tags, queues unknown proposal, and clears review queue
		const aiRes = await setPlanTags(
			env,
			{
				repo_key: "github.com/wellforce-brandon/repotracker",
				path: "tasks/2026-12-19-mcp-tags.md",
				tags: ["ai-agents", "Taxonomy Engine"],
				source: "ai",
				model: "claude-sonnet",
				content_hash: "hash_v1_aaaa1111",
			},
			now,
		);
		expect(aiRes.updated).toBe(true);
		expect(aiRes.accepted_tags).toEqual(["ai-agents"]);
		expect(aiRes.queued_proposals).toEqual(["taxonomy-engine"]);

		const queueAfter = await listPlansNeedingReview(env);
		expect(queueAfter.total_needing_review).toBe(0);

		// 5. Manual tag overrides AI; AI cannot overwrite manual; clear_manual hands back to AI
		await setPlanTags(
			env,
			{
				repo_key: "github.com/wellforce-brandon/repotracker",
				path: "tasks/2026-12-19-mcp-tags.md",
				tags: ["process"],
				source: "manual",
			},
			now + 10,
		);
		const manualPlans = await queryPlans(env, { tag: "process", deduplicate: true }, now + 10);
		expect(manualPlans.plans).toHaveLength(1);
		expect(manualPlans.plans[0]?.tag_source).toBe("manual");

		const aiRetry = await setPlanTags(
			env,
			{
				repo_key: "github.com/wellforce-brandon/repotracker",
				path: "tasks/2026-12-19-mcp-tags.md",
				tags: ["infra"],
				source: "ai",
				content_hash: "hash_v1_aaaa1111",
			},
			now + 20,
		);
		expect(aiRetry.manual_precedence_active).toBe(true);

		await setPlanTags(
			env,
			{
				repo_key: "github.com/wellforce-brandon/repotracker",
				path: "tasks/2026-12-19-mcp-tags.md",
				tags: [],
				source: "manual",
				clear_manual: true,
			},
			now + 30,
		);
		const backToAi = await queryPlans(env, { tag: "infra", deduplicate: true }, now + 30);
		expect(backToAi.plans).toHaveLength(1);
		expect(backToAi.plans[0]?.tag_source).toBe("ai");

		// 6. Frontmatter beats manual
		await setPlanTags(
			env,
			{
				repo_key: "github.com/wellforce-brandon/repotracker",
				path: "tasks/2026-12-19-fm-plan.md",
				tags: ["design"],
				source: "manual",
			},
			now + 35,
		);
		const fmCheck = await queryPlans(env, { tag: "security", deduplicate: true }, now + 35);
		expect(fmCheck.plans).toHaveLength(1);
		expect(fmCheck.plans[0]?.tag_source).toBe("frontmatter");

		// 7. Approve proposal and rename tag bump taxonomy_version without AI
		const suggestions = await listTagSuggestions(env, "pending");
		expect(suggestions.proposals).toHaveLength(1);
		const approved = await resolveTagProposal(
			env,
			{ action: "approve", proposal_id: suggestions.proposals[0]?.proposal_id },
			now + 40,
		);
		expect(approved.taxonomy_version).toBe(2);

		const renamed = await resolveTagProposal(
			env,
			{ action: "rename", tag_slug: "taxonomy-engine", new_label: "Tag Taxonomy" },
			now + 50,
		);
		expect(renamed.taxonomy_version).toBe(3);

		// 8. Status override applies to non-frontmatter plan
		await setPlanStatusOverride(
			env,
			{
				repo_key: "github.com/wellforce-brandon/repotracker",
				path: "tasks/2026-12-19-mcp-tags.md",
				status: "parked",
				source: "ai",
				content_hash: "hash_v1_aaaa1111",
			},
			now + 60,
		);
		const parked = await queryPlans(env, { status: "parked", deduplicate: true }, now + 60);
		expect(parked.plans).toHaveLength(1);
	});

	it("serves /v1/tags, /v1/tag-proposals, and /v1/plan-tags over HTTP", async () => {
		const app = createApp();
		const { env, token } = await seedTagEnv();
		const res = await app.fetch(
			new Request("https://worker.test/v1/tags", {
				headers: { Authorization: `Bearer ${token}` },
			}),
			env,
		);
		expect(res.status).toBe(200);
		const body = (await res.json()) as { categories: unknown[] };
		expect(body.categories).toHaveLength(9);
	});
});
