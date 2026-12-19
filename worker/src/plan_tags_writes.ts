import type { Context } from "hono";
import { authenticateRead } from "./auth";
import {
	buildPlanTagKey,
	loadCanonicalPlansIndex,
	loadPlanTagMaps,
	normalizeTagSlug,
} from "./plan_tags";
import { loadRepoAliasMap, resolveCanonicalRepoKey } from "./repo_identity";
import type { Env } from "./types";

export async function setPlanTags(
	env: Env,
	input: {
		repo_key: string;
		path: string;
		plan_id?: string | null;
		tags: string[];
		source: "manual" | "ai";
		model?: string;
		confidence?: number;
		content_hash?: string;
		clear_manual?: boolean;
		proposals?: Array<{
			label: string;
			kind?: "category" | "subtopic";
			parent_slug?: string;
			reason?: string;
		}>;
	},
	nowSecs = Math.floor(Date.now() / 1000),
) {
	const [aliasMap, maps, allPlans, existingTags] = await Promise.all([
		loadRepoAliasMap(env),
		loadPlanTagMaps(env.DB),
		loadCanonicalPlansIndex(env),
		env.DB.prepare("SELECT tag_slug FROM tags").all<{ tag_slug: string }>(),
	]);
	const canonical = resolveCanonicalRepoKey(input.repo_key, aliasMap);
	const normPath = input.path.replace(/\\/g, "/").trim();
	const found = allPlans.find(
		(p) =>
			p.canonical_repo_key === canonical &&
			p.plan.path.replace(/\\/g, "/").trim().toLowerCase() === normPath.toLowerCase(),
	);
	const planKey = buildPlanTagKey(canonical, normPath, input.plan_id ?? found?.plan.plan_id);

	const liveHash = found?.plan.content_hash ?? null;
	if (input.source === "ai" && input.content_hash && liveHash && input.content_hash !== liveHash) {
		return {
			updated: false,
			ignored_reason: "stale_hash",
			expected_hash: liveHash,
			received_hash: input.content_hash,
		};
	}

	const knownSlugs = new Set(existingTags.results.map((r) => r.tag_slug));
	const acceptedTags: string[] = [];
	const unknownProposals: Array<{
		slug: string;
		label: string;
		kind: "category" | "subtopic";
		parent_slug?: string;
		reason?: string;
	}> = [];

	for (const raw of input.tags) {
		const slug = normalizeTagSlug(raw);
		if (!slug) continue;
		if (knownSlugs.has(slug)) {
			if (!acceptedTags.includes(slug)) acceptedTags.push(slug);
		} else {
			unknownProposals.push({
				slug,
				label: raw.trim().slice(0, 64) || slug,
				kind: "subtopic",
				reason: "Proposed during plan tagging",
			});
		}
	}
	for (const prop of input.proposals ?? []) {
		const slug = normalizeTagSlug(prop.label);
		if (!slug || knownSlugs.has(slug)) continue;
		if (!unknownProposals.some((u) => u.slug === slug)) {
			unknownProposals.push({
				slug,
				label: prop.label.trim().slice(0, 64) || slug,
				kind: prop.kind === "category" ? "category" : "subtopic",
				parent_slug: prop.parent_slug ? normalizeTagSlug(prop.parent_slug) : undefined,
				reason: prop.reason?.trim().slice(0, 240),
			});
		}
	}

	const stmts: D1PreparedStatement[] = [];
	if (input.clear_manual) {
		stmts.push(
			env.DB.prepare("DELETE FROM plan_tags WHERE plan_key = ?1 AND source = 'manual'").bind(
				planKey,
			),
			env.DB.prepare(
				`INSERT INTO plan_review_state (plan_key, repo_key, path, manual_tags_cleared, updated_at)
         VALUES (?1, ?2, ?3, 1, CAST(?4 AS INTEGER))
         ON CONFLICT(plan_key) DO UPDATE SET manual_tags_cleared = 1, updated_at = excluded.updated_at`,
			).bind(planKey, canonical, normPath, nowSecs),
		);
	} else {
		stmts.push(
			env.DB.prepare("DELETE FROM plan_tags WHERE plan_key = ?1 AND source = ?2").bind(
				planKey,
				input.source,
			),
		);
		for (const slug of acceptedTags) {
			stmts.push(
				env.DB.prepare(
					`INSERT INTO plan_tags (plan_key, repo_key, path, tag_slug, source, confidence, model, content_hash, updated_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, CAST(?9 AS INTEGER))`,
				).bind(
					planKey,
					canonical,
					normPath,
					slug,
					input.source,
					input.confidence ?? null,
					input.model ?? null,
					input.content_hash ?? liveHash,
					nowSecs,
				),
			);
		}
		if (input.source === "manual") {
			stmts.push(
				env.DB.prepare(
					`INSERT INTO plan_review_state (plan_key, repo_key, path, manual_tags_cleared, updated_at)
           VALUES (?1, ?2, ?3, 0, CAST(?4 AS INTEGER))
           ON CONFLICT(plan_key) DO UPDATE SET manual_tags_cleared = 0, updated_at = excluded.updated_at`,
				).bind(planKey, canonical, normPath, nowSecs),
			);
		} else {
			stmts.push(
				env.DB.prepare(
					`INSERT INTO plan_review_state (plan_key, repo_key, path, last_reviewed_hash, reviewed_at, reviewed_by_model, updated_at)
           VALUES (?1, ?2, ?3, ?4, CAST(?5 AS INTEGER), ?6, CAST(?5 AS INTEGER))
           ON CONFLICT(plan_key) DO UPDATE SET
             last_reviewed_hash = COALESCE(excluded.last_reviewed_hash, plan_review_state.last_reviewed_hash),
             reviewed_at = excluded.reviewed_at,
             reviewed_by_model = COALESCE(excluded.reviewed_by_model, plan_review_state.reviewed_by_model),
             updated_at = excluded.updated_at`,
				).bind(
					planKey,
					canonical,
					normPath,
					input.content_hash ?? liveHash,
					nowSecs,
					input.model ?? null,
				),
			);
		}
	}

	for (const prop of unknownProposals) {
		const id = `prop_${prop.slug}`;
		stmts.push(
			env.DB.prepare(
				`INSERT INTO tag_proposals (proposal_id, normalized_slug, label, kind, parent_slug, reason, proposed_by_model, plan_count, status, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 1, 'pending', CAST(?8 AS INTEGER), CAST(?8 AS INTEGER))
         ON CONFLICT(normalized_slug) DO UPDATE SET
           plan_count = tag_proposals.plan_count + 1,
           reason = COALESCE(excluded.reason, tag_proposals.reason),
           proposed_by_model = COALESCE(excluded.proposed_by_model, tag_proposals.proposed_by_model),
           updated_at = excluded.updated_at`,
			).bind(
				id,
				prop.slug,
				prop.label,
				prop.kind,
				prop.parent_slug ?? null,
				prop.reason ?? null,
				input.model ?? null,
				nowSecs,
			),
		);
	}

	await env.DB.batch(stmts);

	const existingManual =
		input.source === "ai" &&
		maps.reviewByPlanKey.get(planKey)?.manual_tags_cleared !== 1 &&
		(maps.byPlanKey.get(planKey) ?? []).some((t) => t.source === "manual");

	return {
		updated: true,
		plan_key: planKey,
		repo_key: canonical,
		path: normPath,
		source: input.source,
		accepted_tags: acceptedTags,
		queued_proposals: unknownProposals.map((p) => p.slug),
		manual_precedence_active: existingManual,
	};
}

