import { describe, expect, it } from "vitest";
import {
	type BatchSafePullSummary,
	getVerdictMeta,
	isBatchSafePullSummary,
	isPullSafetyReport,
	isSafePullOutcome,
	PULL_SAFETY_VERDICTS,
	type PullSafetyReport,
	type SafePullOutcome,
} from "./pull-safety";

function makeSampleReport(overrides: Partial<PullSafetyReport> = {}): PullSafetyReport {
	return {
		target_ref: "origin/main",
		verdict: "safe_fast_forward",
		safe_to_ff: true,
		reason:
			"main is 2 commit(s) behind origin/main with a clean working tree; safe to fast-forward.",
		behind_count: 2,
		ahead_count: 0,
		local_staged_files: [],
		local_modified_files: [],
		local_untracked_files: ["notes.md"],
		local_files_truncated: false,
		incoming_files: ["src/index.ts"],
		incoming_files_truncated: false,
		incoming_commits: [
			{
				sha: "abcdef1234567890",
				committed_at: 1797540000,
				subject: "Update index",
			},
			{
				sha: "0987654321fedcba",
				committed_at: 1797530000,
				subject: null,
			},
		],
		overlapping_local_files: [],
		merge_tree_conflicts: [],
		stash_count: 0,
		...overrides,
	};
}

describe("pull-safety runtime guards and verdict metadata", () => {
	it("accepts valid PullSafetyReport including redacted incoming subjects", () => {
		const report = makeSampleReport();
		expect(isPullSafetyReport(report)).toBe(true);
	});

	it("rejects malformed PullSafetyReport payloads", () => {
		expect(isPullSafetyReport(null)).toBe(false);
		expect(isPullSafetyReport({ ...makeSampleReport(), verdict: "bogus" })).toBe(false);
		expect(isPullSafetyReport({ ...makeSampleReport(), behind_count: "2" })).toBe(false);
		expect(isPullSafetyReport({ ...makeSampleReport(), incoming_files: [123] })).toBe(false);
	});

	it("validates SafePullOutcome payloads", () => {
		const outcome: SafePullOutcome = {
			pulled: true,
			action: "stash_and_fast_forward",
			target_ref: "origin/main",
			target_sha: "abcdef123456",
			stash_label: "repotracker-pre-pull-1797541000",
			before_verdict: "needs_stash_non_overlapping",
			after_report: makeSampleReport({
				verdict: "up_to_date",
				safe_to_ff: false,
				behind_count: 0,
				stash_count: 1,
			}),
		};
		expect(isSafePullOutcome(outcome)).toBe(true);
		expect(isSafePullOutcome({ ...outcome, pulled: "yes" })).toBe(false);
	});

	it("provides human labels and tones for every PullSafetyVerdict", () => {
		for (const verdict of PULL_SAFETY_VERDICTS) {
			const meta = getVerdictMeta(verdict);
			expect(meta.label.length).toBeGreaterThan(0);
		}
	});

	it("validates BatchSafePullSummary payloads", () => {
		const valid: BatchSafePullSummary = {
			total: 2,
			pulled_count: 1,
			skipped_count: 1,
			error_count: 0,
			results: [
				{
					path: "C:\\Github\\clean",
					name: "clean",
					status: "pulled",
					verdict: "up_to_date",
					target_ref: "origin/main",
					target_sha: "abcdef1234567",
					message: "Fast-forwarded to origin/main (abcdef1)",
				},
				{
					path: "C:\\Github\\dirty",
					name: "dirty",
					status: "skipped",
					verdict: "needs_stash_non_overlapping",
					target_ref: "origin/main",
					target_sha: null,
					message: "Modified tracked files present.",
				},
			],
		};
		expect(isBatchSafePullSummary(valid)).toBe(true);
		expect(isBatchSafePullSummary({ ...valid, total: "2" })).toBe(false);
		expect(isBatchSafePullSummary({ ...valid, results: [{ path: 1 }] })).toBe(false);
	});
});
