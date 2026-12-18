import { describe, expect, it } from "vitest";
import {
	getRepoPinKey,
	normalizeGithubUrlToKey,
	parsePinnedReposJson,
	partitionPinned,
	togglePinnedKey,
} from "./pinned-repos";

describe("pinned-repos helpers", () => {
	it("normalizes GitHub URLs and derives stable pin keys", () => {
		expect(normalizeGithubUrlToKey("https://github.com/BoardPandas/TCG.git")).toBe(
			"github.com/boardpandas/tcg",
		);
		expect(normalizeGithubUrlToKey("not-a-url")).toBeNull();
		expect(
			getRepoPinKey({
				repoKey: "GitHub.com/Org/App",
				githubUrl: "https://github.com/other/repo",
				name: "app",
			}),
		).toBe("github.com/org/app");
		expect(
			getRepoPinKey({
				repoKey: null,
				githubUrl: "https://github.com/Org/Fallback/",
				name: "fallback",
			}),
		).toBe("github.com/org/fallback");
		expect(getRepoPinKey({ repoKey: null, githubUrl: null, name: "LocalOnly" })).toBe(
			"name:localonly",
		);
	});

	it("parses, deduplicates, toggles, and stably partitions pinned items", () => {
		expect(parsePinnedReposJson('["A", " a ", "", 42, "b"]')).toEqual(["a", "b"]);
		expect(parsePinnedReposJson("invalid")).toEqual([]);
		expect(togglePinnedKey(["a"], "B")).toEqual(["a", "b"]);
		expect(togglePinnedKey(["a", "b"], "A")).toEqual(["b"]);

		const rows = [
			{ id: 1, name: "alpha" },
			{ id: 2, name: "beta" },
			{ id: 3, name: "gamma" },
			{ id: 4, name: "delta" },
		];
		const pinned = new Set(["gamma", "alpha"]);
		expect(partitionPinned(rows, (r) => pinned.has(r.name)).map((r) => r.name)).toEqual([
			"alpha",
			"gamma",
			"beta",
			"delta",
		]);
	});
});
