import { normalizeGitUrl } from "@/lib/git-utils";
import type { GitHubRepo, LocalRepoInfo } from "@/lib/tauri";

export interface RepoRecord {
	id: number;
	name: string;
	localPath: string | null;
	githubUrl: string | null;
	cloneUrl: string | null;
	defaultBranch: string;
	primaryLanguage: string | null;
	description: string | null;
}

export interface UserMetaRecord {
	repoId: number;
	notes: string;
	devPorts: string;
	primaryUrl: string | null;
	isPinned: boolean;
	isArchived: boolean;
}

export interface DuplicateMergePlan {
	keepId: number;
	duplicateIds: number[];
	backfill: {
		githubUrl: string | null;
		cloneUrl: string | null;
		primaryLanguage: string | null;
		description: string | null;
	};
}

export type MergedUserMetaAction =
	| { action: "reassign"; fromRepoId: number; toRepoId: number }
	| {
			action: "merge_and_delete";
			fromRepoId: number;
			toRepoId: number;
			update: {
				notes: string;
				devPorts: string;
				primaryUrl: string | null;
				isPinned: boolean;
				isArchived: boolean;
			};
	  };

export interface StaleLocalPlan {
	detachLocalPathIds: number[];
	deleteIds: number[];
}

export function isWindowsPath(rawPath: string): boolean {
	const trimmed = rawPath.trim();
	return /^[a-zA-Z]:[\\/]/.test(trimmed) || trimmed.startsWith("\\\\") || trimmed.includes("\\");
}

/**
 * Normalizes a local filesystem path into a canonical lookup key.
 * Windows paths are lowercased because NTFS/FAT paths are case-insensitive;
 * POSIX paths preserve case while still normalizing trailing slashes.
 */
export function normalizeLocalPathKey(rawPath: string): string {
	const trimmed = rawPath.trim();
	if (trimmed.length === 0) return "";
	const forward = trimmed.replace(/\\/g, "/");
	const stripped =
		forward.length > 1 && !/^[a-zA-Z]:\/$/.test(forward) ? forward.replace(/\/+$/, "") : forward;
	return isWindowsPath(trimmed) ? stripped.toLowerCase() : stripped;
}

function parseTimestampMs(iso: string | undefined): number {
	if (!iso) return -1;
	const ms = Date.parse(iso);
	return Number.isFinite(ms) ? ms : -1;
}

function sortBySurvivorPriority(
	group: readonly RepoRecord[],
	latestScanAtByRepoId: ReadonlyMap<number, string>,
	preferredExactPaths?: ReadonlySet<string>,
): RepoRecord[] {
	return [...group].sort((a, b) => {
		const aHasLocal = a.localPath ? 1 : 0;
		const bHasLocal = b.localPath ? 1 : 0;
		if (aHasLocal !== bHasLocal) return bHasLocal - aHasLocal;

		if (preferredExactPaths && preferredExactPaths.size > 0) {
			const aPref = a.localPath !== null && preferredExactPaths.has(a.localPath) ? 1 : 0;
			const bPref = b.localPath !== null && preferredExactPaths.has(b.localPath) ? 1 : 0;
			if (aPref !== bPref) return bPref - aPref;
		}
		const aScan = parseTimestampMs(latestScanAtByRepoId.get(a.id));
		const bScan = parseTimestampMs(latestScanAtByRepoId.get(b.id));
		if (aScan !== bScan) return bScan - aScan;

		const aHasGh = a.githubUrl ? 1 : 0;
		const bHasGh = b.githubUrl ? 1 : 0;
		if (aHasGh !== bHasGh) return bHasGh - aHasGh;

		return b.id - a.id;
	});
}

function buildMergePlan(keep: RepoRecord, duplicates: readonly RepoRecord[]): DuplicateMergePlan {
	let githubUrl = keep.githubUrl;
	let cloneUrl = keep.cloneUrl;
	let primaryLanguage = keep.primaryLanguage;
	let description = keep.description;

	for (const dup of duplicates) {
		if (!githubUrl && dup.githubUrl) githubUrl = dup.githubUrl;
		if (!cloneUrl && dup.cloneUrl) cloneUrl = dup.cloneUrl;
		if (!primaryLanguage && dup.primaryLanguage) primaryLanguage = dup.primaryLanguage;
		if (!description && dup.description) description = dup.description;
	}

	return {
		keepId: keep.id,
		duplicateIds: duplicates.map((d) => d.id),
		backfill: {
			githubUrl,
			cloneUrl,
			primaryLanguage,
			description,
		},
	};
}

