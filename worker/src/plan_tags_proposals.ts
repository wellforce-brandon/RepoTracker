import type { Context } from "hono";
import { authenticateRead } from "./auth";
import { toInt } from "./db";
import { normalizeTagSlug } from "./plan_tags";
import type { Env } from "./types";

interface TagRow {
	tag_slug: string;
	label: string;
	kind: string;
	parent_slug: string | null;
}

function similarity(a: string, b: string): number {
	const sa = new Set(a.split("-").filter(Boolean));
	const sb = new Set(b.split("-").filter(Boolean));
	if (sa.size === 0 || sb.size === 0) return 0;
	let inter = 0;
	for (const tok of sa) if (sb.has(tok)) inter += 1;
	return inter / Math.max(sa.size, sb.size);
}

export async function listTags(env: Env) {
	const [meta, tagRows, countRows] = await Promise.all([
		env.DB.prepare("SELECT * FROM taxonomy_state WHERE id = 1").first<Record<string, unknown>>(),
		env.DB.prepare(
			"SELECT tag_slug, label, kind, parent_slug FROM tags ORDER BY kind ASC, label COLLATE NOCASE ASC",
		).all<TagRow>(),
		env.DB.prepare(
			"SELECT tag_slug, COUNT(DISTINCT plan_key) AS cnt FROM plan_tags GROUP BY tag_slug",
		).all<{
			tag_slug: string;
			cnt: unknown;
		}>(),
	]);

	const counts = new Map(countRows.results.map((r) => [r.tag_slug, toInt(r.cnt)]));
	const categories = tagRows.results
		.filter((t) => t.kind === "category")
		.map((t) => ({ ...t, plan_count: counts.get(t.tag_slug) ?? 0 }));
	const subtopics = tagRows.results
		.filter((t) => t.kind === "subtopic")
		.map((t) => ({ ...t, plan_count: counts.get(t.tag_slug) ?? 0 }));

	// Compute weekly merge suggestions for near-duplicate subtopics
	const mergeSuggestions: Array<{ from_slug: string; to_slug: string; reason: string }> = [];
	for (let i = 0; i < subtopics.length; i += 1) {
		for (let j = i + 1; j < subtopics.length; j += 1) {
			const a = subtopics[i];
			const b = subtopics[j];
			if (!a || !b) continue;
			const singularMatch = a.tag_slug === `${b.tag_slug}s` || b.tag_slug === `${a.tag_slug}s`;
			if (singularMatch || similarity(a.tag_slug, b.tag_slug) >= 0.75) {
				const [from, to] = a.plan_count < b.plan_count ? [a, b] : [b, a];
				mergeSuggestions.push({
					from_slug: from.tag_slug,
					to_slug: to.tag_slug,
					reason: singularMatch ? "Singular/plural duplicate" : "High token overlap",
				});
			}
		}
	}

	return {
		taxonomy_version: toInt(meta?.taxonomy_version, 1),
		max_categories: toInt(meta?.max_categories, 12),
		max_subtopics_per_category: toInt(meta?.max_subtopics_per_category, 8),
		categories,
		subtopics,
		merge_suggestions: mergeSuggestions.slice(0, 10),
	};
}

export async function listTagSuggestions(env: Env, status = "pending") {
	const [meta, rows] = await Promise.all([
		env.DB.prepare("SELECT taxonomy_version FROM taxonomy_state WHERE id = 1").first<{
			taxonomy_version: unknown;
		}>(),
		status === "all"
			? env.DB.prepare("SELECT * FROM tag_proposals ORDER BY plan_count DESC, updated_at DESC").all<
					Record<string, unknown>
				>()
			: env.DB.prepare(
					"SELECT * FROM tag_proposals WHERE status = ?1 ORDER BY plan_count DESC, updated_at DESC",
				)
					.bind(status)
					.all<Record<string, unknown>>(),
	]);

	return {
		taxonomy_version: toInt(meta?.taxonomy_version, 1),
		proposals: rows.results.map((r) => ({
			proposal_id: String(r.proposal_id ?? ""),
			normalized_slug: String(r.normalized_slug ?? ""),
			label: String(r.label ?? ""),
			kind: String(r.kind ?? "subtopic"),
			parent_slug: r.parent_slug ? String(r.parent_slug) : null,
			reason: r.reason ? String(r.reason) : null,
			proposed_by_model: r.proposed_by_model ? String(r.proposed_by_model) : null,
			plan_count: toInt(r.plan_count, 1),
			status: String(r.status ?? "pending"),
			mapped_to_slug: r.mapped_to_slug ? String(r.mapped_to_slug) : null,
		})),
	};
}

