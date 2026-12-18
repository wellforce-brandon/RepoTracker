import type { Context } from "hono";
import { z } from "zod";
import { authenticateRead } from "./auth";
import { DomainError } from "./enrollment";
import { listPinnedRepos, pinRepos, unpinRepos } from "./pins";
import type { Env } from "./types";

const pinBodySchema = z.object({
	repo_key: z.string().nullable().optional(),
	repo_keys: z.array(z.string()).nullable().optional(),
});

function handleRouteError(c: Context<{ Bindings: Env }>, tag: string, err: unknown): Response {
	if (err instanceof DomainError) {
		return c.json(
			{ error: err.code, message: err.message, ...(err.hint ? { hint: err.hint } : {}) },
			err.status,
		);
	}
	console.error(tag, err instanceof Error ? err.name : typeof err);
	return c.json({ error: "internal", message: "Internal storage error" }, 500);
}

function collectKeys(data: { repo_key?: string | null; repo_keys?: string[] | null }): string[] {
	const keys: string[] = [];
	if (typeof data.repo_key === "string" && data.repo_key.trim().length > 0) {
		keys.push(data.repo_key);
	}
	if (Array.isArray(data.repo_keys)) {
		keys.push(...data.repo_keys);
	}
	return keys;
}

export async function handleListPins(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	try {
		return c.json(await listPinnedRepos(c.env));
	} catch (err) {
		return handleRouteError(c, "list_pins_error", err);
	}
}

export async function handlePinRepos(c: Context<{ Bindings: Env }>): Promise<Response> {
	const auth = await authenticateRead(c.req.raw, c.env);
	if (!auth) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	let raw: unknown;
	try {
		raw = await c.req.json();
	} catch {
		return c.json({ error: "invalid_json", message: "Invalid JSON body" }, 400);
	}
	const parsed = pinBodySchema.safeParse(raw);
	if (!parsed.success) {
		return c.json({ error: "invalid_arguments", message: "Request validation failed" }, 400);
	}
	const keys = collectKeys(parsed.data);
	const pinnedBy = auth.kind === "machine" ? `machine:${auth.machineId}` : "mcp";
	try {
		return c.json(await pinRepos(c.env, keys, pinnedBy));
	} catch (err) {
		return handleRouteError(c, "pin_repos_error", err);
	}
}

export async function handleUnpinRepos(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const queryKey = c.req.query("repo_key");
	const keys: string[] = [];
	if (queryKey && queryKey.trim().length > 0) {
		keys.push(queryKey);
	} else {
		const text = await c.req.text();
		if (text.trim().length > 0) {
			let raw: unknown;
			try {
				raw = JSON.parse(text);
			} catch {
				return c.json({ error: "invalid_json", message: "Invalid JSON body" }, 400);
			}
			const parsed = pinBodySchema.safeParse(raw);
			if (!parsed.success) {
				return c.json({ error: "invalid_arguments", message: "Request validation failed" }, 400);
			}
			keys.push(...collectKeys(parsed.data));
		}
	}
	try {
		return c.json(await unpinRepos(c.env, keys));
	} catch (err) {
		return handleRouteError(c, "unpin_repos_error", err);
	}
}
