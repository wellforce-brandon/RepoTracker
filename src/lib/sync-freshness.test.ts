import { describe, expect, it } from "vitest";
import {
	collectFreshRepoPaths,
	DEFAULT_SKIP_SYNC_HOURS,
	isTimestampRecent,
	parseSkipSyncHours,
} from "./sync-freshness";

describe("sync-freshness helpers", () => {
	it("parses skip_sync_hours with default fallback and clamping", () => {
		expect(parseSkipSyncHours(null)).toBe(DEFAULT_SKIP_SYNC_HOURS);
		expect(parseSkipSyncHours(undefined)).toBe(DEFAULT_SKIP_SYNC_HOURS);
		expect(parseSkipSyncHours("")).toBe(DEFAULT_SKIP_SYNC_HOURS);
		expect(parseSkipSyncHours("abc")).toBe(DEFAULT_SKIP_SYNC_HOURS);
		expect(parseSkipSyncHours("-2")).toBe(DEFAULT_SKIP_SYNC_HOURS);
		expect(parseSkipSyncHours("0")).toBe(0);
		expect(parseSkipSyncHours("3")).toBe(3);
		expect(parseSkipSyncHours("999")).toBe(168);
	});

	it("checks timestamp recency against threshold hours", () => {
		const nowMs = Date.parse("2026-12-18T16:00:00.000Z");
		expect(isTimestampRecent("2026-12-18T14:30:00.000Z", 3, nowMs)).toBe(true);
		expect(isTimestampRecent("2026-12-18T13:00:00.000Z", 3, nowMs)).toBe(false);
		expect(isTimestampRecent("2026-12-18T11:00:00.000Z", 3, nowMs)).toBe(false);
		expect(isTimestampRecent("2026-12-18T15:59:00.000Z", 0, nowMs)).toBe(false);
		expect(isTimestampRecent("2026-12-18T17:00:00.000Z", 3, nowMs)).toBe(false);
		expect(isTimestampRecent("not-a-date", 3, nowMs)).toBe(false);
		expect(isTimestampRecent(null, 3, nowMs)).toBe(false);
	});

	it("collects only paths scanned inside the freshness window", () => {
		const nowMs = Date.parse("2026-12-18T16:00:00.000Z");
		const map = new Map<string, string>([
			["C:\\Github\\fresh-a", "2026-12-18T15:00:00.000Z"],
			["C:\\Github\\stale-b", "2026-12-18T12:00:00.000Z"],
			["C:\\Github\\fresh-c", "2026-12-18T13:00:00.001Z"],
		]);
		expect(collectFreshRepoPaths(map, 3, nowMs)).toEqual([
			"C:\\Github\\fresh-a",
			"C:\\Github\\fresh-c",
		]);
		expect(collectFreshRepoPaths(map, 0, nowMs)).toEqual([]);
	});
});