export async function resolveTagProposal(
	env: Env,
	input: {
		action: "approve" | "map" | "reject" | "rename";
		proposal_id?: string;
		tag_slug?: string;
		target_slug?: string;
		new_label?: string;
	},
	nowSecs = Math.floor(Date.now() / 1000),
) {
	const meta = await env.DB.prepare("SELECT * FROM taxonomy_state WHERE id = 1").first<
		Record<string, unknown>
	>();
	const currentVer = toInt(meta?.taxonomy_version, 1);
	const maxCats = toInt(meta?.max_categories, 12);
	const maxSubs = toInt(meta?.max_subtopics_per_category, 8);

	if (input.action === "rename") {
		const slug = normalizeTagSlug(input.tag_slug ?? "");
		const newLabel = input.new_label?.trim() ?? "";
		if (!slug || !newLabel) throw new Error("tag_slug and new_label are required for rename.");
		const newSlug = normalizeTagSlug(input.target_slug ?? newLabel);
		const nextVer = currentVer + 1;
		const stmts: D1PreparedStatement[] = [
			env.DB.prepare(
				"UPDATE tags SET tag_slug = ?1, label = ?2, taxonomy_version = CAST(?3 AS INTEGER), updated_at = CAST(?4 AS INTEGER) WHERE tag_slug = ?5",
			).bind(newSlug, newLabel, nextVer, nowSecs, slug),
			env.DB.prepare("UPDATE plan_tags SET tag_slug = ?1 WHERE tag_slug = ?2").bind(newSlug, slug),
			env.DB.prepare(
				"UPDATE taxonomy_state SET taxonomy_version = CAST(?1 AS INTEGER), updated_at = CAST(?2 AS INTEGER) WHERE id = 1",
			).bind(nextVer, nowSecs),
		];
		await env.DB.batch(stmts);
		return {
			ok: true,
			action: "rename",
			from_slug: slug,
			to_slug: newSlug,
			taxonomy_version: nextVer,
		};
	}

	const proposal = await env.DB.prepare(
		"SELECT * FROM tag_proposals WHERE proposal_id = ?1 OR normalized_slug = ?1",
	)
		.bind(input.proposal_id ?? input.tag_slug ?? "")
		.first<Record<string, unknown>>();
	if (!proposal) throw new Error("Tag proposal not found.");

	const propId = String(proposal.proposal_id ?? "");
	const propSlug = String(proposal.normalized_slug ?? "");
	const propLabel = String(proposal.label ?? propSlug);
	const propKind = String(proposal.kind ?? "subtopic");
	const parentSlug = proposal.parent_slug ? String(proposal.parent_slug) : null;

	if (input.action === "reject") {
		await env.DB.prepare(
			"UPDATE tag_proposals SET status = 'rejected', updated_at = CAST(?1 AS INTEGER) WHERE proposal_id = ?2",
		)
			.bind(nowSecs, propId)
			.run();
		return { ok: true, action: "reject", proposal_id: propId, taxonomy_version: currentVer };
	}

	if (input.action === "map") {
		const targetSlug = normalizeTagSlug(input.target_slug ?? "");
		if (!targetSlug) throw new Error("target_slug is required for map.");
		const exists = await env.DB.prepare("SELECT tag_slug FROM tags WHERE tag_slug = ?1")
			.bind(targetSlug)
			.first();
		if (!exists) throw new Error(`Target tag '${targetSlug}' does not exist.`);
		const nextVer = currentVer + 1;
		await env.DB.batch([
			env.DB.prepare(
				"UPDATE tag_proposals SET status = 'mapped', mapped_to_slug = ?1, updated_at = CAST(?2 AS INTEGER) WHERE proposal_id = ?3",
			).bind(targetSlug, nowSecs, propId),
			env.DB.prepare(
				"UPDATE taxonomy_state SET taxonomy_version = CAST(?1 AS INTEGER), updated_at = CAST(?2 AS INTEGER) WHERE id = 1",
			).bind(nextVer, nowSecs),
		]);
		return {
			ok: true,
			action: "map",
			proposal_id: propId,
			mapped_to_slug: targetSlug,
			taxonomy_version: nextVer,
		};
	}

	// approve: enforce category / subtopic caps
	if (propKind === "category") {
		const row = await env.DB.prepare(
			"SELECT COUNT(*) AS cnt FROM tags WHERE kind = 'category'",
		).first<{
			cnt: unknown;
		}>();
		if (toInt(row?.cnt) >= maxCats) {
			throw new Error(
				`Category cap (${maxCats}) reached. Map or merge an existing category instead.`,
			);
		}
	} else if (parentSlug) {
		const row = await env.DB.prepare(
			"SELECT COUNT(*) AS cnt FROM tags WHERE kind = 'subtopic' AND parent_slug = ?1",
		)
			.bind(parentSlug)
			.first<{ cnt: unknown }>();
		if (toInt(row?.cnt) >= maxSubs) {
			throw new Error(
				`Subtopic cap (${maxSubs}) reached for '${parentSlug}'. Map or merge instead.`,
			);
		}
	}

	const nextVer = currentVer + 1;
	await env.DB.batch([
		env.DB.prepare(
			`INSERT OR IGNORE INTO tags (tag_slug, label, kind, parent_slug, taxonomy_version, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, CAST(?5 AS INTEGER), CAST(?6 AS INTEGER), CAST(?6 AS INTEGER))`,
		).bind(propSlug, propLabel, propKind, parentSlug, nextVer, nowSecs),
		env.DB.prepare(
			"UPDATE tag_proposals SET status = 'approved', updated_at = CAST(?1 AS INTEGER) WHERE proposal_id = ?2",
		).bind(nowSecs, propId),
		env.DB.prepare(
			"UPDATE taxonomy_state SET taxonomy_version = CAST(?1 AS INTEGER), updated_at = CAST(?2 AS INTEGER) WHERE id = 1",
		).bind(nextVer, nowSecs),
	]);
	return { ok: true, action: "approve", tag_slug: propSlug, taxonomy_version: nextVer };
}

