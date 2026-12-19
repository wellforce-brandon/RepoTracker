import type { RepoRow } from "@/hooks/useRepos";
import type { MachineReposInput } from "@/types/compare";
import type { PullSafetyVerdict } from "@/types/pull-safety";

export type PullReviewBucket =
	| "safe_fast_forward"
	| "needs_stash"
	| "blocked"
	| "diverged_or_branch";

export const PULL_REVIEW_BUCKET_ORDER: readonly PullReviewBucket[] = [
	"safe_fast_forward",
	"needs_stash",
	"blocked",
	"diverged_or_branch",
];

export const PULL_REVIEW_BUCKET_META: Record<
	PullReviewBucket,
	{ label: string; short: string; toneCls: string; activeCls: string }
> = {
	safe_fast_forward: {
		label: "Safe to Fast-Forward",
		short: "Safe FF",
		toneCls: "text-success",
		activeCls: "border-success/60 bg-success/10",
	},
	needs_stash: {
		label: "Needs Safety Stash",
		short: "Needs Stash",
		toneCls: "text-warning",
		activeCls: "border-warning/60 bg-warning/10",
	},
	blocked: {
		label: "Blocked (Collision / Conflict)",
		short: "Blocked",
		toneCls: "text-destructive",
		activeCls: "border-destructive/60 bg-destructive/10",
	},
	diverged_or_branch: {
		label: "Diverged / Other Branch",
		short: "Diverged / Branch",
		toneCls: "text-muted-foreground",
		activeCls: "border-primary/60 bg-primary/10",
	},
};

const BUCKET_PRIORITY: Record<PullReviewBucket, number> = {
	safe_fast_forward: 0,
	needs_stash: 1,
	blocked: 2,
	diverged_or_branch: 3,
};

export interface PullReviewItem {
	machineId: string;
	machineName: string;
	machineOs?: string;
	isLocal: boolean;
	repo: RepoRow;
	bucket: PullReviewBucket;
	verdict: PullSafetyVerdict;
	behindCount: number;
	aheadCount: number;
	reason: string;
}

export interface PullReviewSummaryCounts {
	total: number;
	safeFastForward: number;
	needsStash: number;
	blocked: number;
	divergedOrBranch: number;
	localSafeCount: number;
}

function mapVerdictToBucket(verdict: PullSafetyVerdict): PullReviewBucket {
	switch (verdict) {
		case "safe_fast_forward":
			return "safe_fast_forward";
		case "needs_stash_non_overlapping":
			return "needs_stash";
		case "blocked_collision":
		case "blocked_conflict":
			return "blocked";
		case "diverged_unpushed":
		case "not_on_default_branch":
		case "no_remote_target":
		case "unknown":
		case "up_to_date":
			return "diverged_or_branch";
	}
}

function inferFallbackVerdict(
	repo: RepoRow,
	behindCount: number,
	aheadCount: number,
): {
	verdict: PullSafetyVerdict;
	reason: string;
} {
	if (repo.detached || (repo.currentBranch && repo.currentBranch !== repo.defaultBranch)) {
		return {
			verdict: "not_on_default_branch",
			reason: `Checked out on '${repo.currentBranch ?? "detached HEAD"}' instead of '${repo.defaultBranch}'.`,
		};
	}
	if (aheadCount > 0) {
		return {
			verdict: "diverged_unpushed",
			reason: `${repo.defaultBranch} has ${aheadCount} unpushed commit(s) ahead of origin/${repo.defaultBranch}.`,
		};
	}
	if (repo.hasUncommitted) {
		return {
			verdict: "needs_stash_non_overlapping",
			reason: `${repo.defaultBranch} is ${behindCount} commit(s) behind with uncommitted changes (re-scan locally for file-level check).`,
		};
	}
	return {
		verdict: "safe_fast_forward",
		reason: `${repo.defaultBranch} is ${behindCount} commit(s) behind origin/${repo.defaultBranch} with a clean working tree (summary check).`,
	};
}

export function classifyPullReviewBucket(repo: RepoRow): PullReviewBucket | null {
	const report = repo.pullSafety;
	if (report) {
		if (report.behind_count === 0) return null;
		return mapVerdictToBucket(report.verdict);
	}
	const behindCount = repo.defaultBehindOrigin ?? repo.behindCount;
	if (behindCount <= 0) return null;
	const aheadCount = repo.defaultAheadOrigin ?? repo.aheadCount;
	return mapVerdictToBucket(inferFallbackVerdict(repo, behindCount, aheadCount).verdict);
}

