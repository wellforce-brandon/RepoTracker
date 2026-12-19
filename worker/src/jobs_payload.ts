import { DomainError } from "./enrollment";
import { sanitizeHandoffDir } from "./handoff";
import type { RemoteJobAction, RemoteJobPayload } from "./jobs_types";

const MAX_REPO_KEYS = 100;
const MAX_TITLE_CHARS = 160;
const MAX_SLUG_CHARS = 100;
const MAX_REL_PATH_CHARS = 400;
const MAX_WORKTREE_HINT_CHARS = 160;
const SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/;
const DRIVE_PREFIX_RE = /^[A-Za-z]:/;

function hasControlChars(raw: string): boolean {
	for (let i = 0; i < raw.length; i += 1) {
		const code = raw.charCodeAt(i);
		if (code < 0x20 || code === 0x7f) return true;
	}
	return false;
}

function normalizeOptionalSlug(field: string, raw: unknown): string | undefined {
	if (raw === undefined || raw === null) return undefined;
	if (typeof raw !== "string") {
		throw new DomainError(400, "invalid_arguments", `payload.${field} must be a string.`);
	}
	const trimmed = raw.trim();
	if (!trimmed) return undefined;
	if (trimmed.length > MAX_SLUG_CHARS || !SLUG_RE.test(trimmed)) {
		throw new DomainError(
			400,
			"invalid_arguments",
			`payload.${field} must match [A-Za-z0-9._:/-] (max ${MAX_SLUG_CHARS} chars).`,
		);
	}
	return trimmed;
}

function normalizeRepoKey(raw: unknown): string {
	if (typeof raw !== "string") {
		throw new DomainError(400, "invalid_arguments", "payload.repo_key is required.");
	}
	if (hasControlChars(raw)) {
		throw new DomainError(
			400,
			"invalid_arguments",
			"payload.repo_key must not contain control characters.",
		);
	}
	const repoKey = raw.trim().toLowerCase();
	if (!repoKey || repoKey.length > 300) {
		throw new DomainError(
			400,
			"invalid_arguments",
			"payload.repo_key must be a non-empty string (max 300 chars).",
		);
	}
	return repoKey;
}

function normalizeRelPlanPath(raw: unknown): string {
	if (typeof raw !== "string") {
		throw new DomainError(400, "invalid_arguments", "payload.rel_path is required.");
	}
	if (hasControlChars(raw)) {
		throw new DomainError(
			400,
			"invalid_arguments",
			"payload.rel_path must not contain control characters.",
		);
	}
	const trimmed = raw.trim();
	if (!trimmed || trimmed.length > MAX_REL_PATH_CHARS) {
		throw new DomainError(
			400,
			"invalid_arguments",
			`payload.rel_path must be a relative .md path (max ${MAX_REL_PATH_CHARS} chars).`,
		);
	}
	if (trimmed.startsWith("/") || trimmed.startsWith("\\") || DRIVE_PREFIX_RE.test(trimmed)) {
		throw new DomainError(
			400,
			"invalid_arguments",
			"payload.rel_path must be a relative path without leading slash or drive prefix.",
		);
	}
	const normalized = trimmed.replaceAll("\\", "/");
	if (!normalized.toLowerCase().endsWith(".md")) {
		throw new DomainError(
			400,
			"invalid_arguments",
			"payload.rel_path must point to a Markdown (.md) file.",
		);
	}
	const segments = normalized.split("/");
	for (const seg of segments) {
		if (!seg || seg === "." || seg === ".." || seg.includes("..")) {
			throw new DomainError(
				400,
				"invalid_arguments",
				"payload.rel_path must not contain empty, '.', or '..' path segments.",
			);
		}
	}
	return normalized;
}

function normalizeSourceWorktree(raw: unknown): string | undefined {
	if (raw === undefined || raw === null) return undefined;
	if (typeof raw !== "string") {
		throw new DomainError(400, "invalid_arguments", "payload.source_worktree must be a string.");
	}
	if (hasControlChars(raw)) {
		throw new DomainError(
			400,
			"invalid_arguments",
			"payload.source_worktree must not contain control characters.",
		);
	}
	const trimmed = raw.trim();
	if (!trimmed) return undefined;
	if (
		trimmed.length > MAX_WORKTREE_HINT_CHARS ||
		trimmed === "." ||
		trimmed === ".." ||
		trimmed.includes("..") ||
		trimmed.includes("/") ||
		trimmed.includes("\\") ||
		trimmed.includes(":")
	) {
		throw new DomainError(
			400,
			"invalid_arguments",
			`payload.source_worktree must be a safe worktree name segment (max ${MAX_WORKTREE_HINT_CHARS} chars).`,
		);
	}
	return trimmed;
}

function normalizeReadPlanPayload(obj: Record<string, unknown>): RemoteJobPayload {
	const allowedKeys = new Set(["repo_key", "rel_path", "source_worktree"]);
	for (const key of Object.keys(obj)) {
		if (!allowedKeys.has(key)) {
			throw new DomainError(
				400,
				"invalid_arguments",
				`Unsupported payload field '${key}' for action 'read_plan_file'.`,
			);
		}
	}
	const out: RemoteJobPayload = {
		repo_key: normalizeRepoKey(obj.repo_key),
		rel_path: normalizeRelPlanPath(obj.rel_path),
	};
	const wt = normalizeSourceWorktree(obj.source_worktree);
	if (wt) {
		out.source_worktree = wt;
	}
	return out;
}

