import { describe, expect, it } from "vitest";
import type { RepoRow } from "@/hooks/useRepos";
import {
	buildCompareGroups,
	countGithubOnlyRepos,
	filterMachinesForCompare,
	sortCompareGroupsWithPins,
} from "./compare";

function makeRepo(overrides: Partial<RepoRow> = {}): RepoRow {
	return {
		id: 1,
		name: "tcg",
		localPath: "C:\\Github\\tcg",
		githubUrl: "https://github.com/boardpandas/tcg",
		defaultBranch: "main",
		currentBranch: "main",
		syncStatus: "synced",
		aheadCount: 0,
		behindCount: 0,
		hasUncommitted: false,
		lastCommitDate: null,
		lastCommitMessage: null,
		primaryLanguage: null,
		description: null,
		cloneUrl: null,
		notes: null,
		tags: [],
		repoKey: "github.com/boardpandas/tcg",
		lastCommitSha: "abc111",
		...overrides,
	};
}

describe("buildCompareGroups", () => {
	it("marks identical clean repos across machines as synced with no diffs", () => {
		const groups = buildCompareGroups([
			{ machineId: "colt-shine", displayName: "Colt-Shine", repos: [makeRepo()] },
			{
				machineId: "pendragon",
				displayName: "Pendragon",
				repos: [makeRepo({ id: -1, localPath: "/home/brandon/Repos/tcg" })],
			},
		]);
		expect(groups).toHaveLength(1);
		expect(groups[0]?.differs).toBe(false);
		expect(groups[0]?.diffReasons).toEqual([]);
		expect(groups[0]?.missingMachines).toEqual([]);
	});

	it("flags branch, SHA, dirty, unpushed, stash, and missing machine differences", () => {
		const groups = buildCompareGroups([
			{
				machineId: "colt-shine",
				displayName: "Colt-Shine",
				repos: [
					makeRepo({ name: "clean-shared", repoKey: "github.com/org/clean-shared" }),
					makeRepo({
						name: "tcg",
						repoKey: "github.com/boardpandas/tcg",
						currentBranch: "main",
						lastCommitSha: "sha-colt",
					}),
					makeRepo({ name: "win-only", repoKey: "github.com/org/win-only" }),
				],
			},
			{
				machineId: "pendragon",
				displayName: "Pendragon",
				repos: [
					makeRepo({ name: "clean-shared", repoKey: "github.com/org/clean-shared" }),
					makeRepo({
						name: "tcg",
						repoKey: "github.com/boardpandas/tcg",
						currentBranch: "feat/x",
						lastCommitSha: "sha-pen",
						aheadCount: 2,
						hasUncommitted: true,
					}),
				],
			},
		]);

		expect(groups.map((g) => g.name)).toEqual(["tcg", "win-only", "clean-shared"]);
		const tcg = groups[0];
		expect(tcg?.differs).toBe(true);
		expect(tcg?.diffReasons).toEqual(["branch", "commit", "unpushed", "dirty"]);

		const winOnly = groups[1];
		expect(winOnly?.differs).toBe(true);
		expect(winOnly?.diffReasons).toEqual(["missing"]);
		expect(winOnly?.missingMachines).toEqual(["Pendragon"]);

		const clean = groups[2];
		expect(clean?.differs).toBe(false);
	});

	it("counts and filters GitHub-only entries while preserving cloned repos on other machines", () => {
		const machines = [
			{
				machineId: "colt-shine",
				displayName: "Colt-Shine",
				repos: [
					makeRepo({
						name: "gh-only",
						repoKey: "github.com/org/gh-only",
						syncStatus: "remote_only",
					}),
					makeRepo({ name: "shared", repoKey: "github.com/org/shared", syncStatus: "remote_only" }),
					makeRepo({
						name: "local-win",
						repoKey: "github.com/org/local-win",
						syncStatus: "synced",
					}),
				],
			},
			{
				machineId: "pendragon",
				displayName: "Pendragon",
				repos: [
					makeRepo({ name: "shared", repoKey: "github.com/org/shared", syncStatus: "synced" }),
				],
			},
		];

		expect(countGithubOnlyRepos(machines)).toBe(2);
		expect(filterMachinesForCompare(machines, false)).toBe(machines);

		const filtered = filterMachinesForCompare(machines, true);
		expect(filtered[0]?.repos.map((r) => r.name)).toEqual(["local-win"]);
		expect(filtered[1]?.repos.map((r) => r.name)).toEqual(["shared"]);

		const groups = buildCompareGroups(filtered);
		expect(groups.map((g) => g.name)).toEqual(["local-win", "shared"]);
	});

	it("floats pinned compare groups to the top while preserving relative ordering", () => {
		const groups = buildCompareGroups([
			{
				machineId: "colt-shine",
				displayName: "Colt-Shine",
				repos: [
					makeRepo({ name: "clean-b", repoKey: "github.com/org/clean-b" }),
					makeRepo({ name: "clean-a", repoKey: "github.com/org/clean-a" }),
					makeRepo({
						name: "diff-z",
						repoKey: "github.com/org/diff-z",
						hasUncommitted: true,
					}),
				],
			},
			{
				machineId: "pendragon",
				displayName: "Pendragon",
				repos: [
					makeRepo({ name: "clean-b", repoKey: "github.com/org/clean-b" }),
					makeRepo({ name: "clean-a", repoKey: "github.com/org/clean-a" }),
					makeRepo({ name: "diff-z", repoKey: "github.com/org/diff-z" }),
				],
			},
		]);

		expect(groups.map((g) => g.name)).toEqual(["diff-z", "clean-a", "clean-b"]);
		const pinned = sortCompareGroupsWithPins(groups, new Set(["github.com/org/clean-b"]));
		expect(pinned.map((g) => g.name)).toEqual(["clean-b", "diff-z", "clean-a"]);
	});

	it("merges remote_only githubUrl entries with cloned repos without bogus branch diffs", () => {
		const groups = buildCompareGroups([
			{
				machineId: "colt-shine",
				displayName: "Colt-Shine",
				repos: [
					makeRepo({
						name: "caravail",
						repoKey: undefined,
						localPath: null,
						githubUrl: "https://github.com/BoardPandas/caravail",
						currentBranch: null,
						lastCommitSha: null,
						syncStatus: "remote_only",
					}),
				],
			},
			{
				machineId: "pendragon",
				displayName: "Pendragon",
				repos: [
					makeRepo({
						name: "caravail",
						repoKey: "github.com/boardpandas/caravail",
						localPath: "/home/brandon/Repos/caravail",
						githubUrl: "https://github.com/BoardPandas/caravail",
						currentBranch: "design/app-icon",
						hasUncommitted: true,
						syncStatus: "synced",
					}),
				],
			},
		]);

		expect(groups).toHaveLength(1);
		const caravail = groups[0];
		expect(caravail?.repoKey).toBe("github.com/boardpandas/caravail");
		expect(caravail?.entries).toHaveLength(2);
		expect(caravail?.missingMachines).toEqual(["Colt-Shine"]);
		expect(caravail?.diffReasons).toContain("dirty");
		expect(caravail?.diffReasons).toContain("missing");
		expect(caravail?.diffReasons).not.toContain("branch");
	});

	it("treats purely uncloned remote_only repos as non-diffing with no missing machines", () => {
		const groups = buildCompareGroups([
			{
				machineId: "colt-shine",
				displayName: "Colt-Shine",
				repos: [
					makeRepo({
						name: "uncloned",
						repoKey: undefined,
						localPath: null,
						githubUrl: "https://github.com/BoardPandas/uncloned",
						currentBranch: null,
						lastCommitSha: null,
						syncStatus: "remote_only",
					}),
				],
			},
			{
				machineId: "pendragon",
				displayName: "Pendragon",
				repos: [],
			},
		]);

		expect(groups).toHaveLength(1);
		const uncloned = groups[0];
		expect(uncloned?.repoKey).toBe("github.com/boardpandas/uncloned");
		expect(uncloned?.differs).toBe(false);
		expect(uncloned?.diffReasons).toEqual([]);
		expect(uncloned?.missingMachines).toEqual([]);
	});
});
