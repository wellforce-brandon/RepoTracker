import { toInt } from "./db";
import type { Env } from "./types";

export type MachineRole = "admin" | "member";
export type McpScope = "read" | "write";

export type AuthenticatedCaller =
	| { kind: "machine"; machineId: string; role: MachineRole; authMethod: "env_secret" | "d1" }
	| { kind: "mcp"; scope: McpScope; tokenId: string | null };

export function allowStaticTokens(env: Env): boolean {
	return env.ALLOW_STATIC_TOKENS?.trim().toLowerCase() !== "false";
}

function parseDefaultAdminMachineIds(raw?: string): Set<string> {
	if (!raw || raw.trim().length === 0) {
		return new Set(["colt-shine"]);
	}
	return new Set(
		raw
			.split(",")
			.map((s) => s.trim().toLowerCase())
			.filter((s) => s.length > 0),
	);
}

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
	if (!match?.[1]) return null;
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

async function resolveMachineRole(env: Env, machineId: string): Promise<MachineRole> {
	const defaultAdmins = parseDefaultAdminMachineIds(env.ADMIN_MACHINE_IDS);
	try {
		const row = await env.DB.prepare("SELECT role FROM machines WHERE machine_id = ?1 LIMIT 1")
			.bind(machineId)
			.first<{ role?: unknown }>();
		if (row) {
			return row.role === "admin" ? "admin" : "member";
		}
	} catch {
		// Fall back to default admin list if migration 0005 is not applied yet
	}
	return defaultAdmins.has(machineId.trim().toLowerCase()) ? "admin" : "member";
}

export async function authenticateStaticMachine(
	req: Request,
	env: Env,
): Promise<{ machineId: string } | null> {
	if (!allowStaticTokens(env)) return null;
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
	return matchedMachineId ? { machineId: matchedMachineId } : null;
}

export async function authenticateMachine(
	req: Request,
	env: Env,
): Promise<{ machineId: string; authMethod: "env_secret" | "d1"; role: MachineRole } | null> {
	const token = extractBearerToken(req);
	if (!token) return null;
	const candidateHash = await sha256Hex(token);

	if (allowStaticTokens(env)) {
		const tokenMap = parseMachineTokens(env.MACHINE_TOKENS_JSON);
		if (tokenMap.size > 0) {
			let matchedMachineId: string | null = null;
			for (const [machineId, hashes] of tokenMap.entries()) {
				for (const expectedHash of hashes) {
					if (constantTimeEqualHex(candidateHash, expectedHash)) {
						matchedMachineId = machineId;
					}
				}
			}
			if (matchedMachineId) {
				const role = await resolveMachineRole(env, matchedMachineId);
				return { machineId: matchedMachineId, authMethod: "env_secret", role };
			}
		}
	}

	try {
		const row = await env.DB.prepare(
			"SELECT machine_id FROM machine_tokens WHERE token_hash = ?1 AND revoked_at IS NULL LIMIT 1",
		)
			.bind(candidateHash)
			.first<{ machine_id: unknown }>();
		if (row && typeof row.machine_id === "string" && row.machine_id.trim().length > 0) {
			const machineId = row.machine_id.trim();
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
			const role = await resolveMachineRole(env, machineId);
			return { machineId, authMethod: "d1", role };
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
	const staticTokens = allowStaticTokens(env)
		? parseMachineTokens(env.MACHINE_TOKENS_JSON)
		: new Map<string, string[]>();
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

export async function authenticateMcp(
	req: Request,
	env: Env,
): Promise<{ scope: McpScope; tokenId: string | null } | null> {
	const token = extractBearerToken(req);
	if (!token) return null;
	const candidateHash = await sha256Hex(token);

	try {
		const row = await env.DB.prepare(
			"SELECT token_id, scope FROM mcp_tokens WHERE token_hash = ?1 AND revoked_at IS NULL LIMIT 1",
		)
			.bind(candidateHash)
			.first<{ token_id: unknown; scope: unknown }>();
		if (row && typeof row.token_id === "string" && row.token_id.trim().length > 0) {
			const nowSecs = Math.floor(Date.now() / 1000);
			try {
				await env.DB.prepare(
					"UPDATE mcp_tokens SET last_used_at = CAST(?1 AS INTEGER) WHERE token_hash = ?2",
				)
					.bind(nowSecs, candidateHash)
					.run();
			} catch {
				// Best-effort tracking
			}
			const scope: McpScope = row.scope === "write" ? "write" : "read";
			return { scope, tokenId: row.token_id.trim() };
		}
	} catch {
		// Migration 0007 may not be applied yet; fall back cleanly to MCP_TOKEN_HASH
	}

	const expected = env.MCP_TOKEN_HASH?.trim().toLowerCase();
	if (expected && constantTimeEqualHex(candidateHash, expected)) {
		return { scope: "write", tokenId: null };
	}
	return null;
}

export async function authenticateRead(
	req: Request,
	env: Env,
): Promise<AuthenticatedCaller | null> {
	const machine = await authenticateMachine(req, env);
	if (machine) {
		return {
			kind: "machine",
			machineId: machine.machineId,
			role: machine.role,
			authMethod: machine.authMethod,
		};
	}
	const mcp = await authenticateMcp(req, env);
	if (mcp) {
		return { kind: "mcp", scope: mcp.scope, tokenId: mcp.tokenId };
	}
	return null;
}

export function isAdminCaller(auth: AuthenticatedCaller): boolean {
	return (
		(auth.kind === "machine" && auth.role === "admin") ||
		(auth.kind === "mcp" && auth.scope === "write")
	);
}

export function canManageMachine(auth: AuthenticatedCaller, targetMachineId: string): boolean {
	return (
		isAdminCaller(auth) || (auth.kind === "machine" && auth.machineId === targetMachineId.trim())
	);
}