function normalizeLaunchT3Payload(obj: Record<string, unknown>): RemoteJobPayload {
	const allowedKeys = new Set([
		"repo_key",
		"title",
		"handoff_dir",
		"save_handoff_file",
		"provider",
		"model",
	]);
	for (const key of Object.keys(obj)) {
		if (!allowedKeys.has(key)) {
			throw new DomainError(
				400,
				"invalid_arguments",
				`Unsupported payload field '${key}' for action 'launch_t3_handoff'.`,
			);
		}
	}
	const out: RemoteJobPayload = { repo_key: normalizeRepoKey(obj.repo_key) };
	if (obj.title !== undefined && obj.title !== null) {
		if (typeof obj.title !== "string" || hasControlChars(obj.title)) {
			throw new DomainError(
				400,
				"invalid_arguments",
				"payload.title must be a string without control characters.",
			);
		}
		const cleanTitle = obj.title.trim();
		if (cleanTitle.length > MAX_TITLE_CHARS) {
			throw new DomainError(
				400,
				"invalid_arguments",
				`payload.title exceeds max of ${MAX_TITLE_CHARS} chars.`,
			);
		}
		if (cleanTitle) out.title = cleanTitle;
	}
	if (obj.handoff_dir !== undefined && obj.handoff_dir !== null) {
		if (typeof obj.handoff_dir !== "string") {
			throw new DomainError(400, "invalid_arguments", "payload.handoff_dir must be a string.");
		}
		const sanitized = sanitizeHandoffDir(obj.handoff_dir);
		if (!sanitized) {
			throw new DomainError(
				400,
				"invalid_arguments",
				"payload.handoff_dir must be a safe relative folder.",
			);
		}
		out.handoff_dir = sanitized;
	}
	if (obj.save_handoff_file !== undefined && obj.save_handoff_file !== null) {
		if (typeof obj.save_handoff_file !== "boolean") {
			throw new DomainError(
				400,
				"invalid_arguments",
				"payload.save_handoff_file must be a boolean.",
			);
		}
		out.save_handoff_file = obj.save_handoff_file;
	}
	const provider = normalizeOptionalSlug("provider", obj.provider);
	const model = normalizeOptionalSlug("model", obj.model);
	if ((provider && !model) || (!provider && model)) {
		throw new DomainError(
			400,
			"invalid_arguments",
			"payload.provider and payload.model must both be set or both omitted.",
		);
	}
	if (provider && model) {
		out.provider = provider;
		out.model = model;
	}
	return out;
}

export function normalizePayload(action: RemoteJobAction, raw: unknown): RemoteJobPayload {
	if (action === "launch_t3_handoff") {
		if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
			throw new DomainError(
				400,
				"invalid_arguments",
				"payload with repo_key is required for launch_t3_handoff.",
			);
		}
		return normalizeLaunchT3Payload(raw as Record<string, unknown>);
	}
	if (action === "read_plan_file") {
		if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
			throw new DomainError(
				400,
				"invalid_arguments",
				"payload with repo_key and rel_path is required for read_plan_file.",
			);
		}
		return normalizeReadPlanPayload(raw as Record<string, unknown>);
	}
	if (raw === undefined || raw === null) {
		return {};
	}
	if (typeof raw !== "object" || Array.isArray(raw)) {
		throw new DomainError(400, "invalid_arguments", "payload must be a JSON object.");
	}
	const obj = raw as Record<string, unknown>;
	const allowedKeys =
		action === "pull_safe"
			? new Set(["repo_keys", "fetch"])
			: action === "self_update"
				? new Set(["check_only"])
				: new Set(["fetch"]);
	for (const key of Object.keys(obj)) {
		if (!allowedKeys.has(key)) {
			throw new DomainError(
				400,
				"invalid_arguments",
				`Unsupported payload field '${key}' for action '${action}'.`,
			);
		}
	}

	const out: RemoteJobPayload = {};
	if (action === "self_update") {
		if (obj.check_only !== undefined && obj.check_only !== null) {
			if (typeof obj.check_only !== "boolean") {
				throw new DomainError(400, "invalid_arguments", "payload.check_only must be a boolean.");
			}
			out.check_only = obj.check_only;
		}
		return out;
	}
	if (obj.fetch !== undefined && obj.fetch !== null) {
		if (typeof obj.fetch !== "boolean") {
			throw new DomainError(400, "invalid_arguments", "payload.fetch must be a boolean.");
		}
		out.fetch = obj.fetch;
	}

	if (action === "pull_safe" && obj.repo_keys !== undefined && obj.repo_keys !== null) {
		if (!Array.isArray(obj.repo_keys)) {
			throw new DomainError(
				400,
				"invalid_arguments",
				"payload.repo_keys must be an array of strings.",
			);
		}
		if (obj.repo_keys.length > MAX_REPO_KEYS) {
			throw new DomainError(
				400,
				"invalid_arguments",
				`payload.repo_keys exceeds max of ${MAX_REPO_KEYS} entries.`,
			);
		}
		const seen = new Set<string>();
		const keys: string[] = [];
		for (const item of obj.repo_keys) {
			if (typeof item !== "string") {
				throw new DomainError(
					400,
					"invalid_arguments",
					"payload.repo_keys entries must be strings.",
				);
			}
			const clean = item.trim().toLowerCase();
			if (!clean || clean.length > 300) {
				throw new DomainError(
					400,
					"invalid_arguments",
					"payload.repo_keys entries must be non-empty strings (max 300 chars).",
				);
			}
			if (!seen.has(clean)) {
				seen.add(clean);
				keys.push(clean);
			}
		}
		if (keys.length > 0) {
			out.repo_keys = keys;
		}
	}

	return out;
}
