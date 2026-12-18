import { type McpScope, sha256Hex } from "./auth";
import { toInt, toNullableInt } from "./db";
import { DomainError, validateMachineId } from "./enrollment";
import type { Env } from "./types";

function randomHex(byteLength: number): string {
	const bytes = new Uint8Array(byteLength);
	crypto.getRandomValues(bytes);
	let hex = "";
	for (const b of bytes) {
		hex += b.toString(16).padStart(2, "0");
	}
	return hex;
}

export interface ExchangeStaticTokenResult {
	machine_id: string;
	token: string;
	exchanged: true;
	created_at: number;
}

export async function exchangeStaticToken(
	env: Env,
	machineIdRaw: string,
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<ExchangeStaticTokenResult> {
	const machineId = validateMachineId(machineIdRaw);
	const bearerToken = `rtk_${randomHex(32)}`;
	const tokenHash = await sha256Hex(bearerToken);

	await env.DB.batch([
		env.DB.prepare(
			`INSERT INTO machine_tokens (token_hash, machine_id, label, created_at, exchanged_from_static)
       VALUES (?1, ?2, ?3, CAST(?4 AS INTEGER), 1)`,
		).bind(tokenHash, machineId, "Exchanged from static token", nowSecs),
		env.DB.prepare(
			`UPDATE machines
       SET last_auth_error = NULL, revoked_at = NULL, revoked_reason = NULL
       WHERE machine_id = ?1`,
		).bind(machineId),
	]);

	return {
		machine_id: machineId,
		token: bearerToken,
		exchanged: true,
		created_at: nowSecs,
	};
}

export interface McpTokenSummary {
	token_id: string;
	label: string;
	scope: McpScope;
	created_at: number;
	last_used_at: number | null;
	revoked_at: number | null;
	active: boolean;
}

export interface McpTokenCreatedResult {
	token_id: string;
	token: string;
	label: string;
	scope: McpScope;
	created_at: number;
}

export async function createMcpToken(
	env: Env,
	input: { label: string; scope: string },
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<McpTokenCreatedResult> {
	const label = input.label.trim().slice(0, 80);
	if (!label) {
		throw new DomainError(400, "invalid_arguments", "label must not be empty.");
	}
	if (input.scope !== "read" && input.scope !== "write") {
		throw new DomainError(400, "invalid_arguments", "scope must be 'read' or 'write'.");
	}
	const scope: McpScope = input.scope;
	const tokenId = `mcpt_${randomHex(6)}`;
	const rawToken = `rtm_${randomHex(32)}`;
	const tokenHash = await sha256Hex(rawToken);

	await env.DB.prepare(
		`INSERT INTO mcp_tokens (token_hash, token_id, label, scope, created_at)
     VALUES (?1, ?2, ?3, ?4, CAST(?5 AS INTEGER))`,
	)
		.bind(tokenHash, tokenId, label, scope, nowSecs)
		.run();

	return {
		token_id: tokenId,
		token: rawToken,
		label,
		scope,
		created_at: nowSecs,
	};
}

export async function listMcpTokens(env: Env): Promise<{
	tokens: McpTokenSummary[];
	server_time: number;
}> {
	const nowSecs = Math.floor(Date.now() / 1000);
	const rows = await env.DB.prepare(
		`SELECT token_id, label, scope, created_at, last_used_at, revoked_at
     FROM mcp_tokens
     ORDER BY created_at DESC
     LIMIT 100`,
	).all<Record<string, unknown>>();

	const tokens: McpTokenSummary[] = rows.results.map((r) => {
		const revokedAt = toNullableInt(r.revoked_at);
		return {
			token_id: String(r.token_id ?? ""),
			label: String(r.label ?? ""),
			scope: r.scope === "write" ? "write" : "read",
			created_at: toInt(r.created_at),
			last_used_at: toNullableInt(r.last_used_at),
			revoked_at: revokedAt,
			active: revokedAt === null,
		};
	});

	return { tokens, server_time: nowSecs };
}

export async function revokeMcpToken(
	env: Env,
	tokenIdRaw: string,
	nowSecs = Math.floor(Date.now() / 1000),
): Promise<{ revoked: boolean; token_id: string }> {
	const tokenId = tokenIdRaw.trim();
	if (!tokenId) {
		throw new DomainError(400, "invalid_arguments", "token_id is required.");
	}
	const res = await env.DB.prepare(
		`UPDATE mcp_tokens
     SET revoked_at = CAST(?1 AS INTEGER)
     WHERE token_id = ?2 AND revoked_at IS NULL`,
	)
		.bind(nowSecs, tokenId)
		.run();
	return {
		revoked: toInt(res.meta.changes) > 0,
		token_id: tokenId,
	};
}
