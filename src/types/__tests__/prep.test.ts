import { describe, expect, it } from "vitest";
import {
	computeLocalConventionHealth,
	isPrepHandoffBundle,
	isPrepScanReport,
	isPrepT3LaunchResult,
	isWorkerPrepStatusResponse,
} from "../prep";

describe("prep types and convention health", () => {
	it("scores a fully prepped repo at 100 and surfaces concrete fixes for an unprepped repo", () => {
		const now = Math.floor(Date.now() / 1000);
		const healthy = computeLocalConventionHealth({
			repoKey: "github.com/wellforce-brandon/repotracker",
			remoteUrl: "https://github.com/wellforce-brandon/repotracker.git",
			prepSummary: {
				config_present: true,
				convention_version: 1,
				local_only: false,
				instruction_file_count: 2,
				marked_block_count: 2,
			},
			plansTruncated: false,
			plans: [
				{
					path: "tasks/2026-12-19-v1.18-plan.md",
					is_handoff: false,
					modified_at: now - 3600,
					committed: true,
					frontmatter_status: "active",
					open_tasks: 2,
					done_tasks: 5,
				},
			],
		});
		expect(healthy.score).toBe(100);
		expect(healthy.fixes).toHaveLength(0);

		const unprepped = computeLocalConventionHealth({
			repoKey: "local:colt-shine:legacy",
			remoteUrl: "https://github.com/org/legacy.git",
			prepSummary: {
				config_present: false,
				convention_version: null,
				instruction_file_count: 1,
				marked_block_count: 0,
			},
			plansTruncated: true,
			plans: [
				{
					path: "tasks/notes.md",
					is_handoff: false,
					modified_at: now - 20 * 86400,
					committed: false,
					frontmatter_status: null,
					open_tasks: 0,
					done_tasks: 0,
				},
			],
		});
		expect(unprepped.score).toBeLessThan(30);
		expect(unprepped.fixes.length).toBeGreaterThanOrEqual(4);
	});

	it("validates Tauri IPC prep response guards", () => {
		expect(
			isPrepScanReport({
				repo_key: "github.com/wellforce-brandon/demo",
				repo_name: "demo",
				repo_path: "C:\\Github\\demo",
				is_shared_org: false,
				dirty: false,
				detached: false,
				mid_merge_or_rebase: false,
				instruction_files: [],
				has_cursor_rules: false,
				plan_folders: [],
				tasks_gitignored: false,
				ci_markdown_workflows: [],
				has_codeowners: false,
				config_present: false,
				target_version: 1,
				local_only: false,
				counts_only: false,
				coverage_report_passed: false,
				backup_dir_present: false,
				warnings: [],
				conflicts: [],
				key_questions: [],
			}),
		).toBe(true);
		expect(isPrepScanReport({ repo_key: 123 })).toBe(false);

		expect(
			isPrepHandoffBundle({
				repo_key: "github.com/wellforce-brandon/demo",
				repo_name: "demo",
				repo_path: "C:\\Github\\demo",
				mode: "initial",
				branch_name: "chore/repotracker-conventions-v1",
				target_version: 1,
				warnings: [],
				prompt: "# Prep demo",
			}),
		).toBe(true);
		expect(isPrepHandoffBundle({ mode: "bogus" })).toBe(false);

		expect(
			isPrepT3LaunchResult({
				launched_via: "t3_cli",
				clipboard_required: false,
				message: "ok",
			}),
		).toBe(true);

		expect(
			isWorkerPrepStatusResponse({
				target_convention_version: 1,
				repos: [
					{
						repo_key: "github.com/wellforce-brandon/demo",
						state: "handoff_sent",
						convention_version: 0,
						target_version: 1,
						updated_at: 1700000000,
					},
				],
			}),
		).toBe(true);
	});
});