function repoNormalizedUrls(repo: Pick<RepoRecord, "githubUrl" | "cloneUrl">): Set<string> {
	const urls = new Set<string>();
	if (repo.githubUrl?.trim()) urls.add(normalizeGitUrl(repo.githubUrl));
	if (repo.cloneUrl?.trim()) urls.add(normalizeGitUrl(repo.cloneUrl));
	return urls;
}

export function planDuplicateMerges(
	repos: readonly RepoRecord[],
	latestScanAtByRepoId: ReadonlyMap<number, string>,
	preferredExactPaths?: ReadonlySet<string>,
): DuplicateMergePlan[] {
	const plansByKeepId = new Map<number, { keep: RepoRecord; duplicates: RepoRecord[] }>();
	const absorbedIds = new Set<number>();

	const localGroups = new Map<string, RepoRecord[]>();
	const remoteOnlyRows: RepoRecord[] = [];

	for (const repo of repos) {
		if (repo.localPath && repo.localPath.trim().length > 0) {
			const key = normalizeLocalPathKey(repo.localPath);
			const list = localGroups.get(key) ?? [];
			list.push(repo);
			localGroups.set(key, list);
		} else if (repo.githubUrl && repo.githubUrl.trim().length > 0) {
			remoteOnlyRows.push(repo);
		}
	}

	const survivingLocals: RepoRecord[] = [];
	for (const group of localGroups.values()) {
		const sorted = sortBySurvivorPriority(group, latestScanAtByRepoId, preferredExactPaths);
		const [keep, ...duplicates] = sorted;
		if (!keep) continue;
		survivingLocals.push(keep);
		if (duplicates.length > 0) {
			plansByKeepId.set(keep.id, { keep, duplicates });
			for (const dup of duplicates) absorbedIds.add(dup.id);
		}
	}

	// Fold any leftover GitHub-only rows (`localPath === null`) into an existing local clone
	// with the same normalized GitHub URL so cloned repos never show up twice.
	const localSurvivorByUrl = new Map<string, RepoRecord>();
	for (const local of sortBySurvivorPriority(
		survivingLocals,
		latestScanAtByRepoId,
		preferredExactPaths,
	)) {
		for (const urlKey of repoNormalizedUrls(local)) {
			if (!localSurvivorByUrl.has(urlKey)) {
				localSurvivorByUrl.set(urlKey, local);
			}
		}
	}

	const remainingRemoteByUrl = new Map<string, RepoRecord[]>();
	for (const remote of remoteOnlyRows) {
		const urlKey = remote.githubUrl ? normalizeGitUrl(remote.githubUrl) : "";
		if (!urlKey) continue;
		const matchingLocal = localSurvivorByUrl.get(urlKey);
		if (matchingLocal) {
			const existingPlan = plansByKeepId.get(matchingLocal.id) ?? {
				keep: matchingLocal,
				duplicates: [],
			};
			existingPlan.duplicates.push(remote);
			plansByKeepId.set(matchingLocal.id, existingPlan);
			absorbedIds.add(remote.id);
			continue;
		}
		const list = remainingRemoteByUrl.get(urlKey) ?? [];
		list.push(remote);
		remainingRemoteByUrl.set(urlKey, list);
	}

	for (const group of remainingRemoteByUrl.values()) {
		if (group.length < 2) continue;
		const sorted = sortBySurvivorPriority(group, latestScanAtByRepoId);
		const [keep, ...duplicates] = sorted;
		if (!keep || duplicates.length === 0) continue;
		plansByKeepId.set(keep.id, { keep, duplicates });
		for (const dup of duplicates) absorbedIds.add(dup.id);
	}

	const plans: DuplicateMergePlan[] = [];
	for (const { keep, duplicates } of plansByKeepId.values()) {
		if (absorbedIds.has(keep.id) || duplicates.length === 0) continue;
		plans.push(buildMergePlan(keep, duplicates));
	}
	return plans;
}

function mergeDevPorts(keepRaw: string, dupRaw: string): string {
	try {
		const keepParsed: unknown = JSON.parse(keepRaw);
		const dupParsed: unknown = JSON.parse(dupRaw);
		if (Array.isArray(keepParsed) && Array.isArray(dupParsed)) {
			const seen = new Set(keepParsed.map((item) => JSON.stringify(item)));
			const merged = [...keepParsed];
			for (const item of dupParsed) {
				const key = JSON.stringify(item);
				if (!seen.has(key)) {
					seen.add(key);
					merged.push(item);
				}
			}
			return JSON.stringify(merged);
		}
	} catch {
		// Fall back to keeping whichever string is non-empty
	}
	return keepRaw.trim().length > 0 && keepRaw.trim() !== "[]" ? keepRaw : dupRaw;
}

