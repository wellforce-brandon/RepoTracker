import { clampLimit, parseRepoStateJson, toInt } from "./db";
import { loadRepoAliasMap, resolveCanonicalRepoKey } from "./repo_identity";
import type { Env, PlanEntry, PlanStatus, RepoState } from "./types";

export {
	handleSetPlanTags,
	markPlanReviewed,
	setPlanStatusOverride,
	setPlanTags,
} from "./plan_tags_writes";

export type TagSource = "frontmatter" | "manual" | "ai" | "keyword";

export interface StoredPlanTagRow {
	plan_key: string;
	repo_key: string;
	path: string;
	tag_slug: string;
	source: TagSource;
	confidence: number | null;
	model: string | null;
	content_hash: string | null;
	updated_at: number;
}

export interface PlanReviewStateRow {
	plan_key: string;
	repo_key: string;
	path: string;
	last_reviewed_hash: string | null;
	reviewed_at: number | null;
	reviewed_by_model: string | null;
	status_override: string | null;
	status_source: string | null;
	status_updated_at: number | null;
	manual_tags_cleared: number;
	updated_at: number;
}

export interface PlanTagMaps {
	byPlanKey: Map<string, StoredPlanTagRow[]>;
	reviewByPlanKey: Map<string, PlanReviewStateRow>;
}

export function normalizeTagSlug(raw: string): string {
	return raw
		.trim()
		.toLowerCase()
		.replace(/[&_/\s]+/g, "-")
		.replace(/[^a-z0-9-]/g, "")
		.replace(/-+/g, "-")
		.replace(/^-|-$/g, "")
		.slice(0, 48);
}

export function buildPlanTagKey(
	canonicalRepoKey: string,
	path: string,
	planId?: string | null,
): string {
	const cleanId = planId?.trim().toLowerCase();
	if (cleanId) return `${canonicalRepoKey.trim().toLowerCase()}::id::${cleanId}`;
	return `${canonicalRepoKey.trim().toLowerCase()}::${path.replace(/\\/g, "/").trim().toLowerCase()}`;
}

export async function loadPlanTagMaps(db: D1Database): Promise<PlanTagMaps> {
	const byPlanKey = new Map<string, StoredPlanTagRow[]>();
	const reviewByPlanKey = new Map<string, PlanReviewStateRow>();
	try {
		const [tagRows, reviewRows] = await Promise.all([
			db.prepare("SELECT * FROM plan_tags").all<Record<string, unknown>>(),
			db.prepare("SELECT * FROM plan_review_state").all<Record<string, unknown>>(),
		]);
		for (const r of tagRows.results) {
			const pk = String(r.plan_key ?? "");
			if (!pk) continue;
			const list = byPlanKey.get(pk) ?? [];
			list.push({
				plan_key: pk,
				repo_key: String(r.repo_key ?? ""),
				path: String(r.path ?? ""),
				tag_slug: String(r.tag_slug ?? ""),
				source: (String(r.source ?? "keyword") as TagSource) || "keyword",
				confidence: typeof r.confidence === "number" ? r.confidence : null,
				model: r.model ? String(r.model) : null,
				content_hash: r.content_hash ? String(r.content_hash) : null,
				updated_at: toInt(r.updated_at),
			});
			byPlanKey.set(pk, list);
		}
		for (const r of reviewRows.results) {
			const pk = String(r.plan_key ?? "");
			if (!pk) continue;
			reviewByPlanKey.set(pk, {
				plan_key: pk,
				repo_key: String(r.repo_key ?? ""),
				path: String(r.path ?? ""),
				last_reviewed_hash: r.last_reviewed_hash ? String(r.last_reviewed_hash) : null,
				reviewed_at: r.reviewed_at != null ? toInt(r.reviewed_at) : null,
				reviewed_by_model: r.reviewed_by_model ? String(r.reviewed_by_model) : null,
				status_override: r.status_override ? String(r.status_override) : null,
				status_source: r.status_source ? String(r.status_source) : null,
				status_updated_at: r.status_updated_at != null ? toInt(r.status_updated_at) : null,
				manual_tags_cleared: toInt(r.manual_tags_cleared),
				updated_at: toInt(r.updated_at),
			});
		}
	} catch {
		// Gracefully degrade before migration 0011 is applied
	}
	return { byPlanKey, reviewByPlanKey };
}

