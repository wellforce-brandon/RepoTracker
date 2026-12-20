import { describe, expect, it } from "vitest";
import {
	isWindowsPath,
	matchLocalRepoToExisting,
	normalizeLocalPathKey,
	planDuplicateMerges,
	planStaleLocalReconciliation,
	planUserMetaMerge,
	type RepoRecord,
	type UserMetaRecord,
} from "@/lib/repo-dedup";
import type { GitHubRepo, LocalRepoInfo } from "@/lib/tauri";

function makeRepo(overrides: Partial<RepoRecord> & { id: number; name: string }): RepoRecord {
	return {
		localPath: null,
		githubUrl: null,
		cloneUrl: null,
		defaultBranch: "main",
		primaryLanguage: null,
		description: null,
		...overrides,
	};
}

function makeLocalInfo(
	overrides: Partial<LocalRepoInfo> & { path: string; name: string },
): LocalRepoInfo {
	return {
		current_branch: "main",
		local_commit_hash: "abc123",
		local_commit_message: "init",
		local_commit_date: "2026-12-19T00:00:00Z",
		remote_commit_hash: "abc123",
		ahead_count: 0,
		behind_count: 0,
		has_uncommitted: false,
		remote_url: null,
		default_branch: "main",
		...overrides,
	};
}

function makeGithubRepo(
	overrides: Partial<GitHubRepo> & { name: string; full_name: string },
): GitHubRepo {
	return {
		html_url: `https://github.com/${overrides.full_name}`,
		clone_url: `https://github.com/${overrides.full_name}.git`,
		ssh_url: `git@github.com:${overrides.full_name}.git`,
		description: null,
		language: null,
		default_branch: "main",
		...overrides,
	};
}

describe("normalizeLocalPathKey", () => {
	it("normalizes Windows drive paths case-insensitively with forward slashes", () => {
		expect(isWindowsPath("C:\\Github\\ll-g")).toBe(true);
		expect(isWindowsPath("c:/Github/LL-G")).toBe(true);
		expect(isWindowsPath("\\\\server\\share\\repo")).toBe(true);
		expect(normalizeLocalPathKey("C:\\Github\\LL-G\\")).toBe("c:/github/ll-g");
		expect(normalizeLocalPathKey("c:/github/ll-g")).toBe("c:/github/ll-g");
		expect(normalizeLocalPathKey("  C:\\Github\\ll-g///  ")).toBe("c:/github/ll-g");
	});

	it("preserves case for POSIX paths while trimming trailing slashes", () => {
		expect(isWindowsPath("/home/brandon/Repos/LL-G")).toBe(false);
		expect(normalizeLocalPathKey("/home/brandon/Repos/LL-G/")).toBe("/home/brandon/Repos/LL-G");
		expect(normalizeLocalPathKey("/home/brandon/Repos/ll-g")).not.toBe(
			normalizeLocalPathKey("/home/brandon/Repos/LL-G"),
		);
	});
});

