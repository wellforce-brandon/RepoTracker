export const PINNED_REPOS_STORAGE_KEY = "repotracker:pinnedRepos";

export interface PinnableRepo {
	repoKey?: string | null;
	githubUrl?: string | null;
	name: string;
}

export function normalizeGithubUrlToKey(rawUrl: string | null | undefined): string | null {
	if (!rawUrl) return null;
	const trimmed = rawUrl.trim();
	if (!trimmed) return null;
	try {
		const url = new URL(trimmed);
		const host = url.hostname.toLowerCase();
		const path = url.pathname
			.replace(/^\/+/, "")
			.replace(/\/+$/, "")
			.replace(/\.git$/i, "");
		if (!host || !path) return null;
		return `${host}/${path.toLowerCase()}`;
	} catch {
		return null;
	}
}

export function getRepoPinKey(repo: PinnableRepo): string {
	const explicit = repo.repoKey?.trim().toLowerCase();
	if (explicit) return explicit;
	const fromUrl = normalizeGithubUrlToKey(repo.githubUrl);
	if (fromUrl) return fromUrl;
	return `name:${repo.name.trim().toLowerCase()}`;
}

export function parsePinnedReposJson(raw: string | null | undefined): string[] {
	if (!raw) return [];
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		const seen = new Set<string>();
		const out: string[] = [];
		for (const item of parsed) {
			if (typeof item !== "string") continue;
			const clean = item.trim().toLowerCase();
			if (!clean || seen.has(clean)) continue;
			seen.add(clean);
			out.push(clean);
		}
		return out;
	} catch {
		return [];
	}
}

export function togglePinnedKey(current: readonly string[], rawKey: string): string[] {
	const key = rawKey.trim().toLowerCase();
	if (!key) return [...current];
	if (current.includes(key)) {
		return current.filter((item) => item !== key);
	}
	return [...current, key];
}

export function partitionPinned<T>(items: readonly T[], isPinnedFn: (item: T) => boolean): T[] {
	const pinned: T[] = [];
	const rest: T[] = [];
	for (const item of items) {
		if (isPinnedFn(item)) pinned.push(item);
		else rest.push(item);
	}
	return [...pinned, ...rest];
}
