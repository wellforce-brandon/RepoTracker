import { toInt } from "./db";
import { DomainError } from "./enrollment";
import type { Env } from "./types";

export interface PinnedRepoEntry {
	repo_key: string;
	pinned_at: number;
	pinned_by: string;
}

const MAX_KEYS_PER_CALL = 100;
const MAX_KEY_LENGTH = 300;

function hasControlChar(value: string): boolean {
	for (let i = 0; i < value.length; i++) {
		const code = value.charCodeAt(i);
		if (code < 0x20 || code === 0x7f) return true;
	}
	return false;
}

export function normalizePinKey(raw: string): string {
	const clean = raw.trim().toLowerCase();
	if (!clean || clean.length > MAX_KEY_LENGTH || hasControlChar(clean)) {
		throw new DomainError(
			400,
			"invalid_arguments",
			"repo_key must be a non-empty string (max 300 chars, no control characters).",
		);
	}
	return clean;
}

export function normalizePinKeys(rawKeys: string[]): string[] {
	if (!Array.isArray(rawKeys) || rawKeys.length === 0) {
		throw new DomainError(
			400,
			"invalid_arguments",
			"Provide at least one repo_key to pin or unpin.",
		);
	}
	if (rawKeys.length > MAX_KEYS_PER_CALL) {
		throw new DomainError(
			400,
			"invalid_arguments",
			`Cannot update more than ${MAX_KEYS_PER_CALL} repo_keys in a single call.`,
		);
	}
	const seen = new Set<string>();
	const out: string[] = [];
	for (const item of rawKeys) {
		if (typeof item !== "string") {
			throw new DomainError(400, "invalid_arguments", "repo_key entries must be strings.");
		}
		const key = normalizePinKey(item);
		if (!seen.has(key)) {
			seen.add(key);
			out.push(key);
		}
	}
	return out;
}

export function isPinnedRepoKey(pinnedSet: ReadonlySet<string>, repoKey: string): boolean {
	if (pinnedSet.size === 0) return false;
	return pinnedSet.has(repoKey.trim().toLowerCase());
}

export async function loadPinnedSet(db: D1Database): Promise<Set<string>> {
	try {
		const rows = await db.prepare("SELECT repo_key FROM pinned_repos").all<{ repo_key: string }>();
		const out = new Set<string>();
		for (const row of rows.results) {
			if (typeof row.repo_key === "string" && row.repo_key.trim().length > 0) {
				out.add(row.repo_key.trim().toLowerCase());
			}
		}
		return out;
	} catch {
		return new Set<string>();
	}
}

export async function listPinnedRepos(
	env: Env,
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<{
	pinned_repos: PinnedRepoEntry[];
	repo_keys: string[];
	count: number;
	server_time: number;
}> {
	const rows = await env.DB.prepare(
		`SELECT repo_key, pinned_at, pinned_by
     FROM pinned_repos
     ORDER BY pinned_at DESC, repo_key ASC`,
	).all<{ repo_key: string; pinned_at: unknown; pinned_by: string }>();

	const pinnedRepos: PinnedRepoEntry[] = rows.results.map((r) => ({
		repo_key: String(r.repo_key ?? "").toLowerCase(),
		pinned_at: toInt(r.pinned_at),
		pinned_by: String(r.pinned_by ?? "unknown"),
	}));

	return {
		pinned_repos: pinnedRepos,
		repo_keys: pinnedRepos.map((r) => r.repo_key),
		count: pinnedRepos.length,
		server_time: nowSecs,
	};
}

export async function pinRepos(
	env: Env,
	rawKeys: string[],
	pinnedBy: string,
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<{ pinned: string[]; count: number; total_pinned: number }> {
	const normalized = normalizePinKeys(rawKeys);
	const stmts = normalized.map((repoKey) =>
		env.DB.prepare(
			`INSERT INTO pinned_repos (repo_key, pinned_at, pinned_by)
       VALUES (?1, CAST(?2 AS INTEGER), ?3)
       ON CONFLICT(repo_key) DO UPDATE SET
         pinned_at = CAST(?2 AS INTEGER),
         pinned_by = ?3`,
		).bind(repoKey, nowSecs, pinnedBy),
	);
	await env.DB.batch(stmts);

	const totalRow = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM pinned_repos").first<{
		cnt: unknown;
	}>();
	return {
		pinned: normalized,
		count: normalized.length,
		total_pinned: toInt(totalRow?.cnt),
	};
}

export async function unpinRepos(
	env: Env,
	rawKeys: string[],
): Promise<{ unpinned: string[]; removed_count: number; total_pinned: number }> {
	const normalized = normalizePinKeys(rawKeys);
	const stmts = normalized.map((repoKey) =>
		env.DB.prepare("DELETE FROM pinned_repos WHERE repo_key = ?1").bind(repoKey),
	);
	const results = await env.DB.batch(stmts);
	let removedCount = 0;
	for (const r of results) {
		removedCount += toInt(r.meta.changes);
	}

	const totalRow = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM pinned_repos").first<{
		cnt: unknown;
	}>();
	return {
		unpinned: normalized,
		removed_count: removedCount,
		total_pinned: toInt(totalRow?.cnt),
	};
}
