import { clampLimit, decodeOffsetCursor, encodeOffsetCursor, toInt } from "./db";
import { isPinnedRepoKey, loadPinnedSet } from "./pins";
import { isBotPrAuthor } from "./plan_status";
import type { Env } from "./types";

export async function queryPullRequests(
	env: Env,
	filters: {
		repo_key?: string;
		failing_only?: boolean;
		pinned_only?: boolean;
		include_bots?: boolean;
		group_bots?: boolean;
		limit?: number;
		cursor?: string;
	},
) {
	const limit = clampLimit(filters.limit, 25, 100);
	const offset = decodeOffsetCursor(filters.cursor);
	const nowSecs = Math.floor(Date.now() / 1000);
	const pinnedSet = await loadPinnedSet(env.DB);
	const includeBots = filters.include_bots !== false;
	const groupBots = filters.group_bots === true;

	const where: string[] = [];
	const binds: unknown[] = [];
	if (filters.repo_key) {
		binds.push(filters.repo_key);
		where.push(`repo_key = ?${binds.length}`);
	}
	if (filters.failing_only === true) {
		where.push("checks_state IN ('failure', 'error')");
	}
	const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

	const rows = await env.DB.prepare(
		`SELECT * FROM pull_requests ${whereSql}
     ORDER BY updated_at ASC`,
	)
		.bind(...binds)
		.all<Record<string, unknown>>();

	const allMapped = rows.results
		.map((pr) => {
			const updatedAt = toInt(pr.updated_at);
			const repoKey = String(pr.repo_key ?? "");
			const author = String(pr.author ?? "");
			const isBot = isBotPrAuthor(author);
			return {
				repo_key: repoKey,
				pr_number: toInt(pr.pr_number),
				title: String(pr.title ?? ""),
				author,
				is_bot: isBot,
				draft: toInt(pr.draft) === 1,
				review_state: String(pr.review_state ?? "pending"),
				checks_state: String(pr.checks_state ?? "unknown"),
				created_at: toInt(pr.created_at),
				updated_at: updatedAt,
				age_secs: Math.max(0, nowSecs - updatedAt),
				url: String(pr.url ?? ""),
				pinned: isPinnedRepoKey(pinnedSet, repoKey),
			};
		})
		.filter((pr) => (filters.pinned_only === true ? pr.pinned : true));

	const byAuthor: Record<string, number> = {};
	const byRepo: Record<string, number> = {};
	let botCount = 0;
	let humanCount = 0;
	for (const pr of allMapped) {
		if (pr.is_bot) {
			botCount += 1;
			byAuthor[pr.author] = (byAuthor[pr.author] ?? 0) + 1;
			byRepo[pr.repo_key] = (byRepo[pr.repo_key] ?? 0) + 1;
		} else {
			humanCount += 1;
		}
	}

	const filtered = !includeBots || groupBots ? allMapped.filter((pr) => !pr.is_bot) : allMapped;
	const slice = filtered.slice(offset, offset + limit);
	const hasMore = offset + limit < filtered.length;
	return {
		pull_requests: slice,
		human_count: humanCount,
		bot_count: botCount,
		bot_summary: {
			total: botCount,
			by_author: byAuthor,
			by_repo: byRepo,
		},
		next_cursor: hasMore ? encodeOffsetCursor(offset + limit) : null,
	};
}
