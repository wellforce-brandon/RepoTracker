import type { Context } from "hono";
import { z } from "zod";
import { getAttentionConfigData, updateAttentionConfigData } from "./attention_config";
import { authenticateRead } from "./auth";
import {
	createPairingCode,
	DomainError,
	listPairingCodes,
	redeemPairingCode,
	removeMachine,
	revokeMachineTokens,
	revokePairingCode,
	updateMachineMeta,
} from "./enrollment";
import type { Env } from "./types";

const createPairingSchema = z.object({
	suggested_machine_id: z.string().nullable().optional(),
	suggested_display_name: z.string().nullable().optional(),
	expires_minutes: z.number().nullable().optional(),
});

const redeemPairingSchema = z.object({
	code: z.string().min(1),
	machine_id: z.string().min(1),
	display_name: z.string().nullable().optional(),
	os: z.string().nullable().optional(),
	git_version: z.string().nullable().optional(),
	app_version: z.string().nullable().optional(),
});

const updateMachineSchema = z.object({
	display_name: z.string().nullable().optional(),
	scan_interval_secs: z.number().nullable().optional(),
});

const updateAttentionConfigSchema = z.object({
	unpushed_days: z.number().nullable().optional(),
	dirty_default_days: z.number().nullable().optional(),
	old_stash_days: z.number().nullable().optional(),
	idle_worktree_days: z.number().nullable().optional(),
	far_behind_commits: z.number().nullable().optional(),
	pr_waiting_days: z.number().nullable().optional(),
	stale_machine_intervals: z.number().nullable().optional(),
});

function handleRouteError(c: Context<{ Bindings: Env }>, tag: string, err: unknown): Response {
	if (err instanceof DomainError) {
		return c.json({ error: err.message }, err.status);
	}
	console.error(tag, err instanceof Error ? err.name : typeof err);
	return c.json({ error: "Internal storage error" }, 500);
}

async function parseJson<T>(
	c: Context<{ Bindings: Env }>,
	schema: z.ZodType<T>,
): Promise<{ ok: true; data: T } | { ok: false; res: Response }> {
	let raw: unknown;
	try {
		raw = await c.req.json();
	} catch {
		return { ok: false, res: c.json({ error: "Invalid JSON body" }, 400) };
	}
	const parsed = schema.safeParse(raw);
	if (!parsed.success) {
		return {
			ok: false,
			res: c.json({ error: "Validation failed", issues: parsed.error.issues.slice(0, 5) }, 400),
		};
	}
	return { ok: true, data: parsed.data };
}

export async function handleCreatePairingCode(c: Context<{ Bindings: Env }>): Promise<Response> {
	const auth = await authenticateRead(c.req.raw, c.env);
	if (!auth) return c.json({ error: "Unauthorized" }, 401);

	const body = await parseJson(c, createPairingSchema);
	if (!body.ok) return body.res;

	const createdBy = auth.kind === "machine" ? auth.machineId : "mcp";
	try {
		const res = await createPairingCode(c.env, {
			suggestedMachineId: body.data.suggested_machine_id,
			suggestedDisplayName: body.data.suggested_display_name,
			expiresMinutes: body.data.expires_minutes,
			createdBy,
		});
		return c.json(res, 201);
	} catch (err) {
		return handleRouteError(c, "create_pairing_code_error", err);
	}
}

export async function handleListPairingCodes(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	try {
		return c.json(await listPairingCodes(c.env));
	} catch (err) {
		return handleRouteError(c, "list_pairing_codes_error", err);
	}
}

export async function handleRevokePairingCode(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	try {
		const codeId = c.req.param("code_id") ?? "";
		return c.json(await revokePairingCode(c.env, codeId));
	} catch (err) {
		return handleRouteError(c, "revoke_pairing_code_error", err);
	}
}

export async function handleRedeemPairingCode(c: Context<{ Bindings: Env }>): Promise<Response> {
	const body = await parseJson(c, redeemPairingSchema);
	if (!body.ok) return body.res;

	try {
		const res = await redeemPairingCode(c.env, body.data);
		return c.json(res, 200);
	} catch (err) {
		return handleRouteError(c, "redeem_pairing_code_error", err);
	}
}

export async function handleUpdateMachine(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const body = await parseJson(c, updateMachineSchema);
	if (!body.ok) return body.res;

	try {
		const machineId = c.req.param("machine_id") ?? "";
		return c.json(await updateMachineMeta(c.env, machineId, body.data));
	} catch (err) {
		return handleRouteError(c, "update_machine_error", err);
	}
}

export async function handleRevokeMachineTokens(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	try {
		const machineId = c.req.param("machine_id") ?? "";
		return c.json(await revokeMachineTokens(c.env, machineId));
	} catch (err) {
		return handleRouteError(c, "revoke_machine_tokens_error", err);
	}
}

export async function handleRemoveMachine(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	try {
		const machineId = c.req.param("machine_id") ?? "";
		return c.json(await removeMachine(c.env, machineId));
	} catch (err) {
		return handleRouteError(c, "remove_machine_error", err);
	}
}

export async function handleGetAttentionConfig(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	try {
		return c.json(await getAttentionConfigData(c.env));
	} catch (err) {
		return handleRouteError(c, "get_attention_config_error", err);
	}
}

export async function handleUpdateAttentionConfig(
	c: Context<{ Bindings: Env }>,
): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const body = await parseJson(c, updateAttentionConfigSchema);
	if (!body.ok) return body.res;

	try {
		return c.json(await updateAttentionConfigData(c.env, body.data));
	} catch (err) {
		return handleRouteError(c, "update_attention_config_error", err);
	}
}