export async function setPlanStatusOverride(
	env: Env,
	input: {
		repo_key: string;
		path: string;
		plan_id?: string | null;
		status: string;
		source?: "manual" | "ai";
		model?: string;
		content_hash?: string;
	},
	nowSecs = Math.floor(Date.now() / 1000),
) {
	const allowed = new Set(["active", "done", "dropped", "parked", "superseded", "reference"]);
	const normStatus = input.status.trim().toLowerCase();
	if (!allowed.has(normStatus)) {
		throw new Error(`Invalid status '${input.status}'.`);
	}
	const [aliasMap, allPlans] = await Promise.all([
		loadRepoAliasMap(env),
		loadCanonicalPlansIndex(env),
	]);
	const canonical = resolveCanonicalRepoKey(input.repo_key, aliasMap);
	const normPath = input.path.replace(/\\/g, "/").trim();
	const found = allPlans.find(
		(p) =>
			p.canonical_repo_key === canonical &&
			p.plan.path.replace(/\\/g, "/").trim().toLowerCase() === normPath.toLowerCase(),
	);
	const liveHash = found?.plan.content_hash ?? null;
	const source = input.source === "manual" ? "manual" : "ai";
	if (source === "ai" && input.content_hash && liveHash && input.content_hash !== liveHash) {
		return { updated: false, ignored_reason: "stale_hash", expected_hash: liveHash };
	}
	const planKey = buildPlanTagKey(canonical, normPath, input.plan_id ?? found?.plan.plan_id);
	await env.DB.prepare(
		`INSERT INTO plan_review_state (plan_key, repo_key, path, status_override, status_source, status_updated_at, last_reviewed_hash, reviewed_at, reviewed_by_model, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, CAST(?6 AS INTEGER), ?7, CAST(?6 AS INTEGER), ?8, CAST(?6 AS INTEGER))
     ON CONFLICT(plan_key) DO UPDATE SET
       status_override = excluded.status_override,
       status_source = excluded.status_source,
       status_updated_at = excluded.status_updated_at,
       last_reviewed_hash = COALESCE(excluded.last_reviewed_hash, plan_review_state.last_reviewed_hash),
       reviewed_at = excluded.reviewed_at,
       reviewed_by_model = COALESCE(excluded.reviewed_by_model, plan_review_state.reviewed_by_model),
       updated_at = excluded.updated_at`,
	)
		.bind(
			planKey,
			canonical,
			normPath,
			normStatus,
			source,
			nowSecs,
			input.content_hash ?? liveHash,
			input.model ?? null,
		)
		.run();
	return { updated: true, plan_key: planKey, status: normStatus, source };
}

