import type { Context } from "hono";
import { authenticateRead } from "./auth";
import { toInt } from "./db";
import { DomainError } from "./enrollment";
import type { Env } from "./types";

const DAY_SECS = 86400;
const DEFAULT_SNOOZE_DAYS = 30;
const MIN_SNOOZE_DAYS = 1;
const MAX_SNOOZE_DAYS = 365;
const MAX_REASON_CHARS = 240;

export interface AttentionSnoozeRecord {
	item_key: string;
	snoozed_until: number;
	reason: string;
	snoozed_by: string;
	snoozed_at: number;
}

export async function loadActiveSnoozeMap(
	db: D1Database,
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<Map<string, AttentionSnoozeRecord>> {
	const map = new Map<string, AttentionSnoozeRecord>();
	try {
		const res = await db
			.prepare(
				"SELECT item_key, snoozed_until, reason, snoozed_by, snoozed_at FROM attention_snoozes WHERE snoozed_until > CAST(?1 AS INTEGER)",
			)
			.bind(nowSecs)
			.all<Record<string, unknown>>();
		for (const row of res.results) {
			const itemKey = String(row.item_key ?? "");
			if (!itemKey) continue;
			map.set(itemKey, {
				item_key: itemKey,
				snoozed_until: toInt(row.snoozed_until),
				reason: String(row.reason ?? ""),
				snoozed_by: String(row.snoozed_by ?? ""),
				snoozed_at: toInt(row.snoozed_at),
			});
		}
	} catch {
		// Pre-0008 databases without attention_snoozes table treat all items as unsnoozed.
	}
	return map;
}

export async function listAttentionSnoozes(
	env: Env,
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<{ snoozes: AttentionSnoozeRecord[]; server_time: number }> {
	const map = await loadActiveSnoozeMap(env.DB, nowSecs);
	const snoozes = Array.from(map.values()).sort((a, b) => a.snoozed_until - b.snoozed_until);
	return { snoozes, server_time: nowSecs };
}

export async function snoozeAttentionItem(
	env: Env,
	input: {
		itemKey: string;
		days?: number;
		reason?: string;
		snoozedBy: string;
	},
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<AttentionSnoozeRecord> {
	const itemKey = input.itemKey.trim();
	if (!itemKey || itemKey.length > 300) {
		throw new DomainError(400, "invalid_arguments", "item_key is required (1 to 300 chars).");
	}
	const rawDays =
		input.days !== undefined && Number.isFinite(input.days)
			? Math.trunc(input.days)
			: DEFAULT_SNOOZE_DAYS;
	const days = Math.min(MAX_SNOOZE_DAYS, Math.max(MIN_SNOOZE_DAYS, rawDays));
	const reason = (input.reason ?? "").trim().slice(0, MAX_REASON_CHARS);
	const snoozedUntil = nowSecs + days * DAY_SECS;

	await env.DB.prepare(
		`INSERT INTO attention_snoozes (item_key, snoozed_until, reason, snoozed_by, snoozed_at)
     VALUES (?1, CAST(?2 AS INTEGER), ?3, ?4, CAST(?5 AS INTEGER))
     ON CONFLICT(item_key) DO UPDATE SET
       snoozed_until = excluded.snoozed_until,
       reason = excluded.reason,
       snoozed_by = excluded.snoozed_by,
       snoozed_at = excluded.snoozed_at`,
	)
		.bind(itemKey, snoozedUntil, reason, input.snoozedBy, nowSecs)
		.run();

	return {
		item_key: itemKey,
		snoozed_until: snoozedUntil,
		reason,
		snoozed_by: input.snoozedBy,
		snoozed_at: nowSecs,
	};
}

export async function unsnoozeAttentionItem(
	env: Env,
	itemKeyRaw: string,
): Promise<{ item_key: string; removed: boolean }> {
	const itemKey = itemKeyRaw.trim();
	if (!itemKey || itemKey.length > 300) {
		throw new DomainError(400, "invalid_arguments", "item_key is required.");
	}
	const res = await env.DB.prepare("DELETE FROM attention_snoozes WHERE item_key = ?1")
		.bind(itemKey)
		.run();
	return {
		item_key: itemKey,
		removed: toInt(res.meta?.changes) > 0,
	};
}

export async function handleListAttentionSnoozes(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	try {
		return c.json(await listAttentionSnoozes(c.env));
	} catch (err) {
		console.error("list_snoozes_error", err instanceof Error ? err.name : typeof err);
		return c.json({ error: "Internal storage error" }, 500);
	}
}

export async function handleSnoozeAttention(c: Context<{ Bindings: Env }>): Promise<Response> {
	const caller = await authenticateRead(c.req.raw, c.env);
	if (!caller) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	if (caller.kind === "mcp" && caller.scope !== "write") {
		return c.json(
			{ error: "Forbidden", message: "Write scope required to snooze attention." },
			403,
		);
	}

	let body: Record<string, unknown>;
	try {
		const raw: unknown = await c.req.json();
		if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
			return c.json({ error: "Body must be a JSON object" }, 400);
		}
		body = raw as Record<string, unknown>;
	} catch {
		return c.json({ error: "Invalid JSON body" }, 400);
	}

	const snoozedBy = caller.kind === "machine" ? `machine:${caller.machineId}` : "mcp";
	try {
		const record = await snoozeAttentionItem(c.env, {
			itemKey: typeof body.item_key === "string" ? body.item_key : "",
			days: typeof body.days === "number" ? body.days : undefined,
			reason: typeof body.reason === "string" ? body.reason : "",
			snoozedBy,
		});
		return c.json({ snooze: record });
	} catch (err) {
		if (err instanceof DomainError) {
			return c.json({ error: err.code, message: err.message }, err.status as 400);
		}
		console.error("snooze_attention_error", err instanceof Error ? err.name : typeof err);
		return c.json({ error: "Internal storage error" }, 500);
	}
}

export async function handleUnsnoozeAttention(c: Context<{ Bindings: Env }>): Promise<Response> {
	const caller = await authenticateRead(c.req.raw, c.env);
	if (!caller) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	if (caller.kind === "mcp" && caller.scope !== "write") {
		return c.json(
			{ error: "Forbidden", message: "Write scope required to unsnooze attention." },
			403,
		);
	}

	let itemKey = c.req.query("item_key")?.trim() ?? "";
	if (!itemKey) {
		try {
			const raw: unknown = await c.req.json();
			if (raw && typeof raw === "object" && !Array.isArray(raw)) {
				const candidate = (raw as Record<string, unknown>).item_key;
				if (typeof candidate === "string") itemKey = candidate.trim();
			}
		} catch {
			// Allow query param only
		}
	}

	try {
		const res = await unsnoozeAttentionItem(c.env, itemKey);
		return c.json(res);
	} catch (err) {
		if (err instanceof DomainError) {
			return c.json({ error: err.code, message: err.message }, err.status as 400);
		}
		console.error("unsnooze_attention_error", err instanceof Error ? err.name : typeof err);
		return c.json({ error: "Internal storage error" }, 500);
	}
}
