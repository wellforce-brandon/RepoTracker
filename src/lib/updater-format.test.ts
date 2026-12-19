import { describe, expect, it } from "vitest";
import {
	computeProgressPercent,
	describeRestartSource,
	formatByteCount,
	formatDelayRemaining,
	friendlyUpdaterError,
	shouldAutoInstallUpdate,
} from "./updater-format";

describe("updater formatting helpers", () => {
	it("formats byte sizes readably", () => {
		expect(formatByteCount(0)).toBe("0 B");
		expect(formatByteCount(512)).toBe("512 B");
		expect(formatByteCount(2048)).toBe("2.0 KB");
		expect(formatByteCount(5 * 1024 * 1024)).toBe("5.0 MB");
	});

	it("computes clamped progress percentages", () => {
		expect(computeProgressPercent(0, null)).toBeNull();
		expect(computeProgressPercent(0, 0)).toBeNull();
		expect(computeProgressPercent(50, 200)).toBe(25);
		expect(computeProgressPercent(300, 200)).toBe(100);
	});

	it("translates missing manifest errors cleanly", () => {
		expect(
			friendlyUpdaterError(new Error("Could not fetch a valid release JSON from the remote")),
		).toContain("No published update manifest");
		expect(friendlyUpdaterError("signature mismatch")).toBe("signature mismatch");
	});

	it("guards auto-install against disabled, busy, pending restart, and already-attempted versions", () => {
		expect(
			shouldAutoInstallUpdate({
				enforceAutoUpdate: false,
				status: "available",
				availableVersion: "1.19.1",
				attemptedVersion: null,
				isBusy: false,
			}),
		).toBe(false);
		expect(
			shouldAutoInstallUpdate({
				enforceAutoUpdate: true,
				status: "available",
				availableVersion: "1.19.1",
				attemptedVersion: null,
				isBusy: false,
			}),
		).toBe(true);
		expect(
			shouldAutoInstallUpdate({
				enforceAutoUpdate: true,
				status: "available",
				availableVersion: "1.19.1",
				attemptedVersion: "1.19.1",
				isBusy: false,
			}),
		).toBe(false);
		expect(
			shouldAutoInstallUpdate({
				enforceAutoUpdate: true,
				status: "available",
				availableVersion: "1.19.1",
				attemptedVersion: null,
				isBusy: true,
			}),
		).toBe(false);
		expect(
			shouldAutoInstallUpdate({
				enforceAutoUpdate: true,
				status: "available",
				availableVersion: "1.19.1",
				attemptedVersion: null,
				isBusy: false,
				hasPendingRestart: true,
			}),
		).toBe(false);
		expect(
			shouldAutoInstallUpdate({
				enforceAutoUpdate: true,
				status: "up_to_date",
				availableVersion: null,
				attemptedVersion: null,
				isBusy: false,
			}),
		).toBe(false);
	});

	it("formats remaining delay durations cleanly", () => {
		const now = 1_000_000;
		expect(formatDelayRemaining(now, now)).toBe("moments");
		expect(formatDelayRemaining(now - 5_000, now)).toBe("moments");
		expect(formatDelayRemaining(now + 45_000, now)).toBe("45s");
		expect(formatDelayRemaining(now + 300_000, now)).toBe("5m");
		expect(formatDelayRemaining(now + 272_000, now)).toBe("4m 32s");
	});

	it("describes restart sources with user-facing labels", () => {
		expect(describeRestartSource("auto")).toBe("Enforce Auto-Update");
		expect(describeRestartSource("remote")).toBe("Remote update request");
		expect(describeRestartSource("manual")).toBe("Manual update");
	});
});