export function resolveEffectivePlanTags(
	plan: PlanEntry,
	planKey: string,
	maps: PlanTagMaps,
): {
	tags: string[];
	tag_source: TagSource | "none";
	needs_review: boolean;
	status_override: PlanStatus | null;
} {
	const stored = maps.byPlanKey.get(planKey) ?? [];
	const review = maps.reviewByPlanKey.get(planKey);

	// Precedence: frontmatter > manual > AI > keyword
	const fm = (plan.frontmatter_tags ?? []).map(normalizeTagSlug).filter(Boolean);
	const manual =
		review?.manual_tags_cleared === 1
			? []
			: stored.filter((t) => t.source === "manual").map((t) => t.tag_slug);
	const ai = stored.filter((t) => t.source === "ai").map((t) => t.tag_slug);
	const keyword = (plan.keyword_tags ?? []).map(normalizeTagSlug).filter(Boolean);

	let tags: string[] = [];
	let tagSource: TagSource | "none" = "none";
	if (fm.length > 0) {
		tags = Array.from(new Set(fm));
		tagSource = "frontmatter";
	} else if (manual.length > 0) {
		tags = Array.from(new Set(manual));
		tagSource = "manual";
	} else if (ai.length > 0) {
		tags = Array.from(new Set(ai));
		tagSource = "ai";
	} else if (keyword.length > 0) {
		tags = Array.from(new Set(keyword));
		tagSource = "keyword";
	}

	const hash = plan.content_hash?.trim() || null;
	const hasText = Boolean(plan.title || plan.excerpt);
	const needsReview =
		!plan.is_handoff &&
		hasText &&
		fm.length === 0 &&
		manual.length === 0 &&
		(hash !== null ? review?.last_reviewed_hash !== hash : review?.reviewed_at == null);

	const validOverrides = new Set([
		"active",
		"done",
		"dropped",
		"parked",
		"superseded",
		"reference",
	]);
	const statusOverride =
		!plan.frontmatter_status &&
		review?.status_override &&
		validOverrides.has(review.status_override)
			? (review.status_override as PlanStatus)
			: null;

	return {
		tags,
		tag_source: tagSource,
		needs_review: needsReview,
		status_override: statusOverride,
	};
}

interface PlanIndexEntry {
	plan_key: string;
	canonical_repo_key: string;
	repo_name: string;
	plan: PlanEntry;
	repo: RepoState;
}

export async function loadCanonicalPlansIndex(env: Env): Promise<PlanIndexEntry[]> {
	const aliasMap = await loadRepoAliasMap(env);
	const rows = await env.DB.prepare(
		"SELECT repo_key, name, scanned_at, state_json FROM latest_repo_state ORDER BY scanned_at DESC",
	).all<{ repo_key: string; name: string; scanned_at: unknown; state_json: string }>();

	const byPlanKey = new Map<string, PlanIndexEntry>();
	for (const row of rows.results) {
		const state = parseRepoStateJson(row.state_json);
		if (!state) continue;
		const canonical = resolveCanonicalRepoKey(row.repo_key, aliasMap);
		for (const plan of state.plans ?? []) {
			const pk = buildPlanTagKey(canonical, plan.path, plan.plan_id);
			const existing = byPlanKey.get(pk);
			if (!existing || plan.modified_at > existing.plan.modified_at) {
				byPlanKey.set(pk, {
					plan_key: pk,
					canonical_repo_key: canonical,
					repo_name: row.name,
					plan,
					repo: state,
				});
			}
		}
	}
	return Array.from(byPlanKey.values());
}