export function buildPullReviewItems(
	machines: MachineReposInput[],
	localMachineId: string,
): { items: PullReviewItem[]; counts: PullReviewSummaryCounts } {
	const items: PullReviewItem[] = [];
	const counts: PullReviewSummaryCounts = {
		total: 0,
		safeFastForward: 0,
		needsStash: 0,
		blocked: 0,
		divergedOrBranch: 0,
		localSafeCount: 0,
	};

	for (const machine of machines) {
		const isLocal = machine.machineId === localMachineId;
		for (const repo of machine.repos) {
			const bucket = classifyPullReviewBucket(repo);
			if (!bucket) continue;

			const report = repo.pullSafety;
			const behindCount = report
				? report.behind_count
				: (repo.defaultBehindOrigin ?? repo.behindCount);
			const aheadCount = report ? report.ahead_count : (repo.defaultAheadOrigin ?? repo.aheadCount);
			const fallback = report ? null : inferFallbackVerdict(repo, behindCount, aheadCount);
			const verdict = report ? report.verdict : (fallback?.verdict ?? "unknown");
			const reason = report ? report.reason : (fallback?.reason ?? "");

			items.push({
				machineId: machine.machineId,
				machineName: machine.displayName,
				machineOs: machine.os,
				isLocal,
				repo,
				bucket,
				verdict,
				behindCount,
				aheadCount,
				reason,
			});

			counts.total += 1;
			if (bucket === "safe_fast_forward") {
				counts.safeFastForward += 1;
				if (isLocal && repo.localPath) {
					counts.localSafeCount += 1;
				}
			} else if (bucket === "needs_stash") {
				counts.needsStash += 1;
			} else if (bucket === "blocked") {
				counts.blocked += 1;
			} else {
				counts.divergedOrBranch += 1;
			}
		}
	}

	items.sort((a, b) => {
		const pDiff = BUCKET_PRIORITY[a.bucket] - BUCKET_PRIORITY[b.bucket];
		if (pDiff !== 0) return pDiff;
		if (b.behindCount !== a.behindCount) return b.behindCount - a.behindCount;
		return a.repo.name.localeCompare(b.repo.name);
	});

	return { items, counts };
}

export interface RemoteSafeGroup {
	machineId: string;
	displayName: string;
	repoKeys: string[];
	count: number;
}

export function partitionSelectedSafeItems(selectedSafe: readonly PullReviewItem[]): {
	localPaths: string[];
	remoteGroups: RemoteSafeGroup[];
	remoteSelectedCount: number;
} {
	const localPaths: string[] = [];
	const remoteMap = new Map<string, RemoteSafeGroup>();
	let remoteSelectedCount = 0;

	for (const item of selectedSafe) {
		if (item.isLocal) {
			if (item.repo.localPath) localPaths.push(item.repo.localPath);
			continue;
		}
		if (!item.repo.repoKey) continue;
		const existing = remoteMap.get(item.machineId) ?? {
			machineId: item.machineId,
			displayName: item.machineName,
			repoKeys: [],
			count: 0,
		};
		existing.repoKeys.push(item.repo.repoKey);
		existing.count = existing.repoKeys.length;
		remoteMap.set(item.machineId, existing);
		remoteSelectedCount += 1;
	}

	return {
		localPaths,
		remoteGroups: Array.from(remoteMap.values()),
		remoteSelectedCount,
	};
}

export function buildPullReviewKpiValues(
	counts: PullReviewSummaryCounts,
): Record<PullReviewBucket, number> {
	return {
		safe_fast_forward: counts.safeFastForward,
		needs_stash: counts.needsStash,
		blocked: counts.blocked,
		diverged_or_branch: counts.divergedOrBranch,
	};
}

export function filterAndGroupPullReviewItems(
	items: readonly PullReviewItem[],
	filters: { machineFilter: string; bucketFilter: PullReviewBucket | "all"; query: string },
): Array<{ bucket: PullReviewBucket; rows: PullReviewItem[] }> {
	const q = filters.query.trim().toLowerCase();
	const filtered = items.filter((item) => {
		if (filters.machineFilter !== "all" && item.machineId !== filters.machineFilter) return false;
		if (filters.bucketFilter !== "all" && item.bucket !== filters.bucketFilter) return false;
		if (q && !item.repo.name.toLowerCase().includes(q) && !item.reason.toLowerCase().includes(q)) {
			return false;
		}
		return true;
	});
	return PULL_REVIEW_BUCKET_ORDER.map((bucket) => ({
		bucket,
		rows: filtered.filter((item) => item.bucket === bucket),
	})).filter((g) => g.rows.length > 0);
}
