import { describe, expect, it } from "vitest";
import {
	formatAgeDuration,
	formatCacheAge,
	isWorkerAttentionResponse,
	isWorkerConfig,
	isWorkerHistoryResponse,
	isWorkerMachinesResponse,
	isWorkerReposResponse,
	workerRepoEntryToRepoRow,
} from "./worker";

describe("worker IPC runtime type guards and helpers", () => {
	it("should validate WorkerConfig payloads", () => {
		expect(
			isWorkerConfig({
				machine_id: "colt-shine",
				display_name: "Colt-Shine",
				server_url: "https://repotracker.example.workers.dev",
				has_token: true,
				token_source: "keychain",
				redact_subjects: false,
				redacted_repos: ["github.com/client/secret"],
			}),
		).toBe(true);

		expect(
			isWorkerConfig({
				machine_id: "colt-shine",
				display_name: "Colt-Shine",
				server_url: null,
				has_token: false,
				token_source: "none",
				redact_subjects: false,
			}),
		).toBe(false);
		expect(isWorkerConfig({ machine_id: "colt-shine" })).toBe(false);
		expect(isWorkerConfig(null)).toBe(false);
	});

	it("should validate WorkerMachinesResponse, WorkerReposResponse, and WorkerAttentionResponse", () => {
		const machines = {
			machines: [
				{
					machine_id: "pendragon",
					display_name: "Pendragon",
					os: "linux",
					git_version: "2.56.1",
					app_version: "1.6.0",
					last_seen_at: 1_800_000_000,
					last_snapshot_id: "snap-1",
					scan_interval_secs: 1800,
					age_secs: 5000,
					stale: true,
					repo_count: 28,
					error_count: 0,
					dirty_count: 10,
				},
			],
			server_time: 1_800_005_000,
		};
		expect(isWorkerMachinesResponse(machines)).toBe(true);
		expect(isWorkerMachinesResponse({ machines: [{}] })).toBe(false);

		const repos = {
			repos: [
				{
					machine_id: "pendragon",
					repo_key: "github.com/boardpandas/tcg",
					snapshot_id: "snap-1",
					received_at: 1_800_000_000,
					scanned_at: 1_800_000_000,
					dirty_count: 5,
					ahead_count: 1,
					behind_count: 0,
					default_behind_origin: 81,
					worktree_count: 211,
					stash_count: 24,
					plan_file_count: 21,
					has_error: false,
					state: null,
				},
			],
			next_cursor: null,
		};
		expect(isWorkerReposResponse(repos)).toBe(true);
		const firstRepo = repos.repos[0];
		expect(firstRepo).toBeDefined();
		if (!firstRepo) {
			throw new Error("expected first repo");
		}
		const row = workerRepoEntryToRepoRow(firstRepo, 0);
		expect(row.name).toBe("tcg");
		expect(row.syncStatus).toBe("ahead");
		expect(row.hasUncommitted).toBe(true);

		const attention = {
			items: [
				{
					item_key: "stale:pendragon",
					kind: "stale_machine",
					machine_id: "pendragon",
					repo_key: "machine:pendragon",
					ref_name: null,
					severity: 3,
					age_secs: 5000,
					reason: "Machine pendragon has not reported",
					computed_at: 1_800_005_000,
				},
			],
			next_cursor: null,
		};
		expect(isWorkerAttentionResponse(attention)).toBe(true);
		expect(isWorkerAttentionResponse({ items: "bad" })).toBe(false);
	});

	it("should validate WorkerHistoryResponse and format cache ages concisely", () => {
		const history = {
			repo_key: "github.com/boardpandas/tcg",
			points: [
				{
					snapshot_id: "snap-1",
					machine_id: "pendragon",
					received_at: 1_800_000_000,
					scanned_at: 1_800_000_000,
					dirty_count: 14,
					ahead_count: 1,
					behind_count: 0,
					default_behind_origin: 77,
					worktree_count: 211,
					stash_count: 24,
					plan_file_count: 21,
					has_error: false,
				},
			],
			next_cursor: null,
		};
		expect(isWorkerHistoryResponse(history)).toBe(true);
		expect(isWorkerHistoryResponse({ repo_key: "x", points: [{}] })).toBe(false);

		expect(formatCacheAge(1000, 1020)).toBe("just now");
		expect(formatAgeDuration(90000)).toBe("1d");
		expect(formatCacheAge(1000, 1300)).toBe("5m ago");
		expect(formatCacheAge(1000, 8200)).toBe("2h ago");
		expect(formatCacheAge(1000, 173800)).toBe("2d ago");
	});
});
