export const DEFAULT_SKIP_SYNC_HOURS = 3;
const MAX_SKIP_SYNC_HOURS = 168;
const MS_PER_HOUR = 3_600_000;

export function parseSkipSyncHours(raw: string | null | undefined): number {
	if (raw === null || raw === undefined) return DEFAULT_SKIP_SYNC_HOURS;
	const trimmed = raw.trim();
	if (trimmed.length === 0) return DEFAULT_SKIP_SYNC_HOURS;
	const parsed = Number.parseInt(trimmed, 10);
	if (!Number.isFinite(parsed) || parsed < 0) return DEFAULT_SKIP_SYNC_HOURS;
	return Math.min(parsed, MAX_SKIP_SYNC_HOURS);
}

export function isTimestampRecent(
	isoTimestamp: string | null | undefined,
	thresholdHours: number,
	nowMs = Date.now(),
): boolean {
	if (!isoTimestamp || thresholdHours <= 0) return false;
	const parsedMs = Date.parse(isoTimestamp);
	if (!Number.isFinite(parsedMs)) return false;
	const ageMs = nowMs - parsedMs;
	return ageMs >= 0 && ageMs < thresholdHours * MS_PER_HOUR;
}

export function collectFreshRepoPaths(
	latestByPath: ReadonlyMap<string, string>,
	thresholdHours: number,
	nowMs = Date.now(),
): string[] {
	if (thresholdHours <= 0) return [];
	const fresh: string[] = [];
	for (const [path, scannedAt] of latestByPath.entries()) {
		if (isTimestampRecent(scannedAt, thresholdHours, nowMs)) {
			fresh.push(path);
		}
	}
	return fresh;
}