export async function handleListTags(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) return c.json({ error: "Unauthorized" }, 401);
	return c.json(await listTags(c.env));
}

export async function handleListTagProposals(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) return c.json({ error: "Unauthorized" }, 401);
	const status = c.req.query("status")?.trim() || "pending";
	return c.json(await listTagSuggestions(c.env, status));
}

export async function handleResolveTagProposal(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) return c.json({ error: "Unauthorized" }, 401);
	let body: Record<string, unknown>;
	try {
		body = (await c.req.json()) as Record<string, unknown>;
	} catch {
		return c.json({ error: "Invalid JSON body" }, 400);
	}
	const action = String(body.action ?? "").trim();
	if (action !== "approve" && action !== "map" && action !== "reject" && action !== "rename") {
		return c.json({ error: "Invalid action. Expected approve, map, reject, or rename." }, 400);
	}
	try {
		return c.json(
			await resolveTagProposal(c.env, {
				action,
				proposal_id: typeof body.proposal_id === "string" ? body.proposal_id : undefined,
				tag_slug: typeof body.tag_slug === "string" ? body.tag_slug : undefined,
				target_slug: typeof body.target_slug === "string" ? body.target_slug : undefined,
				new_label: typeof body.new_label === "string" ? body.new_label : undefined,
			}),
		);
	} catch (err) {
		return c.json(
			{ error: err instanceof Error ? err.message : "Failed to resolve proposal" },
			400,
		);
	}
}
