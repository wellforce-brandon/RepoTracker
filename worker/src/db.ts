import type { RepoState } from "./types";

export function toInt(value: unknown, fallback = 0): number {
	if (typeof value === "number" && Number.isFinite(value)) {
		return Math.trunc(value);
	}
	if (typeof value === "string" && value.trim().length > 0) {
		const n = Number(value);
		if (Number.isFinite(n)) return Math.trunc(n);
	}
	return fallback;
}

export function toNullableInt(value: unknown): number | null {
	if (value === null || value === undefined) return null;
	if (typeof value === "number" && Number.isFinite(value)) {
		return Math.trunc(value);
	}
	if (typeof value === "string" && value.trim().length > 0) {
		const n = Number(value);
		if (Number.isFinite(n)) return Math.trunc(n);
	}
	return null;
}

export function parseRepoStateJson(raw: unknown): RepoState | null {
	if (typeof raw !== "string") return null;
	try {
		return JSON.parse(raw) as RepoState;
	} catch {
		return null;
	}
}

export function clampLimit(raw: unknown, defaultLimit = 25, maxLimit = 100): number {
	const parsed = toNullableInt(raw);
	if (parsed === null || parsed < 1) return defaultLimit;
	return Math.min(parsed, maxLimit);
}

export function encodeOffsetCursor(offset: number): string {
	return String(Math.max(0, Math.trunc(offset)));
}

export function decodeOffsetCursor(raw: unknown): number {
	if (typeof raw !== "string" || raw.trim() === "" || raw === "null") {
		return 0;
	}
	const n = Number.parseInt(raw, 10);
	if (!Number.isFinite(n) || n < 0) return 0;
	return n;
}
