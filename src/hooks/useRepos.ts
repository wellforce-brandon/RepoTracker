import { desc, eq } from "drizzle-orm";
import { useCallback, useEffect, useState } from "react";
import { db } from "@/lib/drizzle-bridge";
import { repository, scanDirectory, scanResult } from "@/db/schema";
import { type GitHubRepo, type LocalRepoInfo, fetchGithubRepos, scanDirectories } from "@/lib/tauri";
import { getConfig } from "./useConfig";
import { useScan } from "./useScan";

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
}

function normalizeGitUrl(url: string): string {
	return url
		.replace(/\.git$/, "")
		.replace(/^git@github\.com:/, "https://github.com/")
		.replace(/^ssh:\/\/git@github\.com\//, "https://github.com/")
		.toLowerCase();
}

function computeSyncStatus(local: LocalRepoInfo): SyncStatus {
	if (local.ahead_count > 0 && local.behind_count > 0) return "diverged";
	if (local.ahead_count > 0) return "ahead";
	if (local.behind_count > 0) return "behind";
	if (local.remote_commit_hash) return "synced";
	return "local_only";
}

async function mergeAndUpsert(
	localRepos: LocalRepoInfo[],
	githubRepos: GitHubRepo[],
): Promise<void> {
	const matchedGithub = new Set<string>();

	for (const local of localRepos) {
		const normalizedLocal = local.remote_url ? normalizeGitUrl(local.remote_url) : null;

		const ghMatch = normalizedLocal
			? githubRepos.find(
					(gh) =>
						normalizeGitUrl(gh.clone_url) === normalizedLocal ||
						normalizeGitUrl(gh.ssh_url) === normalizedLocal,
				)
			: undefined;

		if (ghMatch) {
			matchedGithub.add(ghMatch.full_name);
		}

		const syncStatus = computeSyncStatus(local);

		const existing = await db
			.select()
			.from(repository)
			.where(eq(repository.localPath, local.path));

		let repoId: number;

		if (existing[0]) {
			repoId = existing[0].id;
			await db
				.update(repository)
				.set({
					name: local.name,
					githubUrl: ghMatch?.html_url ?? existing[0].githubUrl,
					cloneUrl: ghMatch?.clone_url ?? local.remote_url,
					defaultBranch: local.default_branch,
					primaryLanguage: ghMatch?.language ?? existing[0].primaryLanguage,
					description: ghMatch?.description ?? existing[0].description,
				})
				.where(eq(repository.id, repoId));
		} else {
			await db.insert(repository).values({
				name: local.name,
				localPath: local.path,
				githubUrl: ghMatch?.html_url,
				cloneUrl: ghMatch?.clone_url ?? local.remote_url,
				defaultBranch: local.default_branch,
				primaryLanguage: ghMatch?.language,
				description: ghMatch?.description,
			});
			const inserted = await db
				.select({ id: repository.id })
				.from(repository)
				.where(eq(repository.localPath, local.path));
			if (!inserted[0]) throw new Error(`Failed to retrieve inserted repo: ${local.name}`);
			repoId = inserted[0].id;
		}

		await db.insert(scanResult).values({
			repoId,
			scannedAt: new Date().toISOString(),
			localCommitHash: local.local_commit_hash,
			localCommitMessage: local.local_commit_message,
			localCommitDate: local.local_commit_date,
			remoteCommitHash: local.remote_commit_hash,
			aheadCount: local.ahead_count,
			behindCount: local.behind_count,
			currentBranch: local.current_branch,
			hasUncommitted: local.has_uncommitted,
			syncStatus,
		});
	}

	// Upsert GitHub-only repos
	for (const gh of githubRepos) {
		if (matchedGithub.has(gh.full_name)) continue;

		const existing = await db
			.select()
			.from(repository)
			.where(eq(repository.githubUrl, gh.html_url));

		if (!existing[0]) {
			await db.insert(repository).values({
				name: gh.name,
				githubUrl: gh.html_url,
				cloneUrl: gh.clone_url,
				defaultBranch: gh.default_branch,
				primaryLanguage: gh.language,
				description: gh.description,
			});
			const inserted = await db
				.select({ id: repository.id })
				.from(repository)
				.where(eq(repository.githubUrl, gh.html_url));
			if (!inserted[0]) throw new Error(`Failed to retrieve inserted repo: ${gh.name}`);
			const repoId = inserted[0].id;
			await db.insert(scanResult).values({
				repoId,
				scannedAt: new Date().toISOString(),
				syncStatus: "remote_only",
			});
		}
	}
}

async function pruneOldScans(repoId: number, limit: number) {
	const old = await db
		.select({ id: scanResult.id })
		.from(scanResult)
		.where(eq(scanResult.repoId, repoId))
		.orderBy(desc(scanResult.scannedAt))
		.offset(limit);

	for (const row of old) {
		await db.delete(scanResult).where(eq(scanResult.id, row.id));
	}
}

export function useRepos() {
	const [repos, setRepos] = useState<RepoRow[]>([]);
	const [loading, setLoading] = useState(false);
	const scan = useScan();

	const loadRepos = useCallback(async () => {
		const allRepos = await db.select().from(repository);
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
			});
		}

		setRepos(rows);
	}, []);

	const runScan = useCallback(async () => {
		setLoading(true);
		await scan.startListening();

		try {
			const dirs = await db.select().from(scanDirectory);
			const activeDirs = dirs.filter((d) => d.enabled).map((d) => d.path);

			const localRepos = activeDirs.length > 0 ? await scanDirectories(activeDirs) : [];

			let githubRepos: GitHubRepo[] = [];
			try {
				githubRepos = await fetchGithubRepos();
			} catch {
				// GitHub fetch failed, continue with local only
			}

			await mergeAndUpsert(localRepos, githubRepos);

			// Prune old scans
			const limitStr = await getConfig("scan_history_limit");
			const limit = Number.parseInt(limitStr ?? "10", 10);
			const allRepos = await db.select({ id: repository.id }).from(repository);
			for (const repo of allRepos) {
				await pruneOldScans(repo.id, limit);
			}

			await loadRepos();
		} finally {
			scan.stopListening();
			setLoading(false);
		}
	}, [scan, loadRepos]);

	useEffect(() => {
		loadRepos();
	}, [loadRepos]);

	return { repos, loading, runScan, loadRepos, scan };
}
