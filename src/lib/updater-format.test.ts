import { describe, expect, it } from "vitest";
import {
	computeProgressPercent,
	formatByteCount,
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

	it("guards auto-install against disabled, busy, and already-attempted versions", () => {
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
				status: "up_to_date",
				availableVersion: null,
				attemptedVersion: null,
				isBusy: false,
			}),
		).toBe(false);
	});
});
