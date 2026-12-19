import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { defaultThresholds, evaluateRepoAttention } from "../src/attention";
import { queryAttentionChanges } from "../src/attention_changes";
import { evaluatePlanPhases } from "../src/plan_phases";
import { inferPlanStatus } from "../src/plan_status";
import { queryPlans } from "../src/plans";
import { queryOpenPlanItems, queryPlanProgress } from "../src/plans_progress";
import type { Env, RepoState } from "../src/types";
import { createTestD1 } from "./d1-shim";

function makeRepo(overrides: Partial<RepoState> = {}): RepoState {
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
		recent_commits: [],
		error: null,
		...overrides,
	};
}

describe("v1.18 Phase 2: phase-aware plan tracking, evidence, MCP tools, and stalled_phase", () => {
	it("rolls up phase statuses, skips deferred/ignored from percent_done, and attaches PR/commit/file_exists evidence", () => {
		const now = 1_800_000_000;
		const repo = makeRepo({
			recent_commits: [
				{
					sha: "abc1234",
					committed_at: now - 3600,
					subject: "feat(billing): complete phase 2 ledger sync",
				},
			],
		});

		const plan = {
			path: "tasks/2026-12-10-billing-overhaul.md",
			title: "Billing Overhaul",
			open_tasks: 2,
			done_tasks: 2,
			modified_at: now - 86400 * 5,
			committed: true,
			is_handoff: false,
			phases: [
				{
					id: "phase-1-1",
					label: "Phase 1",
					title: "Phase 1: Foundation",
					keyword: "phase",
					number: "1",
					level: 2,
					items: [
						{ text: "Schema", status: "complete", source: "text" },
						{ text: "Old idea", status: "ignored", source: "text" },
					],
				},
				{
					id: "phase-2-2",
					label: "Phase 2",
					title: "Phase 2: Ledger",
					keyword: "phase",
					number: "2",
					level: 2,
					items: [{ text: "Build ledger", status: "incomplete", source: "text" }],
				},
				{
					id: "phase-3-3",
					label: "Phase 3",
					title: "Phase 3: UI",
					keyword: "phase",
					number: "3",
					level: 2,
					items: [
						{
							text: "Add `src/Billing.tsx`",
							status: "incomplete",
							source: "text",
							named_file_exists: true,
						},
					],
				},
				{
					id: "deferred-4",
					label: "Deferred",
					title: "Deferred",
					keyword: "section",
					level: 2,
					is_deferred_section: true,
					items: [{ text: "Future export", status: "deferred", source: "section" }],
				},
			],
		};

		const inf = inferPlanStatus(plan, repo, [], now, 30);
		const prog = evaluatePlanPhases(plan, repo, [], inf);

		// Phase 1 complete via text, Phase 2 complete via slug+phase commit match, Phase 3 not_started with file_exists weak hint (never complete!)
		expect(prog.phase_count).toBe(3);
		expect(prog.completed_phases).toBe(2);
		expect(prog.current_phase?.label).toBe("Phase 3");
		expect(prog.phases[0]?.status).toBe("complete");
		expect(prog.phases[1]?.status).toBe("complete");
		expect(prog.phases[1]?.source).toBe("commit");
		expect(prog.phases[2]?.status).toBe("not_started");
		expect(prog.phases[2]?.items[0]?.likely_done_hint).toBe(true);
		expect(prog.phases[2]?.items[0]?.status).toBe("incomplete");
		expect(prog.phases[3]?.status).toBe("deferred");
		// 2 complete countable items (Phase 1 + Phase 2) out of 3 countable (Phase 3 open); deferred & ignored excluded
		expect(prog.percent_done).toBe(67);
	});

	it("marks phases done (from PR) when a plan with open boxes has a merged linked PR", () => {
		const now = 1_800_000_000;
		const repo = makeRepo();
		const plan = {
			path: "tasks/2026-12-01-pr-feature.md",
			title: "PR Feature (#77)",
			open_tasks: 2,
			done_tasks: 0,
			modified_at: now - 86400 * 3,
			committed: true,
			is_handoff: false,
			phases: [
				{
					id: "phase-1-1",
					label: "Phase 1",
					title: "Phase 1: Core",
					keyword: "phase",
					number: "1",
					level: 2,
					items: [{ text: "Ship API", status: "incomplete", source: "text" }],
				},
			],
		};
		const mergedPrs = [
			{
				repo_key: repo.repo_key,
				pr_number: 77,
				title: "Ship PR Feature",
				head_ref_name: "feat/pr-feature",
				merged_at: now - 1000,
				url: "https://github.com/wellforce-brandon/RepoTracker/pull/77",
				synced_at: now,
			},
		];

		const inf = inferPlanStatus(plan, repo, mergedPrs, now, 30);
		const prog = evaluatePlanPhases(plan, repo, mergedPrs, inf);
		expect(inf.status).toBe("done");
		expect(prog.evidence_badge).toBe("done (from PR)");
		expect(prog.phases[0]?.status).toBe("complete");
		expect(prog.phases[0]?.source).toBe("pr");
		expect(prog.percent_done).toBe(100);
	});

	it("serves get_plan_progress, list_open_items, stuck_in_phase_days, stalled_phase attention, and phase_complete events", async () => {
		const db = createTestD1();
		const app = createApp();
		const token = "tok_phase_events";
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
						repos: [makeRepo({ plans })],
					}),
				}),
				env,
			);
			expect(res.status).toBe(200);
		};

		const initialPlan = {
			path: "tasks/2026-11-01-phased.md",
			title: "Phased Feature",
			open_tasks: 2,
			done_tasks: 0,
			modified_at: now - 86400 * 30,
			committed: true,
			is_handoff: false,
			phases: [
				{
					id: "phase-1-1",
					label: "Phase 1",
					title: "Phase 1: Setup",
					keyword: "phase",
					number: "1",
					level: 2,
					items: [{ text: "Init DB", status: "incomplete", source: "text" }],
				},
				{
					id: "phase-2-2",
					label: "Phase 2",
					title: "Phase 2: UI",
					keyword: "phase",
					number: "2",
					level: 2,
					items: [
						{ text: "Build view", status: "in_progress", source: "text" },
						{ text: "Later polish", status: "deferred", source: "text" },
					],
				},
			],
		};

		await push("snap_ph_0001", [initialPlan]);

		// Complete Phase 1 on second ingest -> emits phase_complete event
		const [phaseOne, phaseTwo] = initialPlan.phases;
		if (!phaseOne || !phaseTwo) throw new Error("missing fixture phases");
		const updatedPlan = {
			...initialPlan,
			open_tasks: 1,
			done_tasks: 1,
			phases: [
				{
					...phaseOne,
					items: [{ text: "Init DB", status: "complete", source: "text" }],
				},
				phaseTwo,
			],
		};
		await push("snap_ph_0002", [updatedPlan]);

		const changes = await queryAttentionChanges(env, { since: now - 60 }, now + 10);
		expect(changes.plan_events.some((e) => e.event_type === "phase_complete")).toBe(true);

		const progress = await queryPlanProgress(
			env,
			{ repo_key: "github.com/wellforce-brandon/repotracker", path: "tasks/2026-11-01-phased.md" },
			now,
		);
		expect(progress.phase_count).toBe(2);
		expect(progress.completed_phases).toBe(1);
		expect(progress.current_phase?.label).toBe("Phase 2");
		expect(progress.percent_done).toBe(50);
		expect(progress.current_phase_open_items.map((i) => i.text)).toEqual(["Build view"]);

		// list_open_items omits deferred unless include_deferred=true
		const openDefault = await queryOpenPlanItems(env, {}, now);
		expect(openDefault.items.map((i) => i.text)).toEqual(["Build view"]);
		const openWithDeferred = await queryOpenPlanItems(env, { include_deferred: true }, now);
		expect(openWithDeferred.items.map((i) => i.text)).toEqual(["Build view", "Later polish"]);

		// stuck_in_phase_days filter on list_plans
		const stuck = await queryPlans(env, { deduplicate: true, stuck_in_phase_days: 20 }, now);
		expect(stuck.plans).toHaveLength(1);

		// stalled_phase attention item
		const att = evaluateRepoAttention(
			"colt-shine",
			makeRepo({ plans: [updatedPlan] }),
			now,
			defaultThresholds(),
		);
		expect(att.some((a) => a.kind === "stalled_phase")).toBe(true);
	});
});
