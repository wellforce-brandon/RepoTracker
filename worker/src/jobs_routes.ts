import type { Context } from "hono";
import { z } from "zod";
import { authenticateMachine, authenticateRead } from "./auth";
import { DomainError } from "./enrollment";
import {
	cancelRemoteJob,
	claimNextRemoteJob,
	completeRemoteJob,
	createRemoteJob,
	getRemoteJob,
	heartbeatRemoteJob,
	listRemoteJobs,
} from "./jobs";
import type { Env } from "./types";

const createJobSchema = z.object({
	action: z.string().min(1),
	payload: z.record(z.string(), z.unknown()).nullable().optional(),
	ttl_minutes: z.number().nullable().optional(),
});

const claimJobSchema = z.object({
	allow_remote_actions: z.boolean().optional(),
});

const completeJobSchema = z.object({
	status: z.string().min(1),
	result: z.unknown().optional(),
	error_message: z.string().nullable().optional(),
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

async function parseJsonBody<T>(
	c: Context<{ Bindings: Env }>,
	schema: z.ZodType<T>,
	allowEmpty = false,
): Promise<{ ok: true; data: T } | { ok: false; res: Response }> {
	let raw: unknown;
	const text = await c.req.text();
	if (!text.trim() && allowEmpty) {
		raw = {};
	} else {
		try {
			raw = JSON.parse(text);
		} catch {
			return {
				ok: false,
				res: c.json({ error: "invalid_json", message: "Invalid JSON body" }, 400),
			};
		}
	}
	const parsed = schema.safeParse(raw);
	if (!parsed.success) {
		return {
			ok: false,
			res: c.json({ error: "invalid_arguments", message: "Request validation failed" }, 400),
		};
	}
	return { ok: true, data: parsed.data };
}

export async function handleCreateRemoteJob(c: Context<{ Bindings: Env }>): Promise<Response> {
	const auth = await authenticateRead(c.req.raw, c.env);
	if (!auth) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const parsed = await parseJsonBody(c, createJobSchema);
	if (!parsed.ok) return parsed.res;

	const requestedBy = auth.kind === "machine" ? `machine:${auth.machineId}` : "mcp";
	try {
		const res = await createRemoteJob(c.env, {
			machineId: c.req.param("machine_id") ?? "",
			action: parsed.data.action,
			payload: parsed.data.payload ?? undefined,
			requestedBy,
			caller: auth,
			ttlMinutes: parsed.data.ttl_minutes ?? null,
		});
		return c.json(res, 201);
	} catch (err) {
		return handleRouteError(c, "create_remote_job_error", err);
	}
}

export async function handleListRemoteJobs(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	try {
		const res = await listRemoteJobs(c.env, {
			machineId: c.req.query("machine")?.trim() || undefined,
			status: c.req.query("status")?.trim() || undefined,
			limit: c.req.query("limit"),
			cursor: c.req.query("cursor"),
		});
		return c.json(res);
	} catch (err) {
		return handleRouteError(c, "list_remote_jobs_error", err);
	}
}

export async function handleGetRemoteJob(c: Context<{ Bindings: Env }>): Promise<Response> {
	if (!(await authenticateRead(c.req.raw, c.env))) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	try {
		const res = await getRemoteJob(c.env, c.req.param("job_id") ?? "");
		return c.json(res);
	} catch (err) {
		return handleRouteError(c, "get_remote_job_error", err);
	}
}

export async function handleCancelRemoteJob(c: Context<{ Bindings: Env }>): Promise<Response> {
	const auth = await authenticateRead(c.req.raw, c.env);
	if (!auth) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	try {
		const res = await cancelRemoteJob(c.env, c.req.param("job_id") ?? "", auth);
		return c.json(res);
	} catch (err) {
		return handleRouteError(c, "cancel_remote_job_error", err);
	}
}

export async function handleHeartbeatRemoteJob(c: Context<{ Bindings: Env }>): Promise<Response> {
	const machine = await authenticateMachine(c.req.raw, c.env);
	if (!machine) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	try {
		const res = await heartbeatRemoteJob(c.env, machine.machineId, c.req.param("job_id") ?? "");
		return c.json(res);
	} catch (err) {
		return handleRouteError(c, "heartbeat_remote_job_error", err);
	}
}

export async function handleClaimRemoteJob(c: Context<{ Bindings: Env }>): Promise<Response> {
	const machine = await authenticateMachine(c.req.raw, c.env);
	if (!machine) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const parsed = await parseJsonBody(c, claimJobSchema, true);
	if (!parsed.ok) return parsed.res;

	try {
		const res = await claimNextRemoteJob(c.env, machine.machineId, {
			allowRemoteActions: parsed.data.allow_remote_actions === true,
		});
		return c.json(res);
	} catch (err) {
		return handleRouteError(c, "claim_remote_job_error", err);
	}
}

export async function handleCompleteRemoteJob(c: Context<{ Bindings: Env }>): Promise<Response> {
	const machine = await authenticateMachine(c.req.raw, c.env);
	if (!machine) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const parsed = await parseJsonBody(c, completeJobSchema);
	if (!parsed.ok) return parsed.res;

	try {
		const res = await completeRemoteJob(c.env, machine.machineId, c.req.param("job_id") ?? "", {
			status: parsed.data.status,
			result: parsed.data.result,
			errorMessage: parsed.data.error_message ?? null,
		});
		return c.json(res);
	} catch (err) {
		return handleRouteError(c, "complete_remote_job_error", err);
	}
}
