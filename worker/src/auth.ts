import { toInt } from "./db";
import type { Env } from "./types";

export async function sha256Hex(input: string): Promise<string> {
	const data = new TextEncoder().encode(input);
	const digest = await crypto.subtle.digest("SHA-256", data);
	const bytes = new Uint8Array(digest);
	let hex = "";
	for (const b of bytes) {
		hex += b.toString(16).padStart(2, "0");
	}
	return hex;
}

export function constantTimeEqualHex(a: string, b: string): boolean {
	const normA = a.trim().toLowerCase();
	const normB = b.trim().toLowerCase();
	if (normA.length === 0 || normA.length !== normB.length) {
		return false;
	}
	let diff = 0;
	for (let i = 0; i < normA.length; i++) {
		diff |= normA.charCodeAt(i) ^ normB.charCodeAt(i);
	}
	return diff === 0;
}

export function extractBearerToken(req: Request): string | null {
	const header = req.headers.get("authorization");
	if (!header) return null;
	const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
	if (!match || !match[1]) return null;
	return match[1];
}

export function parseMachineTokens(raw?: string): Map<string, string[]> {
	const out = new Map<string, string[]>();
	if (!raw) return out;
	try {
		const parsed: unknown = JSON.parse(raw);
		if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
			return out;
		}
		for (const [machineId, value] of Object.entries(parsed)) {
			if (typeof value === "string" && value.trim().length > 0) {
				out.set(machineId, [value.trim().toLowerCase()]);
			} else if (Array.isArray(value)) {
				const hashes = value
					.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
					.map((item) => item.trim().toLowerCase());
				if (hashes.length > 0) {
					out.set(machineId, hashes);
				}
			}
		}
	} catch {
		return new Map();
	}
	return out;
}

export async function authenticateMachine(
	req: Request,
	env: Env,
): Promise<{ machineId: string } | null> {
	const token = extractBearerToken(req);
	if (!token) return null;
	const tokenMap = parseMachineTokens(env.MACHINE_TOKENS_JSON);
	if (tokenMap.size === 0) return null;

	const candidateHash = await sha256Hex(token);
	let matchedMachineId: string | null = null;
	for (const [machineId, hashes] of tokenMap.entries()) {
		for (const expectedHash of hashes) {
			if (constantTimeEqualHex(candidateHash, expectedHash)) {
				matchedMachineId = machineId;
			}
		}
	}
	if (matchedMachineId) {
		return { machineId: matchedMachineId };
	}

	try {
		const row = await env.DB.prepare(
			"SELECT machine_id FROM machine_tokens WHERE token_hash = ?1 AND revoked_at IS NULL LIMIT 1",
		)
			.bind(candidateHash)
			.first<{ machine_id: unknown }>();
		if (row && typeof row.machine_id === "string" && row.machine_id.trim().length > 0) {
			const nowSecs = Math.floor(Date.now() / 1000);
			try {
				await env.DB.prepare(
					"UPDATE machine_tokens SET last_used_at = CAST(?1 AS INTEGER) WHERE token_hash = ?2",
				)
					.bind(nowSecs, candidateHash)
					.run();
			} catch {
				// Best-effort tracking; never fail authentication on last_used_at write error
			}
			return { machineId: row.machine_id.trim() };
		}
	} catch {
		return null;
	}

	return null;
}

export type MachineAuthSource = "d1" | "env_secret" | "both" | "none";

export interface MachineAuthSummary {
	auth_source: MachineAuthSource;
	active_token_count: number;
}

export async function listMachineAuthSummary(env: Env): Promise<Map<string, MachineAuthSummary>> {
	const staticTokens = parseMachineTokens(env.MACHINE_TOKENS_JSON);
	const d1Counts = new Map<string, number>();

	try {
		const rows = await env.DB.prepare(
			`SELECT machine_id, COUNT(*) AS cnt
       FROM machine_tokens
       WHERE revoked_at IS NULL
       GROUP BY machine_id`,
		).all<{ machine_id: string; cnt: unknown }>();
		for (const row of rows.results) {
			if (typeof row.machine_id === "string" && row.machine_id.trim().length > 0) {
				d1Counts.set(row.machine_id.trim(), toInt(row.cnt));
			}
		}
	} catch {
		// Migration 0002 may not be applied yet; fall back cleanly to static secret counts
	}

	const summary = new Map<string, MachineAuthSummary>();
	const machineIds = new Set<string>([...staticTokens.keys(), ...d1Counts.keys()]);
	for (const machineId of machineIds) {
		const envCount = staticTokens.get(machineId)?.length ?? 0;
		const d1Count = d1Counts.get(machineId) ?? 0;
		const auth_source: MachineAuthSource =
			envCount > 0 && d1Count > 0
				? "both"
				: d1Count > 0
					? "d1"
					: envCount > 0
						? "env_secret"
						: "none";
		summary.set(machineId, {
			auth_source,
			active_token_count: envCount + d1Count,
		});
	}
	return summary;
}

export async function authenticateMcp(req: Request, env: Env): Promise<boolean> {
	const expected = env.MCP_TOKEN_HASH?.trim().toLowerCase();
	if (!expected) return false;
	const token = extractBearerToken(req);
	if (!token) return false;
	const candidateHash = await sha256Hex(token);
	return constantTimeEqualHex(candidateHash, expected);
}

export async function authenticateRead(
	req: Request,
	env: Env,
): Promise<{ kind: "machine"; machineId: string } | { kind: "mcp" } | null> {
	const machine = await authenticateMachine(req, env);
	if (machine) {
		return { kind: "machine", machineId: machine.machineId };
	}
	if (await authenticateMcp(req, env)) {
		return { kind: "mcp" };
	}
	return null;
}
