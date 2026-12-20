import { desc, eq } from "drizzle-orm";
import { useCallback, useState } from "react";
import { repository, repoTag, scanDirectory, scanResult, tag, userMeta } from "@/db/schema";
import { db } from "@/lib/drizzle-bridge";
import {
	deduplicateRepositories,
	mergeAndUpsertRepositories,
	pruneOldScans,
} from "@/lib/repo-reconcile";
import { collectFreshRepoPaths, isTimestampRecent, parseSkipSyncHours } from "@/lib/sync-freshness";
import { fetchGithubRepos, type GitHubRepo, scanDirectoriesSequential } from "@/lib/tauri";
import type { RepoPrepSummary } from "@/types/prep";
import type { PullSafetyReport } from "@/types/pull-safety";
import type {
	BranchState,
	PlanEntry,
	StashEntry,
	WorkingTree,
	WorktreeState,
} from "@/types/snapshot";
import { getConfig } from "./useConfig";
import { useSync } from "./useSync";

export type SyncStatus =
	| "synced"
	| "ahead"
	| "behind"
	| "diverged"
	| "local_only"
	| "remote_only"
	| "unknown";

export interface RepoRow {
	id: number;
	name: string;
	localPath: string | null;
	githubUrl: string | null;
	defaultBranch: string;
	currentBranch: string | null;
	syncStatus: SyncStatus;
	aheadCount: number;
	behindCount: number;
	hasUncommitted: boolean;
	lastCommitDate: string | null;
	lastCommitMessage: string | null;
	primaryLanguage: string | null;
	description: string | null;
	cloneUrl: string | null;
	notes: string | null;
	tags: { id: number; name: string; color: string }[];
	repoKey?: string;
	detached?: boolean;
	upstream?: string | null;
	defaultBehindOrigin?: number | null;
	defaultAheadOrigin?: number | null;
	lastCommitSha?: string | null;
	lastFetchAt?: number | null;
	workingTree?: WorkingTree;
	worktrees?: WorktreeState[];
	stashes?: StashEntry[];
	branches?: BranchState[];
	plans?: PlanEntry[];
	plansTruncated?: boolean;
	prepSummary?: RepoPrepSummary | null;
	pullSafety?: PullSafetyReport | null;
	probeError?: string | null;
	isRemote?: boolean;
}

