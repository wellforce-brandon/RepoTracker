import type { Env } from "./types";

export function normalizeRepoKey(raw: string): string {
	const trimmed = raw.trim().replace(/\\/g, "/");
	const lower = trimmed.toLowerCase().replace(/\/+$/, "");
	return lower.endsWith(".git") ? lower.slice(0, -4).replace(/\/+$/, "") : lower;
}

export function resolveCanonicalRepoKey(
	repoKey: string,
	aliasMap: ReadonlyMap<string, string>,
): string {
	let current = normalizeRepoKey(repoKey);
	if (aliasMap.size === 0) return current;
	for (let hops = 0; hops < 8; hops++) {
		const next = aliasMap.get(current);
		if (!next || next === current) break;
		current = next;
	}
	return current;
}

export async function loadRepoAliasMap(env: Env): Promise<Map<string, string>> {
	const map = new Map<string, string>();

	// Optional static/env aliases JSON: { "github.com/old/repo": "github.com/new/repo" }
	if (env.REPO_ALIASES_JSON?.trim()) {
		try {
			const parsed = JSON.parse(env.REPO_ALIASES_JSON) as Record<string, unknown>;
			if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
				for (const [k, v] of Object.entries(parsed)) {
					if (typeof v !== "string") continue;
					const from = normalizeRepoKey(k);
					const to = normalizeRepoKey(v);
					if (from && to && from !== to) {
						map.set(from, to);
					}
				}
			}
		} catch {
			// Ignore malformed env JSON rather than breaking read paths
		}
	}

	// D1-persisted aliases (auto-populated from GitHub GraphQL redirects or manual admin config)
	try {
		const rows = await env.DB.prepare("SELECT alias_key, canonical_key FROM repo_aliases").all<{
			alias_key: string;
			canonical_key: string;
		}>();
		for (const row of rows.results) {
			const from = normalizeRepoKey(row.alias_key);
			const to = normalizeRepoKey(row.canonical_key);
			if (from && to && from !== to) {
				map.set(from, to);
			}
		}
	} catch {
		// Gracefully ignore if migration 0009 is not applied yet
	}

	return map;
}

export async function recordRepoAlias(
	db: D1Database,
	aliasKey: string,
	canonicalKey: string,
	source: string,
	nowSecs: number,
): Promise<void> {
	const from = normalizeRepoKey(aliasKey);
	const to = normalizeRepoKey(canonicalKey);
	if (!from || !to || from === to) return;
	try {
		await db
			.prepare(
				`INSERT INTO repo_aliases (alias_key, canonical_key, source, updated_at)
         VALUES (?1, ?2, ?3, CAST(?4 AS INTEGER))
         ON CONFLICT(alias_key) DO UPDATE SET
           canonical_key = excluded.canonical_key,
           source = excluded.source,
           updated_at = excluded.updated_at`,
			)
			.bind(from, to, source, nowSecs)
			.run();
	} catch {
		// Gracefully ignore if migration 0009 is not applied yet
	}
}