describe("planDuplicateMerges", () => {
	it("merges Windows case-duplicate folders and keeps the most recently scanned row", () => {
		const repos: RepoRecord[] = [
			makeRepo({
				id: 1,
				name: "LL-G",
				localPath: "C:\\Github\\LL-G",
				githubUrl: "https://github.com/BoardPandas/LL-G",
				description: "Lessons learned",
			}),
			makeRepo({
				id: 2,
				name: "ll-g",
				localPath: "C:\\Github\\ll-g",
				cloneUrl: "https://github.com/BoardPandas/LL-G.git",
			}),
		];
		const scans = new Map<number, string>([
			[1, "2026-10-01T12:00:00Z"],
			[2, "2026-12-19T12:00:00Z"],
		]);

		const plans = planDuplicateMerges(repos, scans);
		expect(plans).toHaveLength(1);
		expect(plans[0]).toEqual({
			keepId: 2,
			duplicateIds: [1],
			backfill: {
				githubUrl: "https://github.com/BoardPandas/LL-G",
				cloneUrl: "https://github.com/BoardPandas/LL-G.git",
				primaryLanguage: null,
				description: "Lessons learned",
			},
		});
	});

	it("prefers the exact on-disk path when preferredExactPaths is supplied", () => {
		const repos: RepoRecord[] = [
			makeRepo({ id: 1, name: "LL-G", localPath: "C:\\Github\\LL-G" }),
			makeRepo({ id: 2, name: "ll-g", localPath: "C:\\Github\\ll-g" }),
		];
		const scans = new Map<number, string>([
			[1, "2026-12-20T00:00:00Z"],
			[2, "2026-10-01T00:00:00Z"],
		]);

		const plans = planDuplicateMerges(repos, scans, new Set(["C:\\Github\\ll-g"]));
		expect(plans).toHaveLength(1);
		expect(plans[0]?.keepId).toBe(2);
		expect(plans[0]?.duplicateIds).toEqual([1]);
	});

	it("keeps distinct-case POSIX folders separate", () => {
		const repos: RepoRecord[] = [
			makeRepo({ id: 1, name: "LL-G", localPath: "/home/brandon/Repos/LL-G" }),
			makeRepo({ id: 2, name: "ll-g", localPath: "/home/brandon/Repos/ll-g" }),
		];
		expect(planDuplicateMerges(repos, new Map())).toEqual([]);
	});

	it("folds leftover remote-only rows into matching local clones and deduplicates remote-only rows", () => {
		const repos: RepoRecord[] = [
			makeRepo({
				id: 1,
				name: "LL-G",
				localPath: null,
				githubUrl: "https://github.com/BoardPandas/LL-G",
				description: "From GH",
			}),
			makeRepo({
				id: 2,
				name: "ll-g",
				localPath: "C:\\Github\\ll-g",
				cloneUrl: "https://github.com/boardpandas/ll-g.git",
			}),
			makeRepo({
				id: 3,
				name: "Other",
				localPath: null,
				githubUrl: "https://github.com/user/Other",
			}),
			makeRepo({
				id: 4,
				name: "other",
				localPath: null,
				githubUrl: "https://github.com/user/other/",
			}),
		];

		const plans = planDuplicateMerges(repos, new Map());
		expect(plans).toHaveLength(2);
		const localPlan = plans.find((p) => p.keepId === 2);
		expect(localPlan?.duplicateIds).toEqual([1]);
		expect(localPlan?.backfill.description).toBe("From GH");
		const remotePlan = plans.find((p) => p.keepId === 4);
		expect(remotePlan?.duplicateIds).toEqual([3]);
	});
});

describe("planUserMetaMerge", () => {
	it("reassigns user_meta directly when the surviving repo has none", () => {
		const dup: UserMetaRecord = {
			repoId: 1,
			notes: "important note",
			devPorts: "[3000]",
			primaryUrl: "https://example.com",
			isPinned: true,
			isArchived: false,
		};
		expect(planUserMetaMerge(undefined, dup, 2)).toEqual({
			action: "reassign",
			fromRepoId: 1,
			toRepoId: 2,
		});
	});

	it("merges notes, devPorts, pin, and archive state without losing data", () => {
		const keep: UserMetaRecord = {
			repoId: 2,
			notes: "keep note",
			devPorts: "[3000]",
			primaryUrl: null,
			isPinned: false,
			isArchived: true,
		};
		const dup: UserMetaRecord = {
			repoId: 1,
			notes: "dup note",
			devPorts: "[3000, 5173]",
			primaryUrl: "https://example.com",
			isPinned: true,
			isArchived: false,
		};
		expect(planUserMetaMerge(keep, dup, 2)).toEqual({
			action: "merge_and_delete",
			fromRepoId: 1,
			toRepoId: 2,
			update: {
				notes: "keep note\n\ndup note",
				devPorts: "[3000,5173]",
				primaryUrl: "https://example.com",
				isPinned: true,
				isArchived: false,
			},
		});
	});
});