export function useRepos() {
	const [repos, setRepos] = useState<RepoRow[]>([]);
	const [loading, setLoading] = useState(false);
	const { sync, startListening, stopListening } = useSync();

	const loadRepos = useCallback(async () => {
		await deduplicateRepositories();
		const allRepos = await db.select().from(repository);
		const allMeta = await db.select().from(userMeta);
		const allRepoTags = await db.select().from(repoTag);
		const allTags = await db.select().from(tag);

		const notesByRepo = new Map(allMeta.map((m) => [m.repoId, m.notes]));
		const tagsById = new Map(
			allTags.map((t) => [t.id, { id: t.id, name: t.name, color: t.color }]),
		);
		const tagsByRepo = new Map<number, RepoRow["tags"]>();
		for (const rt of allRepoTags) {
			const t = tagsById.get(rt.tagId);
			if (!t) continue;
			const list = tagsByRepo.get(rt.repoId) ?? [];
			list.push(t);
			tagsByRepo.set(rt.repoId, list);
		}

		const rows: RepoRow[] = [];

		for (const repo of allRepos) {
			const latest = await db
				.select()
				.from(scanResult)
				.where(eq(scanResult.repoId, repo.id))
				.orderBy(desc(scanResult.scannedAt))
				.limit(1);

			const latestScan = latest[0];

			rows.push({
				id: repo.id,
				name: repo.name,
				localPath: repo.localPath,
				githubUrl: repo.githubUrl,
				defaultBranch: repo.defaultBranch,
				currentBranch: latestScan?.currentBranch ?? null,
				syncStatus: (latestScan?.syncStatus as SyncStatus) ?? "unknown",
				aheadCount: latestScan?.aheadCount ?? 0,
				behindCount: latestScan?.behindCount ?? 0,
				hasUncommitted: latestScan?.hasUncommitted ?? false,
				lastCommitDate: latestScan?.localCommitDate ?? null,
				lastCommitMessage: latestScan?.localCommitMessage ?? null,
				primaryLanguage: repo.primaryLanguage,
				description: repo.description,
				cloneUrl: repo.cloneUrl,
				notes: notesByRepo.get(repo.id) ?? null,
				tags: tagsByRepo.get(repo.id) ?? [],
			});
		}

		setRepos(rows);
	}, []);

	const checkRecentLaunchSync = useCallback(async () => {
		const thresholdHours = parseSkipSyncHours(await getConfig("skip_sync_hours"));
		const repoCheck = await db.select({ id: repository.id }).from(repository).limit(1);
		if (repoCheck.length === 0) {
			return { canSkipLaunchSync: false, latestScannedAt: null, thresholdHours };
		}
		const latestScan = await db
			.select({ scannedAt: scanResult.scannedAt })
			.from(scanResult)
			.orderBy(desc(scanResult.scannedAt))
			.limit(1);
		const latestScannedAt = latestScan[0]?.scannedAt ?? null;
		return {
			canSkipLaunchSync: isTimestampRecent(latestScannedAt, thresholdHours),
			latestScannedAt,
			thresholdHours,
		};
	}, []);

	const runScan = useCallback(
		async (options?: { forceFetch?: boolean }) => {
			setLoading(true);
			await startListening();

			try {
				const dirs = await db.select().from(scanDirectory);
				const activeDirs = dirs.filter((d) => d.enabled).map((d) => d.path);

				const excludedJson = await getConfig("excluded_repos");
				const excludedList: string[] = JSON.parse(excludedJson ?? "[]");
				const excludedSet = new Set<string>(excludedList);

				let skipFetchPaths: string[] | undefined;
				if (!options?.forceFetch) {
					const thresholdHours = parseSkipSyncHours(await getConfig("skip_sync_hours"));
					if (thresholdHours > 0) {
						const allLocalRepos = await db.select().from(repository);
						const latestByPath = new Map<string, string>();
						for (const repo of allLocalRepos) {
							if (!repo.localPath) continue;
							const latest = await db
								.select({ scannedAt: scanResult.scannedAt })
								.from(scanResult)
								.where(eq(scanResult.repoId, repo.id))
								.orderBy(desc(scanResult.scannedAt))
								.limit(1);
							if (latest[0]?.scannedAt) {
								latestByPath.set(repo.localPath, latest[0].scannedAt);
							}
						}
						const fresh = collectFreshRepoPaths(latestByPath, thresholdHours);
						if (fresh.length > 0) {
							skipFetchPaths = fresh;
						}
					}
				}

				const localRepos =
					activeDirs.length > 0
						? await scanDirectoriesSequential(activeDirs, excludedList, skipFetchPaths)
						: [];

				let githubRepos: GitHubRepo[] = [];
				try {
					githubRepos = await fetchGithubRepos();
				} catch (err) {
					console.warn("[runScan] GitHub fetch failed, continuing with local repos only:", err);
				}

				const filteredGithub = githubRepos.filter((r) => !excludedSet.has(r.html_url));

				await mergeAndUpsertRepositories(localRepos, filteredGithub, activeDirs.length);

				const limitStr = await getConfig("scan_history_limit");
				const limit = Number.parseInt(limitStr ?? "10", 10);
				const allRepos = await db.select().from(repository);
				for (const repo of allRepos) {
					await pruneOldScans(repo.id, limit);
				}

				await loadRepos();
			} catch (err) {
				console.error("[runScan] failed:", err);
				throw err;
			} finally {
				stopListening();
				setLoading(false);
			}
		},
		[startListening, stopListening, loadRepos],
	);

	return { repos, loading, runScan, loadRepos, sync, checkRecentLaunchSync };
}
