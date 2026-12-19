import { createHash, generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { defaultThresholds, evaluateRepoAttention } from "../src/attention";
import { queryAttentionChanges } from "../src/attention_changes";
import { syncGitHubPullRequests } from "../src/github_sync";
import { queryPullRequests } from "../src/mcp_queries_detail";
import { inferPlanStatus } from "../src/plan_status";
import { queryPlanDetail, queryPlans } from "../src/plans";
import { recordRepoAlias } from "../src/repo_identity";
import type { Env, RepoState } from "../src/types";
import { createTestD1 } from "./d1-shim";

function baseRepo(overrides: Partial<RepoState> = {}): RepoState {
	return {
		repo_key: "github.com/wellforce-brandon/repotracker",
		name: "RepoTracker",
		path: "C:\\Github\\RepoTracker",
		remote_url: "https://github.com/wellforce-brandon/RepoTracker.git",
		current_branch: "main",
		detached: false,
		default_branch: "main",
		upstream: "origin/main",
		ahead: 0,
		behind: 0,
		default_behind_origin: 0,
		default_ahead_origin: 0,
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
		plans: [],
		changelog_versions: [],
		changelog_titles: [],
		error: null,
		...overrides,
	};
}

describe("v1.18 Phase 1 plan tracking, families, repo identity, and PR sync", () => {
	it("infers plan status from frontmatter, status line, merged PR, merged branch, changelog, checkboxes, and age", () => {
		const now = 1_800_000_000;
		const repo = baseRepo({
			changelog_versions: ["1.17.2.0", "1.16.0.0", "1.4.0.0"],
			changelog_titles: ["Plans View & list_plans MCP Tool", "Tauri 2.x desktop app scaffold"],
			branches: [
				{
					name: "feat/old-merged-branch",
					upstream: null,
					ahead_upstream: 0,
					behind_upstream: 0,
					upstream_gone: false,
					ahead_default: 0,
					behind_default: 2,
					last_commit_at: now - 1000,
					merged: true,
				},
			],
		});

		// 1. Explicit frontmatter wins even with open checkboxes
		const fm = inferPlanStatus(
			{
				path: "tasks/2026-12-19-a.md",
				title: "A",
				open_tasks: 5,
				done_tasks: 0,
				modified_at: now - 100,
				committed: true,
				is_handoff: false,
				frontmatter_status: "parked",
			},
			repo,
			[],
			now,
		);
		expect(fm.status).toBe("parked");
		expect(fm.status_source).toBe("frontmatter");
		expect(fm.status_confidence).toBe(1.0);

		// 2. RepoTracker v1.16 plan inferred done via changelog despite no checkboxes
		const v16 = inferPlanStatus(
			{
				path: "tasks/cleanup-plans-snooze.md",
				title: "RepoTracker v1.16.0 Plan: Cleanup Workbench",
				open_tasks: 0,
				done_tasks: 0,
				modified_at: now - 5000,
				committed: true,
				is_handoff: false,
			},
			repo,
			[],
			now,
		);
		expect(v16.status).toBe("done");
		expect(v16.status_source).toBe("changelog");

		// 3. Phase 1 Foundation reads done via changelog even with 4 stale open boxes
		const phase1 = inferPlanStatus(
			{
				path: "tasks/foundation-phase.md",
				title: "RepoTracker -- Phase 1: Foundation",
				open_tasks: 4,
				done_tasks: 20,
				modified_at: now - 86400 * 120,
				committed: true,
				is_handoff: false,
			},
			repo,
			[],
			now,
		);
		expect(phase1.status).toBe("done");
		expect(phase1.status_source).toBe("changelog");

		// 4. Merged branch evidence
		const mergedBranch = inferPlanStatus(
			{
				path: "tasks/2026-12-01-branch-plan.md",
				title: "Branch Plan",
				open_tasks: 2,
				done_tasks: 1,
				modified_at: now - 86400,
				committed: true,
				is_handoff: false,
				frontmatter_branch: "feat/old-merged-branch",
			},
			repo,
			[],
			now,
		);
		expect(mergedBranch.status).toBe("done");
		expect(mergedBranch.status_source).toBe("merged_branch");

		// 5. Merged PR evidence
		const mergedPr = inferPlanStatus(
			{
				path: "tasks/2026-12-01-pr-plan.md",
				title: "Fix checks (#42)",
				open_tasks: 1,
				done_tasks: 0,
				modified_at: now - 86400,
				committed: true,
				is_handoff: false,
			},
			repo,
			[
				{
					repo_key: repo.repo_key,
					pr_number: 42,
					title: "Fix checks",
					head_ref_name: "fix/checks",
					merged_at: now - 1000,
					url: "https://github.com/wellforce-brandon/RepoTracker/pull/42",
					synced_at: now,
				},
			],
			now,
		);
		expect(mergedPr.status).toBe("done");
		expect(mergedPr.status_source).toBe("merged_pr");
		expect(mergedPr.linked_pr).toBe(42);

		// 6. Stale open plan > 30 days
		const stale = inferPlanStatus(
			{
				path: "tasks/2026-10-01-stale-idea.md",
				title: "Stale Idea",
				open_tasks: 3,
				done_tasks: 0,
				modified_at: now - 86400 * 45,
				committed: true,
				is_handoff: false,
			},
			repo,
			[],
			now,
			30,
		);
		expect(stale.status).toBe("stale");
		expect(stale.status_source).toBe("age");
	});

	it("dedups aliased repos across machines, groups -plan/-spec/-handoff families, serves get_plan, and raises stale_plan attention", async () => {
		const db = createTestD1();
		const env: Env = { DB: db };
		const now = 1_800_000_000;

		await recordRepoAlias(
			db,
			"github.com/boardpandas/supportforge-platform",
			"github.com/support-forge/supportforge-platform",
			"manual",
			now,
		);

		const coltState = baseRepo({
			repo_key: "github.com/support-forge/supportforge-platform",
			name: "supportforge-platform",
			plans: [
				{
					path: "tasks/2026-12-10-billing-plan.md",
					title: "Billing Overhaul Plan",
					open_tasks: 2,
					done_tasks: 1,
					modified_at: now - 86400 * 40,
					committed: true,
					is_handoff: false,
					open_task_items: ["Wire Stripe webhook", "Add invoice retry"],
				},
				{
					path: "tasks/2026-12-10-billing-spec.md",
					title: "Billing Overhaul Spec",
					open_tasks: 0,
					done_tasks: 0,
					modified_at: now - 86400 * 41,
					committed: true,
					is_handoff: false,
				},
			],
		});

		const pendState = baseRepo({
			repo_key: "github.com/boardpandas/supportforge-platform",
			name: "supportforge-platform",
			plans: [
				{
					path: "tasks/2026-12-10-billing-plan.md",
					title: "Billing Overhaul Plan",
					open_tasks: 2,
					done_tasks: 1,
					modified_at: now - 86400 * 40,
					committed: true,
					is_handoff: false,
					open_task_items: ["Wire Stripe webhook", "Add invoice retry"],
				},
			],
		});

		const ins = db.sqlite.prepare(
			`INSERT INTO latest_repo_state
       (machine_id, repo_key, snapshot_id, name, path, received_at, scanned_at, dirty_count, ahead_count, behind_count, default_behind_origin, worktree_count, stash_count, plan_file_count, has_error, state_json)
       VALUES (?, ?, ?, 'supportforge-platform', '/tmp/sf', ?, ?, 0, 0, 0, 0, 1, 0, 0, 0, ?)`,
		);
		ins.run("colt-shine", coltState.repo_key, "s1", now, now, JSON.stringify(coltState));
		ins.run("pendragon", pendState.repo_key, "s2", now, now, JSON.stringify(pendState));

		const list = await queryPlans(
			env,
			{ deduplicate: true, include_reference: true, stale_days: 30 },
			now,
		);
		expect(list.plans).toHaveLength(1);
		const family = list.plans[0] as {
			repo_key: string;
			path: string;
			status: string;
			machines: string[];
			family_members: Array<{ path: string; role: string }>;
		};
		expect(family.repo_key).toBe("github.com/support-forge/supportforge-platform");
		expect(family.path).toBe("tasks/2026-12-10-billing-plan.md");
		expect(family.status).toBe("stale");
		expect(family.machines).toEqual(["colt-shine", "pendragon"]);
		expect(family.family_members.map((m) => m.role)).toEqual(["plan", "spec"]);

		// get_plan returns unchecked items and works with aliased repo_key too
		const detail = await queryPlanDetail(
			env,
			{
				repo_key: "github.com/boardpandas/supportforge-platform",
				path: "tasks/2026-12-10-billing-plan.md",
			},
			now,
		);
		expect(detail.unchecked_items).toEqual(["Wire Stripe webhook", "Add invoice retry"]);
		expect(detail.status).toBe("stale");

		// stale_plan attention item generated
		const att = evaluateRepoAttention("colt-shine", coltState, now, defaultThresholds());
		expect(att.some((i) => i.kind === "stale_plan")).toBe(true);
	});

	it("records plan_appeared and plan_done events in list_changes on ingest", async () => {
		const db = createTestD1();
		const app = createApp();
		const token = "tok_plan_events";
		const tokenHash = createHash("sha256").update(token).digest("hex");
		const env: Env = {
			DB: db,
			MACHINE_TOKENS_JSON: JSON.stringify({ "colt-shine": tokenHash }),
			ALLOW_STATIC_TOKENS: "true",
		};
		const now = Math.floor(Date.now() / 1000);

		const push = async (snapId: string, plans: RepoState["plans"]) => {
			const res = await app.fetch(
				new Request(`http://localhost/v1/snapshots/${snapId}/repos`, {
					method: "POST",
					headers: {
						Authorization: `Bearer ${token}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						schema_version: 1,
						machine: {
							machine_id: "colt-shine",
							display_name: "Colt-Shine",
							os: "windows",
							git_version: "2.50.0",
							app_version: "1.18.0",
						},
						scanned_at: now,
						repos: [baseRepo({ plans })],
					}),
				}),
				env,
			);
			expect(res.status).toBe(200);
		};

		await push("snap_ev_0001", [
			{
				path: "tasks/2026-12-19-a.md",
				title: "Plan A",
				open_tasks: 2,
				done_tasks: 0,
				modified_at: now,
				committed: true,
				is_handoff: false,
			},
		]);

		await push("snap_ev_0002", [
			{
				path: "tasks/2026-12-19-a.md",
				title: "Plan A",
				open_tasks: 0,
				done_tasks: 2,
				modified_at: now + 5,
				committed: true,
				is_handoff: false,
			},
			{
				path: "tasks/2026-12-19-b.md",
				title: "Plan B",
				open_tasks: 1,
				done_tasks: 0,
				modified_at: now + 5,
				committed: false,
				is_handoff: false,
			},
		]);

		const changes = await queryAttentionChanges(env, { since: now - 60 }, now + 10);
		expect(changes.plan_events.map((e) => e.event_type).sort()).toEqual([
			"plan_appeared",
			"plan_done",
		]);
	});

	it("distinguishes PR checks none vs unknown on missing checks permission, records redirects, and groups bot PRs", async () => {
		const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
		const pkcs1Pem = privateKey.export({ type: "pkcs1", format: "pem" }).toString();
		const db = createTestD1();
		const now = 1_800_000_000;

		db.sqlite
			.prepare(
				`INSERT INTO latest_repo_state
         (machine_id, repo_key, snapshot_id, name, path, received_at, scanned_at, dirty_count, ahead_count, behind_count, default_behind_origin, worktree_count, stash_count, plan_file_count, has_error, state_json)
         VALUES ('colt-shine', 'github.com/boardpandas/supportforge-platform', 's1', 'supportforge-platform', '/tmp/sf', ?, ?, 0, 0, 0, 0, 1, 0, 0, 0, '{}')`,
			)
			.run(now, now);

		const mockFetch = async (input: RequestInfo | URL): Promise<Response> => {
			const url = String(input);
			if (url.includes("/app/installations?")) {
				return Response.json([
					{
						id: 101,
						account: { login: "boardpandas" },
						permissions: { pull_requests: "read", checks: "read", statuses: "read" },
					},
				]);
			}
			if (url.endsWith("/access_tokens")) {
				return Response.json({ token: "ghs_tok", expires_at: "2026-12-20T00:00:00Z" });
			}
			if (url === "https://api.github.com/graphql") {
				return Response.json({
					data: {
						r0: {
							nameWithOwner: "support-forge/supportforge-platform",
							pullRequests: {
								nodes: [
									{
										number: 1,
										title: "Human feature PR",
										isDraft: false,
										url: "https://github.com/support-forge/supportforge-platform/pull/1",
										createdAt: "2026-12-18T00:00:00Z",
										updatedAt: "2026-12-18T00:00:00Z",
										author: { login: "wellforce-brandon" },
										reviewDecision: "OPEN",
										reviewRequests: { totalCount: 0 },
										commits: { nodes: [{ commit: { statusCheckRollup: null } }] },
									},
									{
										number: 2,
										title: "Bump vite",
										isDraft: false,
										url: "https://github.com/support-forge/supportforge-platform/pull/2",
										createdAt: "2026-12-18T00:00:00Z",
										updatedAt: "2026-12-18T00:00:00Z",
										author: { login: "dependabot" },
										reviewDecision: "OPEN",
										reviewRequests: { totalCount: 0 },
										commits: {
											nodes: [
												{
													commit: {
														statusCheckRollup: {
															state: null,
															contexts: {
																totalCount: 1,
																nodes: [
																	{
																		__typename: "CheckRun",
																		status: "COMPLETED",
																		conclusion: "SUCCESS",
																	},
																],
															},
														},
													},
												},
											],
										},
									},
								],
							},
							mergedPrs: {
								nodes: [
									{
										number: 99,
										title: "Merged Feature",
										headRefName: "feat/merged",
										mergedAt: "2026-12-17T00:00:00Z",
										url: "https://github.com/support-forge/supportforge-platform/pull/99",
									},
								],
							},
						},
					},
				});
			}
			return new Response("Not Found", { status: 404 });
		};

		const env: Env = {
			DB: db,
			GITHUB_APP_ID: "999",
			GITHUB_APP_PRIVATE_KEY: pkcs1Pem,
		};

		const syncRes = await syncGitHubPullRequests(env, now, mockFetch as typeof fetch);
		expect(syncRes.checksPermissionMissingOwners).toEqual([]);

		// Redirect alias auto-recorded
		const aliasRow = db.sqlite
			.prepare("SELECT canonical_key FROM repo_aliases WHERE alias_key = ?")
			.get("github.com/boardpandas/supportforge-platform") as { canonical_key: string };
		expect(aliasRow.canonical_key).toBe("github.com/support-forge/supportforge-platform");

		// PR checks_state = "none" when rollup is null and checks perm exists, "success" from contexts fallback
		const grouped = await queryPullRequests(env, { group_bots: true });
		expect(grouped.human_count).toBe(1);
		expect(grouped.bot_count).toBe(1);
		expect(grouped.bot_summary.by_author).toEqual({ dependabot: 1 });
		expect(grouped.pull_requests).toHaveLength(1);
		expect(grouped.pull_requests[0]?.checks_state).toBe("none");

		const allPrs = await queryPullRequests(env, { include_bots: true });
		const botPr = allPrs.pull_requests.find((p) => p.pr_number === 2);
		expect(botPr?.is_bot).toBe(true);
		expect(botPr?.checks_state).toBe("success");
	});
});
