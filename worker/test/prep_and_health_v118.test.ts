import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { queryAttentionChanges } from "../src/attention_changes";
import { queryConventionHealth } from "../src/health_score";
import {
	getPrepQuestions,
	listPrepStatus,
	markRepoPreppedByAgent,
	recordPrepAnswers,
	updatePrepState,
} from "../src/prep_state";
import type { Env, RepoState } from "../src/types";
import { createTestD1 } from "./d1-shim";

function sampleRepo(overrides: Partial<RepoState> = {}): RepoState {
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
		plan_parser_version: 2,
		error: null,
		...overrides,
	};
}

describe("v1.18 Phase 3: Prep states, done detection, answer checks, health score, privacy & identity", () => {
	it("requires scan confirmation for done, flags missing reports as needs_attention, and fails answer checks on changed/missing answers", async () => {
		const db = createTestD1();
		const app = createApp();
		const token = "tok_prep_flow";
		const tokenHash = createHash("sha256").update(token).digest("hex");
		const env: Env = {
			DB: db,
			MACHINE_TOKENS_JSON: JSON.stringify({ "colt-shine": tokenHash }),
			ALLOW_STATIC_TOKENS: "true",
		};
		const now = Math.floor(Date.now() / 1000);

		const ingestRepo = async (snapId: string, repo: RepoState) => {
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
						repos: [repo],
					}),
				}),
				env,
			);
			expect(res.status).toBe(200);
		};

		// 1. Agent claims done without passing coverage report -> scan moves it to needs_attention
		await markRepoPreppedByAgent(
			env,
			{
				repo_key: "github.com/wellforce-brandon/repotracker",
				branch: "chore/repotracker-conventions-v1",
				convention_version: 1,
			},
			now,
		);
		await ingestRepo(
			"snap_prep_01",
			sampleRepo({
				prep_summary: {
					config_present: true,
					convention_version: 1,
					instruction_file_count: 2,
					marked_block_count: 2,
					coverage_report_passed: false,
					backup_dir_present: true,
				},
			}),
		);
		const afterFail = await listPrepStatus(
			env,
			{ repo_key: "github.com/wellforce-brandon/repotracker" },
			now,
		);
		expect(afterFail.repos[0]?.state).toBe("needs_attention");

		// 2. Scan now sees passing coverage + config + backup -> moves to done
		await ingestRepo(
			"snap_prep_02",
			sampleRepo({
				prep_summary: {
					config_present: true,
					convention_version: 1,
					instruction_file_count: 2,
					marked_block_count: 2,
					coverage_report_version: 1,
					coverage_report_passed: true,
					backup_dir_present: true,
				},
			}),
		);
		const afterPass = await listPrepStatus(
			env,
			{ repo_key: "github.com/wellforce-brandon/repotracker" },
			now,
		);
		expect(afterPass.repos[0]?.state).toBe("done");

		// 3. Bumping target convention version turns done repos outdated
		const bumpedEnv: Env = { ...env, CONVENTION_VERSION: "2" };
		const bumped = await listPrepStatus(
			bumpedEnv,
			{ repo_key: "github.com/wellforce-brandon/repotracker" },
			now,
		);
		expect(bumped.repos[0]?.state).toBe("outdated");

		// 4. Key-question answer check fails when test command disappears -> needs_attention
		const qs = await getPrepQuestions(env, "github.com/wellforce-brandon/repotracker");
		expect(qs.questions.length).toBeGreaterThanOrEqual(8);

		const check = await recordPrepAnswers(
			env,
			{
				repo_key: "github.com/wellforce-brandon/repotracker",
				answers: [
					{ id: "install", before_answer: "pnpm install", after_answer: "pnpm install" },
					{ id: "test", before_answer: "pnpm test", after_answer: "not found" },
				],
			},
			now + 10,
		);
		expect(check.passed).toBe(false);
		expect(check.failures[0]?.id).toBe("test");
		const afterCheck = await listPrepStatus(
			env,
			{ repo_key: "github.com/wellforce-brandon/repotracker" },
			now + 10,
		);
		expect(afterCheck.repos[0]?.state).toBe("needs_attention");
	});

	it("computes convention health score, enforces counts_only privacy, keys plans by id, and suppresses parser-upgrade noise", async () => {
		const db = createTestD1();
		const app = createApp();
		const token = "tok_privacy_id";
		const tokenHash = createHash("sha256").update(token).digest("hex");
		const env: Env = {
			DB: db,
			MACHINE_TOKENS_JSON: JSON.stringify({ "colt-shine": tokenHash }),
			ALLOW_STATIC_TOKENS: "true",
		};
		const now = Math.floor(Date.now() / 1000);

		const push = async (snapId: string, repo: RepoState) => {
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
						repos: [repo],
					}),
				}),
				env,
			);
			expect(res.status).toBe(200);
		};

		// 1. Initial ingest with plan_id and parser v1
		await push(
			"snap_id_0001",
			sampleRepo({
				plan_parser_version: 1,
				prep_summary: {
					config_present: true,
					convention_version: 1,
					instruction_file_count: 1,
					marked_block_count: 1,
					coverage_report_passed: true,
					backup_dir_present: true,
				},
				plans: [
					{
						path: "tasks/2026-12-19-old-name.md",
						title: "Stable Plan",
						plan_id: "plan-uuid-1",
						frontmatter_status: "active",
						open_tasks: 1,
						done_tasks: 1,
						modified_at: now - 100,
						committed: true,
						is_handoff: false,
					},
				],
			}),
		);

		// 2. Rename plan keeping same plan_id -> NO spurious plan_appeared event
		await push(
			"snap_id_0002",
			sampleRepo({
				plan_parser_version: 1,
				prep_summary: {
					config_present: true,
					convention_version: 1,
					instruction_file_count: 1,
					marked_block_count: 1,
					coverage_report_passed: true,
					backup_dir_present: true,
				},
				plans: [
					{
						path: "tasks/2026-12-19-renamed-name.md",
						title: "Stable Plan",
						plan_id: "plan-uuid-1",
						frontmatter_status: "active",
						open_tasks: 1,
						done_tasks: 1,
						modified_at: now - 50,
						committed: true,
						is_handoff: false,
					},
				],
			}),
		);
		const afterRename = await queryAttentionChanges(env, { since: now - 60 }, now + 5);
		expect(afterRename.plan_events).toHaveLength(0);

		// 3. Upgrade parser_version (1 -> 2) with a status change -> NO spurious change event
		await push(
			"snap_id_0003",
			sampleRepo({
				plan_parser_version: 2,
				prep_summary: {
					config_present: true,
					convention_version: 1,
					instruction_file_count: 1,
					marked_block_count: 1,
					coverage_report_passed: true,
					backup_dir_present: true,
				},
				plans: [
					{
						path: "tasks/2026-12-19-renamed-name.md",
						title: "Stable Plan",
						plan_id: "plan-uuid-1",
						frontmatter_status: "done",
						open_tasks: 0,
						done_tasks: 2,
						modified_at: now,
						committed: true,
						is_handoff: false,
					},
				],
			}),
		);
		const afterUpgrade = await queryAttentionChanges(env, { since: now - 60 }, now + 10);
		expect(afterUpgrade.plan_events).toHaveLength(0);

		// 4. Health score is 100/100 for fully prepped repo
		const health = await queryConventionHealth(
			env,
			"github.com/wellforce-brandon/repotracker",
			now,
		);
		expect(health.repos[0]?.score).toBe(100);
		expect(health.repos[0]?.fixes).toEqual([]);

		// 5. counts_only repo strips plan title and item text on ingest
		await push(
			"snap_id_0004",
			sampleRepo({
				repo_key: "github.com/org/private-repo",
				name: "private-repo",
				prep_summary: {
					config_present: false,
					counts_only: true,
					local_only: true,
				},
				plans: [
					{
						path: "tasks/secret.md",
						title: "SECRET_TITLE",
						open_tasks: 2,
						done_tasks: 1,
						modified_at: now,
						committed: false,
						is_handoff: false,
						open_task_items: ["SECRET_ITEM_TEXT"],
					},
				],
			}),
		);
		const stored = db.sqlite
			.prepare(
				"SELECT state_json FROM latest_repo_state WHERE repo_key = 'github.com/org/private-repo'",
			)
			.get() as { state_json: string };
		expect(stored.state_json).not.toContain("SECRET_TITLE");
		expect(stored.state_json).not.toContain("SECRET_ITEM_TEXT");

		// Also verify local_only prep state transition works
		await updatePrepState(
			env,
			{ repo_key: "github.com/org/private-repo", state: "local_only" },
			now,
		);
		const privPrep = await listPrepStatus(env, { repo_key: "github.com/org/private-repo" }, now);
		expect(privPrep.repos[0]?.state).toBe("local_only");
	});
});