export function planUserMetaMerge(
	keep: UserMetaRecord | undefined,
	dup: UserMetaRecord,
	keepRepoId: number,
): MergedUserMetaAction {
	if (!keep) {
		return {
			action: "reassign",
			fromRepoId: dup.repoId,
			toRepoId: keepRepoId,
		};
	}

	const keepNotes = keep.notes.trim();
	const dupNotes = dup.notes.trim();
	let notes = keep.notes;
	if (!keepNotes && dupNotes) {
		notes = dup.notes;
	} else if (keepNotes && dupNotes && keepNotes !== dupNotes) {
		notes = `${keep.notes}\n\n${dup.notes}`;
	}

	return {
		action: "merge_and_delete",
		fromRepoId: dup.repoId,
		toRepoId: keepRepoId,
		update: {
			notes,
			devPorts: mergeDevPorts(keep.devPorts, dup.devPorts),
			primaryUrl: keep.primaryUrl ?? dup.primaryUrl,
			isPinned: keep.isPinned || dup.isPinned,
			isArchived: keep.isArchived && dup.isArchived,
		},
	};
}

function localCandidateUrls(local: LocalRepoInfo, ghMatch?: GitHubRepo): Set<string> {
	const urls = new Set<string>();
	if (local.remote_url?.trim()) urls.add(normalizeGitUrl(local.remote_url));
	if (ghMatch) {
		if (ghMatch.html_url?.trim()) urls.add(normalizeGitUrl(ghMatch.html_url));
		if (ghMatch.clone_url?.trim()) urls.add(normalizeGitUrl(ghMatch.clone_url));
		if (ghMatch.ssh_url?.trim()) urls.add(normalizeGitUrl(ghMatch.ssh_url));
	}
	return urls;
}

function setsIntersect(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
	for (const val of a) {
		if (b.has(val)) return true;
	}
	return false;
}

/**
 * Matches a scanned local repo to an existing SQLite repository row:
 * 1. Exact normalized path key match (handles Windows casing/slash drift).
 * 2. Orphaned local row whose path disappeared from disk but has the same remote URL (folder rename).
 * 3. GitHub-only row (`localPath === null`) with the same remote/GitHub URL (fresh local clone).
 */
export function matchLocalRepoToExisting(
	local: LocalRepoInfo,
	ghMatch: GitHubRepo | undefined,
	existingRepos: readonly RepoRecord[],
	scannedPathKeys: ReadonlySet<string>,
	claimedIds: ReadonlySet<number>,
): RepoRecord | undefined {
	const localKey = normalizeLocalPathKey(local.path);

	for (const row of existingRepos) {
		if (claimedIds.has(row.id) || !row.localPath) continue;
		if (normalizeLocalPathKey(row.localPath) === localKey) {
			return row;
		}
	}

	const candidateUrls = localCandidateUrls(local, ghMatch);
	if (candidateUrls.size === 0) return undefined;

	for (const row of existingRepos) {
		if (claimedIds.has(row.id) || !row.localPath) continue;
		if (scannedPathKeys.has(normalizeLocalPathKey(row.localPath))) continue;
		if (setsIntersect(candidateUrls, repoNormalizedUrls(row))) {
			return row;
		}
	}

	for (const row of existingRepos) {
		if (claimedIds.has(row.id) || row.localPath !== null) continue;
		if (setsIntersect(candidateUrls, repoNormalizedUrls(row))) {
			return row;
		}
	}

	return undefined;
}

export function planStaleLocalReconciliation(
	existingRepos: readonly RepoRecord[],
	claimedIds: ReadonlySet<number>,
	scannedPathKeys: ReadonlySet<string>,
	githubUrlKeys: ReadonlySet<string>,
	hasGithubResults: boolean,
): StaleLocalPlan {
	const detachLocalPathIds: number[] = [];
	const deleteIds: number[] = [];

	for (const row of existingRepos) {
		if (claimedIds.has(row.id) || !row.localPath) continue;
		if (scannedPathKeys.has(normalizeLocalPathKey(row.localPath))) continue;

		const ghUrl = row.githubUrl?.trim() ?? "";
		const existsOnGithub =
			ghUrl.length > 0 && (!hasGithubResults || githubUrlKeys.has(normalizeGitUrl(ghUrl)));

		if (existsOnGithub) {
			detachLocalPathIds.push(row.id);
		} else {
			deleteIds.push(row.id);
		}
	}

	return { detachLocalPathIds, deleteIds };
}
