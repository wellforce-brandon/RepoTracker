import { desc, eq } from "drizzle-orm";
import { repository, repoTag, scanResult, userMeta } from "@/db/schema";
import type { SyncStatus } from "@/hooks/useRepos";
import { db } from "@/lib/drizzle-bridge";
import { normalizeGitUrl } from "@/lib/git-utils";
import {
	matchLocalRepoToExisting,
	normalizeLocalPathKey,
	planDuplicateMerges,
	planStaleLocalReconciliation,
	planUserMetaMerge,
	type RepoRecord,
} from "@/lib/repo-dedup";
import type { GitHubRepo, LocalRepoInfo } from "@/lib/tauri";

function computeSyncStatus(local: LocalRepoInfo): SyncStatus {
	if (local.ahead_count > 0 && local.behind_count > 0) return "diverged";
	if (local.ahead_count > 0) return "ahead";
	if (local.behind_count > 0) return "behind";
	if (local.remote_commit_hash) return "synced";
	return "local_only";
}

async function deleteRepositoryCascade(repoId: number): Promise<void> {
	await db.delete(scanResult).where(eq(scanResult.repoId, repoId));
	await db.delete(repoTag).where(eq(repoTag.repoId, repoId));
	await db.delete(userMeta).where(eq(userMeta.repoId, repoId));
	await db.delete(repository).where(eq(repository.id, repoId));
}

export async function deduplicateRepositories(
	preferredExactPaths?: ReadonlySet<string>,
): Promise<void> {
	const allRepos = await db.select().from(repository);
	if (allRepos.length < 2) return;

	const allScans = await db
		.select({ repoId: scanResult.repoId, scannedAt: scanResult.scannedAt })
		.from(scanResult);
	const latestScanAtByRepoId = new Map<number, string>();
	for (const row of allScans) {
		const prev = latestScanAtByRepoId.get(row.repoId);
		if (!prev || row.scannedAt > prev) {
			latestScanAtByRepoId.set(row.repoId, row.scannedAt);
		}
	}

	const plans = planDuplicateMerges(allRepos, latestScanAtByRepoId, preferredExactPaths);
	if (plans.length === 0) return;

	for (const plan of plans) {
		await db
			.update(repository)
			.set({
				githubUrl: plan.backfill.githubUrl,
				cloneUrl: plan.backfill.cloneUrl,
				primaryLanguage: plan.backfill.primaryLanguage,
				description: plan.backfill.description,
			})
			.where(eq(repository.id, plan.keepId));

		const keepMetaRows = await db.select().from(userMeta).where(eq(userMeta.repoId, plan.keepId));
		let keepMeta = keepMetaRows[0];

		const keepTags = await db.select().from(repoTag).where(eq(repoTag.repoId, plan.keepId));
		const keepTagIds = new Set(keepTags.map((t) => t.tagId));

		for (const dupId of plan.duplicateIds) {
			const dupMetaRows = await db.select().from(userMeta).where(eq(userMeta.repoId, dupId));
			const dupMeta = dupMetaRows[0];
			if (dupMeta) {
				const action = planUserMetaMerge(keepMeta, dupMeta, plan.keepId);
				if (action.action === "reassign") {
					await db.update(userMeta).set({ repoId: plan.keepId }).where(eq(userMeta.repoId, dupId));
					keepMeta = { ...dupMeta, repoId: plan.keepId };
				} else {
					await db.update(userMeta).set(action.update).where(eq(userMeta.repoId, plan.keepId));
					await db.delete(userMeta).where(eq(userMeta.repoId, dupId));
					keepMeta = { repoId: plan.keepId, ...action.update };
				}
			}

			const dupTags = await db.select().from(repoTag).where(eq(repoTag.repoId, dupId));
			for (const dt of dupTags) {
				if (!keepTagIds.has(dt.tagId)) {
					await db.insert(repoTag).values({ repoId: plan.keepId, tagId: dt.tagId });
					keepTagIds.add(dt.tagId);
				}
			}
			await db.delete(repoTag).where(eq(repoTag.repoId, dupId));

			await db.update(scanResult).set({ repoId: plan.keepId }).where(eq(scanResult.repoId, dupId));

			await db.delete(repository).where(eq(repository.id, dupId));
		}
	}
}

