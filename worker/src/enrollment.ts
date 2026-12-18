import { loadThresholds, recomputeAllAttention } from "./attention";
import { parseMachineTokens, sha256Hex } from "./auth";
import { toInt } from "./db";
import type { AttentionThresholds, Env } from "./types";

const PAIRING_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MACHINE_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export class DomainError extends Error {
	readonly status: 400 | 401 | 403 | 404 | 409 | 500;
	readonly code: string;
	readonly hint?: string;

	constructor(
		status: 400 | 401 | 403 | 404 | 409 | 500,
		code: string,
		message: string,
		hint?: string,
	) {
		super(message);
		this.name = "DomainError";
		this.status = status;
		this.code = code;
		this.hint = hint;
	}
}

export function normalizePairingCode(raw: string): string {
	return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function validateMachineId(raw: string): string {
	const slug = raw.trim().toLowerCase();
	if (!MACHINE_ID_RE.test(slug)) {
		throw new DomainError(
			400,
			"invalid_arguments",
			"machine_id must start with [a-z0-9] and contain only lowercase letters, digits, hyphens, or underscores (max 64 chars).",
		);
	}
	return slug;
}

function randomHex(byteLength: number): string {
	const bytes = new Uint8Array(byteLength);
	crypto.getRandomValues(bytes);
	let hex = "";
	for (const b of bytes) {
		hex += b.toString(16).padStart(2, "0");
	}
	return hex;
}

function generatePairingCode(): { code: string; codeHint: string } {
	const bytes = new Uint8Array(12);
	crypto.getRandomValues(bytes);
	let raw = "";
	for (const b of bytes) {
		raw += PAIRING_ALPHABET.charAt(b & 31);
	}
	const formatted = `RT-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
	const hint = `RT-${raw.slice(0, 2)}**`;
	return { code: formatted, codeHint: hint };
}

export interface PairingCodeCreatedResult {
	code_id: string;
	code: string;
	code_hint: string;
	suggested_machine_id: string | null;
	suggested_display_name: string | null;
	created_at: number;
	expires_at: number;
	expires_in_secs: number;
}

export async function createPairingCode(
	env: Env,
	opts: {
		suggestedMachineId?: string | null;
		suggestedDisplayName?: string | null;
		expiresMinutes?: number | null;
		createdBy: string;
	},
): Promise<PairingCodeCreatedResult> {
	const nowSecs = Math.floor(Date.now() / 1000);
	const minsRaw =
		typeof opts.expiresMinutes === "number" && Number.isFinite(opts.expiresMinutes)
			? Math.trunc(opts.expiresMinutes)
			: 60;
	const expiresMins = Math.max(1, Math.min(10080, minsRaw));
	const expiresInSecs = expiresMins * 60;
	const expiresAt = nowSecs + expiresInSecs;

	const suggestedMachineId =
		opts.suggestedMachineId && opts.suggestedMachineId.trim().length > 0
			? validateMachineId(opts.suggestedMachineId)
			: null;
	const suggestedDisplayName =
		opts.suggestedDisplayName && opts.suggestedDisplayName.trim().length > 0
			? opts.suggestedDisplayName.trim().slice(0, 80)
			: null;

	const codeId = `pair_${randomHex(4)}`;
	const { code, codeHint } = generatePairingCode();
	const codeHash = await sha256Hex(normalizePairingCode(code));

	await env.DB.prepare(
		`INSERT INTO pairing_codes
     (code_id, code_hash, code_hint, suggested_machine_id, suggested_display_name, created_by, created_at, expires_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, CAST(?7 AS INTEGER), CAST(?8 AS INTEGER))`,
	)
		.bind(
			codeId,
			codeHash,
			codeHint,
			suggestedMachineId,
			suggestedDisplayName,
			opts.createdBy,
			nowSecs,
			expiresAt,
		)
		.run();

	return {
		code_id: codeId,
		code,
		code_hint: codeHint,
		suggested_machine_id: suggestedMachineId,
		suggested_display_name: suggestedDisplayName,
		created_at: nowSecs,
		expires_at: expiresAt,
		expires_in_secs: expiresInSecs,
	};
}

export interface PairingCodeListItem {
	code_id: string;
	code_hint: string;
	suggested_machine_id: string | null;
	suggested_display_name: string | null;
	created_by: string;
	created_at: number;
	expires_at: number;
	used_at: number | null;
	used_by_machine_id: string | null;
	status: "active" | "used" | "expired";
}

export async function listPairingCodes(env: Env): Promise<{
	pairing_codes: PairingCodeListItem[];
	server_time: number;
}> {
	const nowSecs = Math.floor(Date.now() / 1000);
	const rows = await env.DB.prepare(
		`SELECT code_id, code_hint, suggested_machine_id, suggested_display_name,
            created_by, created_at, expires_at, used_at, used_by_machine_id
     FROM pairing_codes
     ORDER BY created_at DESC
     LIMIT 50`,
	).all<Record<string, unknown>>();

	const items: PairingCodeListItem[] = rows.results.map((r) => {
		const usedAt = r.used_at === null || r.used_at === undefined ? null : toInt(r.used_at);
		const expiresAt = toInt(r.expires_at);
		const status: "active" | "used" | "expired" =
			usedAt !== null ? "used" : nowSecs >= expiresAt ? "expired" : "active";
		return {
			code_id: String(r.code_id ?? ""),
			code_hint: String(r.code_hint ?? ""),
			suggested_machine_id:
				typeof r.suggested_machine_id === "string" ? r.suggested_machine_id : null,
			suggested_display_name:
				typeof r.suggested_display_name === "string" ? r.suggested_display_name : null,
			created_by: String(r.created_by ?? ""),
			created_at: toInt(r.created_at),
			expires_at: expiresAt,
			used_at: usedAt,
			used_by_machine_id:
				typeof r.used_by_machine_id === "string" ? r.used_by_machine_id : null,
			status,
		};
	});

	return { pairing_codes: items, server_time: nowSecs };
}

export async function revokePairingCode(
	env: Env,
	codeId: string,
): Promise<{ revoked: boolean; code_id: string }> {
	const cleanId = codeId.trim();
	if (!cleanId) {
		throw new DomainError(400, "invalid_arguments", "code_id is required.");
	}
	const res = await env.DB.prepare(
		"DELETE FROM pairing_codes WHERE code_id = ?1 AND used_at IS NULL",
	)
		.bind(cleanId)
		.run();
	return {
		revoked: toInt(res.meta.changes) > 0,
		code_id: cleanId,
	};
}

export async function redeemPairingCode(
	env: Env,
	input: {
		code: string;
		machine_id: string;
		display_name?: string | null;
		os?: string | null;
		git_version?: string | null;
		app_version?: string | null;
	},
): Promise<{
	machine_id: string;
	display_name: string;
	token: string;
	created_at: number;
}> {
	const normalizedCode = normalizePairingCode(input.code);
	if (normalizedCode.length < 8) {
		throw new DomainError(400, "invalid_arguments", "Invalid pairing code format.");
	}
	const machineId = validateMachineId(input.machine_id);
	const displayName =
		input.display_name && input.display_name.trim().length > 0
			? input.display_name.trim().slice(0, 80)
			: machineId;
	const osName =
		input.os && input.os.trim().length > 0 ? input.os.trim().slice(0, 32) : "unknown";
	const gitVersion =
		input.git_version && input.git_version.trim().length > 0
			? input.git_version.trim().slice(0, 64)
			: null;
	const appVersion =
		input.app_version && input.app_version.trim().length > 0
			? input.app_version.trim().slice(0, 32)
			: "1.9.0";

	const nowSecs = Math.floor(Date.now() / 1000);
	const defaultInterval = Math.max(60, toInt(env.DEFAULT_SCAN_INTERVAL_SECS, 1800));
	const codeHash = await sha256Hex(normalizedCode);

	const consumeRes = await env.DB.prepare(
		`UPDATE pairing_codes
     SET used_at = CAST(?1 AS INTEGER), used_by_machine_id = ?2
     WHERE code_hash = ?3 AND used_at IS NULL AND expires_at > CAST(?1 AS INTEGER)`,
	)
		.bind(nowSecs, machineId, codeHash)
		.run();

	if (toInt(consumeRes.meta.changes) !== 1) {
		throw new DomainError(401, "unauthorized", "Invalid, expired, or already-used pairing code.");
	}

	const bearerToken = `rtk_${randomHex(32)}`;
	const tokenHash = await sha256Hex(bearerToken);

	await env.DB.batch([
		env.DB.prepare(
			`INSERT INTO machine_tokens (token_hash, machine_id, label, created_at)
       VALUES (?1, ?2, ?3, CAST(?4 AS INTEGER))`,
		).bind(tokenHash, machineId, `Paired ${displayName}`, nowSecs),
		env.DB.prepare(
			`INSERT INTO machines
       (machine_id, display_name, os, git_version, app_version, last_seen_at, last_snapshot_id, scan_interval_secs)
       VALUES (?1, ?2, ?3, ?4, ?5, CAST(?6 AS INTEGER), NULL, CAST(?7 AS INTEGER))
       ON CONFLICT(machine_id) DO UPDATE SET
         display_name = excluded.display_name,
         os = excluded.os,
         git_version = COALESCE(excluded.git_version, machines.git_version),
         app_version = excluded.app_version,
         last_seen_at = MAX(machines.last_seen_at, excluded.last_seen_at)`,
		).bind(machineId, displayName, osName, gitVersion, appVersion, nowSecs, defaultInterval),
	]);

	return {
		machine_id: machineId,
		display_name: displayName,
		token: bearerToken,
		created_at: nowSecs,
	};
}

export async function updateMachineMeta(
	env: Env,
	machineIdRaw: string,
	updates: { display_name?: string | null; scan_interval_secs?: number | null },
): Promise<{ machine_id: string; display_name: string; scan_interval_secs: number }> {
	const machineId = validateMachineId(machineIdRaw);
	const existing = await env.DB.prepare(
		"SELECT display_name, scan_interval_secs FROM machines WHERE machine_id = ?1",
	)
		.bind(machineId)
		.first<{ display_name: string; scan_interval_secs: unknown }>();
	if (!existing) {
		throw new DomainError(404, "not_found", `Machine '${machineId}' was not found.`);
	}

	const hasName = updates.display_name !== undefined && updates.display_name !== null;
	const hasInterval =
		updates.scan_interval_secs !== undefined && updates.scan_interval_secs !== null;
	if (!hasName && !hasInterval) {
		throw new DomainError(
			400,
			"invalid_arguments",
			"Provide at least display_name or scan_interval_secs.",
		);
	}

	let nextName = existing.display_name;
	if (hasName) {
		const trimmed = (updates.display_name ?? "").trim();
		if (!trimmed) {
			throw new DomainError(400, "invalid_arguments", "display_name must not be empty.");
		}
		nextName = trimmed.slice(0, 80);
	}

	let nextInterval = Math.max(
		60,
		toInt(existing.scan_interval_secs, toInt(env.DEFAULT_SCAN_INTERVAL_SECS, 1800)),
	);
	if (hasInterval) {
		const val = Number(updates.scan_interval_secs);
		if (!Number.isFinite(val) || val < 60 || val > 86400) {
			throw new DomainError(
				400,
				"invalid_arguments",
				"scan_interval_secs must be between 60 and 86400.",
			);
		}
		nextInterval = Math.trunc(val);
	}

	await env.DB.prepare(
		`UPDATE machines
     SET display_name = ?1, scan_interval_secs = CAST(?2 AS INTEGER)
     WHERE machine_id = ?3`,
	)
		.bind(nextName, nextInterval, machineId)
		.run();

	return {
		machine_id: machineId,
		display_name: nextName,
		scan_interval_secs: nextInterval,
	};
}

export async function revokeMachineTokens(
	env: Env,
	machineIdRaw: string,
): Promise<{
	machine_id: string;
	revoked_count: number;
	has_static_env_token: boolean;
	note: string | null;
}> {
	const machineId = validateMachineId(machineIdRaw);
	const nowSecs = Math.floor(Date.now() / 1000);
	const hasStatic = parseMachineTokens(env.MACHINE_TOKENS_JSON).has(machineId);

	const res = await env.DB.prepare(
		`UPDATE machine_tokens
     SET revoked_at = CAST(?1 AS INTEGER)
     WHERE machine_id = ?2 AND revoked_at IS NULL`,
	)
		.bind(nowSecs, machineId)
		.run();

	const revokedCount = toInt(res.meta.changes);
	const note = hasStatic
		? "Machine also has a static hash in Wrangler secret MACHINE_TOKENS_JSON; run scripts/rotate-token.ps1 or update the secret to disable the static token."
		: null;

	return {
		machine_id: machineId,
		revoked_count: revokedCount,
		has_static_env_token: hasStatic,
		note,
	};
}

export async function removeMachine(
	env: Env,
	machineIdRaw: string,
): Promise<{
	machine_id: string;
	removed: boolean;
	deleted_snapshots: number;
	revoked_tokens: number;
	has_static_env_token: boolean;
}> {
	const machineId = validateMachineId(machineIdRaw);
	const hasStatic = parseMachineTokens(env.MACHINE_TOKENS_JSON).has(machineId);

	const machineRow = await env.DB.prepare("SELECT machine_id FROM machines WHERE machine_id = ?1")
		.bind(machineId)
		.first<{ machine_id: string }>();
	const snapCountRow = await env.DB.prepare(
		"SELECT COUNT(*) AS cnt FROM snapshots WHERE machine_id = ?1",
	)
		.bind(machineId)
		.first<{ cnt: unknown }>();
	const tokenCountRow = await env.DB.prepare(
		"SELECT COUNT(*) AS cnt FROM machine_tokens WHERE machine_id = ?1 AND revoked_at IS NULL",
	)
		.bind(machineId)
		.first<{ cnt: unknown }>();

	await env.DB.batch([
		env.DB.prepare("DELETE FROM machine_tokens WHERE machine_id = ?1").bind(machineId),
		env.DB.prepare("DELETE FROM latest_repo_state WHERE machine_id = ?1").bind(machineId),
		env.DB.prepare("DELETE FROM repo_snapshots WHERE machine_id = ?1").bind(machineId),
		env.DB.prepare("DELETE FROM snapshots WHERE machine_id = ?1").bind(machineId),
		env.DB.prepare("DELETE FROM attention_items WHERE machine_id = ?1").bind(machineId),
		env.DB.prepare("DELETE FROM machines WHERE machine_id = ?1").bind(machineId),
	]);

	return {
		machine_id: machineId,
		removed: Boolean(machineRow),
		deleted_snapshots: toInt(snapCountRow?.cnt),
		revoked_tokens: toInt(tokenCountRow?.cnt),
		has_static_env_token: hasStatic,
	};
}

const ATTENTION_CONFIG_BOUNDS: Record<
	Exclude<keyof AttentionThresholds, "default_scan_interval_secs">,
	{ min: number; max: number }
> = {
	unpushed_days: { min: 1, max: 365 },
	dirty_default_days: { min: 1, max: 365 },
	old_stash_days: { min: 1, max: 365 },
	idle_worktree_days: { min: 1, max: 365 },
	far_behind_commits: { min: 1, max: 10000 },
	pr_waiting_days: { min: 1, max: 365 },
	stale_machine_intervals: { min: 1, max: 100 },
};

export async function getAttentionConfigData(env: Env): Promise<{ thresholds: AttentionThresholds }> {
	const defaultInterval = Math.max(60, toInt(env.DEFAULT_SCAN_INTERVAL_SECS, 1800));
	const thresholds = await loadThresholds(env.DB, defaultInterval);
	return { thresholds };
}

export async function updateAttentionConfigData(
	env: Env,
	updates: Partial<Record<Exclude<keyof AttentionThresholds, "default_scan_interval_secs">, number | null | undefined>>,
): Promise<{ thresholds: AttentionThresholds; recomputed_items: number }> {
	const stmts: D1PreparedStatement[] = [];
	for (const [key, bounds] of Object.entries(ATTENTION_CONFIG_BOUNDS)) {
		const rawVal = updates[key as keyof typeof ATTENTION_CONFIG_BOUNDS];
		if (rawVal === undefined || rawVal === null) continue;
		const val = Number(rawVal);
		if (!Number.isFinite(val) || Math.trunc(val) < bounds.min || Math.trunc(val) > bounds.max) {
			throw new DomainError(
				400,
				"invalid_arguments",
				`${key} must be an integer between ${bounds.min} and ${bounds.max}.`,
			);
		}
		stmts.push(
			env.DB.prepare(
				`INSERT INTO attention_config (key, value_int)
         VALUES (?1, CAST(?2 AS INTEGER))
         ON CONFLICT(key) DO UPDATE SET value_int = excluded.value_int`,
			).bind(key, Math.trunc(val)),
		);
	}

	if (stmts.length === 0) {
		throw new DomainError(
			400,
			"invalid_arguments",
			"Provide at least one attention threshold field to update.",
		);
	}

	await env.DB.batch(stmts);
	const nowSecs = Math.floor(Date.now() / 1000);
	const defaultInterval = Math.max(60, toInt(env.DEFAULT_SCAN_INTERVAL_SECS, 1800));
	await recomputeAllAttention(env.DB, nowSecs, defaultInterval);

	const thresholds = await loadThresholds(env.DB, defaultInterval);
	const cntRow = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM attention_items").first<{
		cnt: unknown;
	}>();
	return {
		thresholds,
		recomputed_items: toInt(cntRow?.cnt),
	};
}