export async function markPlanReviewed(
	env: Env,
	input: {
		repo_key: string;
		path: string;
		plan_id?: string | null;
		content_hash?: string;
		model?: string;
	},
	nowSecs = Math.floor(Date.now() / 1000),
) {
	const [aliasMap, allPlans] = await Promise.all([
		loadRepoAliasMap(env),
		loadCanonicalPlansIndex(env),
	]);
	const canonical = resolveCanonicalRepoKey(input.repo_key, aliasMap);
	const normPath = input.path.replace(/\\/g, "/").trim();
	const found = allPlans.find(
		(p) =>
			p.canonical_repo_key === canonical &&
			p.plan.path.replace(/\\/g, "/").trim().toLowerCase() === normPath.toLowerCase(),
	);
	const planKey = buildPlanTagKey(canonical, normPath, input.plan_id ?? found?.plan.plan_id);
	const hash = input.content_hash ?? found?.plan.content_hash ?? null;
	await env.DB.prepare(
		`INSERT INTO plan_review_state (plan_key, repo_key, path, last_reviewed_hash, reviewed_at, reviewed_by_model, updated_at)
     VALUES (?1, ?2, ?3, ?4, CAST(?5 AS INTEGER), ?6, CAST(?5 AS INTEGER))
     ON CONFLICT(plan_key) DO UPDATE SET
       last_reviewed_hash = COALESCE(excluded.last_reviewed_hash, plan_review_state.last_reviewed_hash),
       reviewed_at = excluded.reviewed_at,
       reviewed_by_model = COALESCE(excluded.reviewed_by_model, plan_review_state.reviewed_by_model),
       updated_at = excluded.updated_at`,
	)
		.bind(planKey, canonical, normPath, hash, nowSecs, input.model ?? null)
		.run();
	return { reviewed: true, plan_key: planKey, content_hash: hash, reviewed_at: nowSecs };
}

export async function handleSetPlanTags(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	let body: Record<string, unknown>;
	try {
		body = (await c.req.json()) as Record<string, unknown>;
	} catch {
		return c.json({ error: "Invalid JSON body" }, 400);
	}
	const repoKey = typeof body.repo_key === "string" ? body.repo_key.trim() : "";
	const relPath = typeof body.path === "string" ? body.path.trim() : "";
	if (!repoKey || !relPath) return c.json({ error: "repo_key and path are required" }, 400);
	const tags = Array.isArray(body.tags)
		? body.tags.filter((t): t is string => typeof t === "string")
		: [];
	try {
		const result = await setPlanTags(c.env, {
			repo_key: repoKey,
			path: relPath,
			plan_id: typeof body.plan_id === "string" ? body.plan_id : null,
			tags,
			source: body.source === "ai" ? "ai" : "manual",
			model: typeof body.model === "string" ? body.model : undefined,
			content_hash: typeof body.content_hash === "string" ? body.content_hash : undefined,
			clear_manual: body.clear_manual === true,
		});
		return c.json(result);
	} catch (err) {
		return c.json({ error: err instanceof Error ? err.message : "Failed to set tags" }, 400);
	}
}
