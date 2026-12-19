import { describe, expect, it } from "vitest";
import { buildNamedPageKeys, clampPage, slicePage } from "./pagination";

describe("pagination helpers", () => {
	it("returns empty array when no items exist", () => {
		expect(buildNamedPageKeys([], 5, (x: string) => x)).toEqual([]);
		expect(slicePage([], 0, 5)).toEqual([]);
	});

	it("clamps page numbers within bounds", () => {
		expect(clampPage(-3, 4)).toBe(0);
		expect(clampPage(2, 4)).toBe(2);
		expect(clampPage(99, 4)).toBe(3);
		expect(clampPage(5, 0)).toBe(0);
	});

	it("builds single page descriptor with label 1", () => {
		const pages = buildNamedPageKeys(["alpha", "beta"], 5, (x) => x);
		expect(pages).toEqual([{ pageIndex: 0, start: 0, end: 2, label: "1" }]);
	});

	it("builds alpha range labels across multiple pages", () => {
		const items = ["alpha", "bravo", "charlie", "delta", "echo", "zulu"];
		const pages = buildNamedPageKeys(items, 2, (x) => x, "alpha");
		expect(pages.map((p) => p.label)).toEqual(["A-B", "C-D", "E-Z"]);
	});

	it("falls back to numeric labels when range labels collide", () => {
		const items = ["repo-1", "repo-2", "repo-3", "repo-4"];
		const pages = buildNamedPageKeys(items, 2, (x) => x, "alpha");
		expect(pages.map((p) => p.label)).toEqual(["1", "2"]);
	});

	it("supports raw range labels for date buckets", () => {
		const items = ["Now", "2h", "3d", "14d"];
		const pages = buildNamedPageKeys(items, 2, (x) => x, "raw");
		expect(pages.map((p) => p.label)).toEqual(["Now-2h", "3d-14d"]);
	});

	it("slices requested page safely", () => {
		const items = [1, 2, 3, 4, 5];
		expect(slicePage(items, 1, 2)).toEqual([3, 4]);
		expect(slicePage(items, 99, 2)).toEqual([5]);
	});
});
