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
	return matchedMachineId ? { machineId: matchedMachineId } : null;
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