export async function mergeAndUpsertRepositories(
	localRepos: LocalRepoInfo[],
	githubRepos: GitHubRepo[],
	activeDirsCount: number,
): Promise<void> {
	const preferredExactPaths = new Set(localRepos.map((r) => r.path));
	await deduplicateRepositories(preferredExactPaths);

	const existingRepos: RepoRecord[] = await db.select().from(repository);
	const scannedPathKeys = new Set(localRepos.map((r) => normalizeLocalPathKey(r.path)));
	const claimedIds = new Set<number>();
	const matchedGithub = new Set<string>();

	for (const local of localRepos) {
		const normalizedLocal = local.remote_url ? normalizeGitUrl(local.remote_url) : null;

		const ghMatch = normalizedLocal
			? githubRepos.find(
					(gh) =>
						normalizeGitUrl(gh.clone_url) === normalizedLocal ||
						normalizeGitUrl(gh.ssh_url) === normalizedLocal ||
						normalizeGitUrl(gh.html_url) === normalizedLocal,
				)
			: undefined;

		if (ghMatch) {
			matchedGithub.add(ghMatch.full_name);
		}

		const syncStatus = computeSyncStatus(local);
		const existingRow = matchLocalRepoToExisting(
			local,
			ghMatch,
			existingRepos,
			scannedPathKeys,
			claimedIds,
		);

		let repoId: number;

		if (existingRow) {
			repoId = existingRow.id;
			claimedIds.add(repoId);
			const nextFields = {
				name: local.name,
				localPath: local.path,
				githubUrl: ghMatch?.html_url ?? existingRow.githubUrl,
				cloneUrl: ghMatch?.clone_url ?? local.remote_url ?? existingRow.cloneUrl,
				defaultBranch: local.default_branch,
				primaryLanguage: ghMatch?.language ?? existingRow.primaryLanguage,
				description: ghMatch?.description ?? existingRow.description,
			};
			await db.update(repository).set(nextFields).where(eq(repository.id, repoId));
			Object.assign(existingRow, nextFields);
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
				.select()
				.from(repository)
				.where(eq(repository.localPath, local.path));
			if (!inserted[0]) throw new Error(`Failed to retrieve inserted repo: ${local.name}`);
			repoId = inserted[0].id;
			claimedIds.add(repoId);
			existingRepos.push(inserted[0]);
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

	const deletedIds = new Set<number>();
	if (localRepos.length > 0 || activeDirsCount === 0) {
		const githubUrlKeys = new Set(githubRepos.map((gh) => normalizeGitUrl(gh.html_url)));
		const stalePlan = planStaleLocalReconciliation(
			existingRepos,
			claimedIds,
			scannedPathKeys,
			githubUrlKeys,
			githubRepos.length > 0,
		);
		for (const id of stalePlan.detachLocalPathIds) {
			await db.update(repository).set({ localPath: null }).where(eq(repository.id, id));
			const row = existingRepos.find((r) => r.id === id);
			if (row) row.localPath = null;
		}
		for (const id of stalePlan.deleteIds) {
			await deleteRepositoryCascade(id);
			deletedIds.add(id);
		}
	}

	const existingByGithubUrl = new Map<string, RepoRecord>();
	for (const row of existingRepos) {
		if (deletedIds.has(row.id) || !row.githubUrl?.trim()) continue;
		existingByGithubUrl.set(normalizeGitUrl(row.githubUrl), row);
	}

	for (const gh of githubRepos) {
		if (matchedGithub.has(gh.full_name)) continue;

		const ghKey = normalizeGitUrl(gh.html_url);
		const existingRow = existingByGithubUrl.get(ghKey);

		let repoId: number | undefined;

		if (existingRow) {
			repoId = existingRow.id;
			await db
				.update(repository)
				.set({
					name: existingRow.localPath ? existingRow.name : gh.name,
					githubUrl: gh.html_url,
					cloneUrl: gh.clone_url,
					defaultBranch: gh.default_branch,
					primaryLanguage: gh.language ?? existingRow.primaryLanguage,
					description: gh.description ?? existingRow.description,
				})
				.where(eq(repository.id, repoId));
		} else {
			await db.insert(repository).values({
				name: gh.name,
				githubUrl: gh.html_url,
				cloneUrl: gh.clone_url,
				defaultBranch: gh.default_branch,
				primaryLanguage: gh.language,
				description: gh.description,
			});
			const inserted = await db
				.select()
				.from(repository)
				.where(eq(repository.githubUrl, gh.html_url));
			repoId = inserted[0]?.id;
			if (inserted[0]) existingByGithubUrl.set(ghKey, inserted[0]);
		}

		if (!repoId) {
			console.warn(`[mergeAndUpsert] No repoId for GitHub repo: ${gh.name}, skipping scan_result`);
			continue;
		}

		await db.insert(scanResult).values({
			repoId,
			scannedAt: new Date().toISOString(),
			syncStatus: "remote_only",
		});
	}
}

export async function pruneOldScans(repoId: number, keepCount: number): Promise<void> {
	const all = await db
		.select()
		.from(scanResult)
		.where(eq(scanResult.repoId, repoId))
		.orderBy(desc(scanResult.scannedAt));

	const toDelete = all.slice(keepCount);
	for (const row of toDelete) {
		await db.delete(scanResult).where(eq(scanResult.id, row.id));
	}
}
