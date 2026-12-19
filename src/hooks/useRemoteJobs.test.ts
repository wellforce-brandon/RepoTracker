import { describe, expect, it } from "vitest";
import { mergeJobWarning, shouldTriggerJobCompleted } from "./useRemoteJobs";

describe("useRemoteJobs helpers", () => {
	it("should trigger completion reload for terminal execution outcomes only", () => {
		expect(shouldTriggerJobCompleted("succeeded")).toBe(true);
		expect(shouldTriggerJobCompleted("partial")).toBe(true);
		expect(shouldTriggerJobCompleted("failed")).toBe(true);
		expect(shouldTriggerJobCompleted("completed_late")).toBe(true);

		expect(shouldTriggerJobCompleted("pending")).toBe(false);
		expect(shouldTriggerJobCompleted("running")).toBe(false);
		expect(shouldTriggerJobCompleted("cancelled")).toBe(false);
		expect(shouldTriggerJobCompleted("expired")).toBe(false);
	});

	it("should preserve and deduplicate warnings across multi-machine queueing", () => {
		const warnA = "Machine 'pendragon' agent appears offline.";
		const warnB = "Machine 'laptop' agent appears offline.";

		expect(mergeJobWarning(warnA, null, true)).toBe(warnA);
		expect(mergeJobWarning(warnA, null, false)).toBeNull();
		expect(mergeJobWarning(warnA, warnB, true)).toBe(`${warnA} ${warnB}`);
		expect(mergeJobWarning(warnA, warnA, true)).toBe(warnA);
		expect(mergeJobWarning(warnA, warnB, false)).toBe(warnB);
	});
});