describe("matchLocalRepoToExisting", () => {
	it("matches Windows path casing drift to the existing row", () => {
		const existing = [makeRepo({ id: 1, name: "LL-G", localPath: "C:\\Github\\LL-G" })];
		const local = makeLocalInfo({ path: "C:\\Github\\ll-g", name: "ll-g" });
		const match = matchLocalRepoToExisting(
			local,
			undefined,
			existing,
			new Set([normalizeLocalPathKey(local.path)]),
			new Set(),
		);
		expect(match?.id).toBe(1);
	});

	it("reclaims an orphaned renamed folder by remote URL without stealing a second active clone", () => {
		const existing = [
			makeRepo({
				id: 1,
				name: "old-name",
				localPath: "C:\\Github\\old-name",
				cloneUrl: "https://github.com/user/app.git",
			}),
			makeRepo({
				id: 2,
				name: "app-copy",
				localPath: "C:\\Github\\app-copy",
				cloneUrl: "https://github.com/user/app.git",
			}),
		];
		const local = makeLocalInfo({
			path: "C:\\Github\\new-name",
			name: "new-name",
			remote_url: "git@github.com:user/app.git",
		});
		const scannedKeys = new Set([
			normalizeLocalPathKey("C:\\Github\\new-name"),
			normalizeLocalPathKey("C:\\Github\\app-copy"),
		]);

		const match = matchLocalRepoToExisting(local, undefined, existing, scannedKeys, new Set());
		expect(match?.id).toBe(1);
	});

	it("upgrades a GitHub-only row when cloned locally", () => {
		const gh = makeGithubRepo({ name: "LL-G", full_name: "wellforce-brandon/LL-G" });
		const existing = [
			makeRepo({
				id: 7,
				name: "LL-G",
				localPath: null,
				githubUrl: gh.html_url,
				cloneUrl: gh.clone_url,
			}),
		];
		const local = makeLocalInfo({
			path: "C:\\Github\\ll-g",
			name: "ll-g",
			remote_url: "https://github.com/wellforce-brandon/ll-g.git",
		});
		const match = matchLocalRepoToExisting(
			local,
			gh,
			existing,
			new Set([normalizeLocalPathKey(local.path)]),
			new Set(),
		);
		expect(match?.id).toBe(7);
	});
});

describe("planStaleLocalReconciliation", () => {
	it("detaches stale local rows that exist on GitHub and deletes local-only deleted folders", () => {
		const existing = [
			makeRepo({ id: 1, name: "active", localPath: "C:\\Github\\active" }),
			makeRepo({
				id: 2,
				name: "removed-gh",
				localPath: "C:\\Github\\removed-gh",
				githubUrl: "https://github.com/user/removed-gh",
			}),
			makeRepo({
				id: 3,
				name: "removed-local-only",
				localPath: "C:\\Github\\removed-local-only",
			}),
			makeRepo({
				id: 4,
				name: "removed-deleted-gh",
				localPath: "C:\\Github\\removed-deleted-gh",
				githubUrl: "https://github.com/user/no-longer-on-gh",
			}),
		];
		const scanned = new Set([normalizeLocalPathKey("C:\\Github\\active")]);
		const ghUrls = new Set(["https://github.com/user/removed-gh"]);

		const plan = planStaleLocalReconciliation(existing, new Set([1]), scanned, ghUrls, true);
		expect(plan).toEqual({
			detachLocalPathIds: [2],
			deleteIds: [3, 4],
		});
	});

	it("preserves GitHub rows by detaching localPath when offline (no GitHub results)", () => {
		const existing = [
			makeRepo({
				id: 5,
				name: "offline-gh",
				localPath: "C:\\Github\\offline-gh",
				githubUrl: "https://github.com/user/offline-gh",
			}),
		];
		const plan = planStaleLocalReconciliation(existing, new Set(), new Set(), new Set(), false);
		expect(plan).toEqual({
			detachLocalPathIds: [5],
			deleteIds: [],
		});
	});
});
