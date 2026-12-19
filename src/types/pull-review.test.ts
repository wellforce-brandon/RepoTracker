import { describe, expect, it } from "vitest";
import type { RepoRow } from "@/hooks/useRepos";
import {
	buildPullReviewItems,
	buildPullReviewKpiValues,
	classifyPullReviewBucket,
	filterAndGroupPullReviewItems,
	partitionSelectedSafeItems,
} from "./pull-review";
import type { PullSafetyReport } from "./pull-safety";

function makeRepo(overrides: Partial<RepoRow> = {}): RepoRow {
	return {
		id: 1,
		name: "alpha",
		localPath: "C:\\Github\\alpha",
		githubUrl: null,
		defaultBranch: "main",
		currentBranch: "main",
		syncStatus: "behind",
		aheadCount: 0,
		behindCount: 3,
		hasUncommitted: false,
		lastCommitDate: null,
		lastCommitMessage: null,
		primaryLanguage: null,
		description: null,
		cloneUrl: null,
		notes: null,
		tags: [],
		...overrides,
	};
}

function makeReport(overrides: Partial<PullSafetyReport>): PullSafetyReport {
	return {
		target_ref: "origin/main",
		verdict: "safe_fast_forward",
		safe_to_ff: true,
		reason: "Safe to fast-forward.",
		behind_count: 4,
		ahead_count: 0,
		local_staged_files: [],
		local_modified_files: [],
		local_untracked_files: [],
		local_files_truncated: false,
		incoming_files: [],
		incoming_files_truncated: false,
		incoming_commits: [],
		overlapping_local_files: [],
		merge_tree_conflicts: [],
		stash_count: 0,
		...overrides,
	};
}

describe("pull-review classification and grouping", () => {
	it("excludes up-to-date repos and groups all four verdict buckets", () => {
		const upToDate = makeRepo({
			name: "current",
			behindCount: 0,
			pullSafety: makeReport({ verdict: "up_to_date", safe_to_ff: false, behind_count: 0 }),
		});
		expect(classifyPullReviewBucket(upToDate)).toBeNull();

		const safe = makeRepo({
			name: "safe",
			pullSafety: makeReport({ verdict: "safe_fast_forward", behind_count: 2 }),
		});
		const stash = makeRepo({
			name: "dirty",
			pullSafety: makeReport({
				verdict: "needs_stash_non_overlapping",
				safe_to_ff: false,
				behind_count: 5,
			}),
		});
		const blocked = makeRepo({
			name: "bp",
			pullSafety: makeReport({
				verdict: "blocked_collision",
				safe_to_ff: false,
				behind_count: 44,
			}),
		});
		const diverged = makeRepo({
			name: "div",
			pullSafety: makeReport({
				verdict: "diverged_unpushed",
				safe_to_ff: false,
				behind_count: 10,
				ahead_count: 2,
			}),
		});
		const remoteSafe = makeRepo({
			name: "remote-safe",
			isRemote: true,
			pullSafety: makeReport({ verdict: "safe_fast_forward", behind_count: 9 }),
		});

		const { items, counts } = buildPullReviewItems(
			[
				{
					machineId: "colt-shine",
					displayName: "Colt-Shine",
					repos: [upToDate, diverged, blocked, stash, safe],
				},
				{ machineId: "pendragon", displayName: "Pendragon", repos: [remoteSafe] },
			],
			"colt-shine",
		);

		expect(counts).toEqual({
			total: 5,
			safeFastForward: 2,
			needsStash: 1,
			blocked: 1,
			divergedOrBranch: 1,
			localSafeCount: 1,
		});
		expect(items.map((item) => item.repo.name)).toEqual([
			"remote-safe",
			"safe",
			"dirty",
			"bp",
			"div",
		]);
	});

	it("uses conservative fallback when pullSafety is missing", () => {
		const dirtyFallback = makeRepo({
			name: "legacy-dirty",
			hasUncommitted: true,
			defaultBehindOrigin: 6,
		});
		expect(classifyPullReviewBucket(dirtyFallback)).toBe("needs_stash");

		const branchFallback = makeRepo({
			name: "feature-repo",
			currentBranch: "feat/x",
			defaultBehindOrigin: 8,
		});
		expect(classifyPullReviewBucket(branchFallback)).toBe("diverged_or_branch");
	});

	it("partitions selected safe items and filters/groups items by machine, bucket, and query", () => {
		const localSafe = makeRepo({
			name: "alpha",
			localPath: "C:\\Github\\alpha",
			pullSafety: makeReport({ verdict: "safe_fast_forward", behind_count: 2 }),
		});
		const remoteSafe = makeRepo({
			name: "beta",
			localPath: null,
			repoKey: "github.com/org/beta",
			isRemote: true,
			pullSafety: makeReport({ verdict: "safe_fast_forward", behind_count: 4 }),
		});
		const { items, counts } = buildPullReviewItems(
			[
				{ machineId: "colt-shine", displayName: "Colt-Shine", repos: [localSafe] },
				{ machineId: "pendragon", displayName: "Pendragon", repos: [remoteSafe] },
			],
			"colt-shine",
		);

		expect(buildPullReviewKpiValues(counts)).toEqual({
			safe_fast_forward: 2,
			needs_stash: 0,
			blocked: 0,
			diverged_or_branch: 0,
		});

		const partitioned = partitionSelectedSafeItems(items);
		expect(partitioned).toEqual({
			localPaths: ["C:\\Github\\alpha"],
			remoteGroups: [
				{
					machineId: "pendragon",
					displayName: "Pendragon",
					repoKeys: ["github.com/org/beta"],
					count: 1,
				},
			],
			remoteSelectedCount: 1,
		});

		const remoteOnly = filterAndGroupPullReviewItems(items, {
			machineFilter: "pendragon",
			bucketFilter: "all",
			query: "bet",
		});
		expect(remoteOnly).toHaveLength(1);
		expect(remoteOnly[0]?.rows.map((r) => r.repo.name)).toEqual(["beta"]);
	});
});