export async function listPlansNeedingReview(
	env: Env,
	filters: { repo_key?: string; limit?: number } = {},
) {
	const limit = clampLimit(filters.limit, 25, 100);
	const [aliasMap, maps, allPlans] = await Promise.all([
		loadRepoAliasMap(env),
		loadPlanTagMaps(env.DB),
		loadCanonicalPlansIndex(env),
	]);
	const targetRepo = filters.repo_key
		? resolveCanonicalRepoKey(filters.repo_key, aliasMap)
		: undefined;

	const items = allPlans
		.filter((entry) => {
			if (targetRepo && entry.canonical_repo_key !== targetRepo) return false;
			if (entry.repo.prep_summary?.counts_only || entry.repo.prep_summary?.local_only) return false;
			const resolved = resolveEffectivePlanTags(entry.plan, entry.plan_key, maps);
			return resolved.needs_review;
		})
		.map((entry) => {
			const resolved = resolveEffectivePlanTags(entry.plan, entry.plan_key, maps);
			const review = maps.reviewByPlanKey.get(entry.plan_key);
			return {
				plan_key: entry.plan_key,
				repo_key: entry.canonical_repo_key,
				repo_name: entry.repo_name,
				path: entry.plan.path.replace(/\\/g, "/"),
				title: entry.plan.title,
				content_hash: entry.plan.content_hash ?? null,
				last_reviewed_hash: review?.last_reviewed_hash ?? null,
				modified_at: entry.plan.modified_at,
				open_tasks: entry.plan.open_tasks,
				done_tasks: entry.plan.done_tasks,
				current_tags: resolved.tags,
				tag_source: resolved.tag_source,
			};
		})
		.sort((a, b) => b.modified_at - a.modified_at);

	return {
		total_needing_review: items.length,
		items: items.slice(0, limit),
	};
}

export async function getPlanForReview(env: Env, repoKey: string, relPath: string) {
	const [aliasMap, maps, allPlans, tagsRes] = await Promise.all([
		loadRepoAliasMap(env),
		loadPlanTagMaps(env.DB),
		loadCanonicalPlansIndex(env),
		env.DB.prepare(
			"SELECT tag_slug, label, kind, parent_slug FROM tags ORDER BY kind, tag_slug",
		).all<Record<string, unknown>>(),
	]);
	const canonical = resolveCanonicalRepoKey(repoKey, aliasMap);
	const normPath = relPath.replace(/\\/g, "/").trim().toLowerCase();
	const found = allPlans.find(
		(p) =>
			p.canonical_repo_key === canonical &&
			p.plan.path.replace(/\\/g, "/").trim().toLowerCase() === normPath,
	);
	if (!found) return null;
	if (found.repo.prep_summary?.counts_only || found.repo.prep_summary?.local_only) {
		return {
			restricted: true,
			reason: "This repository is configured as counts_only or local_only; plan text is omitted.",
			repo_key: canonical,
			path: found.plan.path.replace(/\\/g, "/"),
		};
	}

	const resolved = resolveEffectivePlanTags(found.plan, found.plan_key, maps);
	const review = maps.reviewByPlanKey.get(found.plan_key);
	return {
		plan_key: found.plan_key,
		repo_key: canonical,
		repo_name: found.repo_name,
		path: found.plan.path.replace(/\\/g, "/"),
		plan_id: found.plan.plan_id ?? null,
		title: found.plan.title,
		content_hash: found.plan.content_hash ?? null,
		last_reviewed_hash: review?.last_reviewed_hash ?? null,
		modified_at: found.plan.modified_at,
		frontmatter_status: found.plan.frontmatter_status ?? null,
		open_tasks: found.plan.open_tasks,
		done_tasks: found.plan.done_tasks,
		phases: (found.plan.phases ?? []).map((ph) => ({
			id: ph.id,
			label: ph.label,
			title: ph.title,
			heading_status: ph.heading_status ?? null,
		})),
		excerpt: found.plan.excerpt ?? null,
		current_tags: resolved.tags,
		tag_source: resolved.tag_source,
		available_tags: tagsRes.results.map((t) => ({
			tag_slug: String(t.tag_slug ?? ""),
			label: String(t.label ?? ""),
			kind: String(t.kind ?? "category"),
			parent_slug: t.parent_slug ? String(t.parent_slug) : null,
		})),
	};
}
