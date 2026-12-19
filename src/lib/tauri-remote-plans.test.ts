import { describe, expect, it } from "vitest";
import {
	buildHostOptions,
	extractWorktreeHint,
	formatRemotePlanError,
	isGitHubBackedRepoKey,
	pickDefaultRemoteHost,
} from "@/lib/remote-plan-helpers";
import {
	isGitHubPlanFileContent,
	isRemotePlanLocalCopy,
	isSavedRemotePlanMeta,
} from "@/lib/tauri-remote-plans";
import type { GroupedPlanItem } from "@/types/plans";
import { isReadPlanJobResult } from "@/types/remote-jobs";
import type { WorkerMachineSummary } from "@/types/worker";

describe("remote plan IPC type guards", () => {
	const validMeta = {
		machine_id: "pendragon",
		machine_name: "Pendragon",
		repo_key: "github.com/org/caravail",
		repo_name: "caravail",
		rel_path: "tasks/plan.md",
		saved_path:
			"C:\\Users\\B_StL\\OneDrive\\Documents\\RepoTracker\\Files\\pendragon\\caravail\\tasks\\plan.md",
		source_kind: "remote_job",
		fetched_at: 1700000000,
		remote_modified_at: 1699999000,
		size_bytes: 120,
		truncated: false,
	};

	it("validates SavedRemotePlanMeta and RemotePlanLocalCopy", () => {
		expect(isSavedRemotePlanMeta(validMeta)).toBe(true);
		expect(isSavedRemotePlanMeta({ ...validMeta, size_bytes: "bad" })).toBe(false);
		expect(isRemotePlanLocalCopy({ meta: validMeta, content: "# Hello" })).toBe(true);
		expect(isRemotePlanLocalCopy({ meta: validMeta, content: 42 })).toBe(false);
	});

	it("validates GitHubPlanFileContent and RemoteReadPlanResult", () => {
		expect(
			isGitHubPlanFileContent({
				path: "tasks/plan.md",
				content: "# Plan",
				size_bytes: 6,
				truncated: false,
				git_ref: "main",
			}),
		).toBe(true);
		expect(isGitHubPlanFileContent({ path: "tasks/plan.md" })).toBe(false);

		expect(
			isReadPlanJobResult({
				action: "read_plan_file",
				repo_key: "github.com/org/caravail",
				repo_name: "caravail",
				path: "tasks/plan.md",
				content: "# Plan",
				size_bytes: 6,
				truncated: false,
				modified_at: 1700000000,
				machine_id: "pendragon",
			}),
		).toBe(true);
		expect(
			isReadPlanJobResult({
				action: "read_plan_file",
				truncated: true,
				size_bytes: 500000,
			}),
		).toBe(false);
	});
});

describe("remote plan helpers", () => {
	it("detects GitHub-backed repo keys and extracts safe worktree hints", () => {
		expect(isGitHubBackedRepoKey("github.com/org/caravail")).toBe(true);
		expect(isGitHubBackedRepoKey("org/caravail")).toBe(true);
		expect(isGitHubBackedRepoKey("local:pendragon:/home/u/caravail")).toBe(false);

		expect(extractWorktreeHint("/home/u/wt/feat-a")).toBe("feat-a");
		expect(extractWorktreeHint("C:\\wt\\feat-b\\")).toBe("feat-b");
		expect(extractWorktreeHint("..")).toBeUndefined();
		expect(extractWorktreeHint(null)).toBeUndefined();
	});

	it("selects newest online enabled host by default and maps errors clearly", () => {
		const group: GroupedPlanItem = {
			groupKey: "github.com/org/caravail::tasks/plan.md",
			repoKey: "github.com/org/caravail",
			repoName: "caravail",
			path: "tasks/plan.md",
			title: "Caravail v1",
			pinned: false,
			isHandoff: false,
			openTasks: 3,
			doneTasks: 1,
			partialTasks: 0,
			modifiedAt: 200,
			hasUncommitted: false,
			allUncommitted: false,
			countsDiffer: false,
			primaryMachineId: "host-a",
			machines: [
				{
					machineId: "host-a",
					displayName: "Host A",
					openTasks: 3,
					doneTasks: 1,
					modifiedAt: 200,
					committed: true,
					title: "Caravail v1",
				},
				{
					machineId: "host-b",
					displayName: "Host B",
					openTasks: 3,
					doneTasks: 1,
					modifiedAt: 180,
					committed: true,
					title: "Caravail v1",
				},
			],
			status: "active",
			statusSource: "frontmatter",
			statusConfidence: 1,
			frontmatterStatus: "active",
			sourceBranch: "main",
			sourceWorktree: null,
			familySlug: "plan",
			familyMembers: [],
			plansTruncated: false,
			phaseCount: 0,
			completedPhases: 0,
			percentDone: null,
			currentPhase: null,
			evidenceBadge: null,
			evaluatedPhases: [],
			tags: [],
			tagSource: "none",
			needsReview: false,
			openTaskItems: [],
		};
		const machines: WorkerMachineSummary[] = [
			{
				machine_id: "host-a",
				display_name: "Host A",
				os: "linux",
				git_version: "2.45",
				app_version: "1.20.0",
				last_seen_at: 100,
				last_snapshot_id: null,
				scan_interval_secs: 1800,
				age_secs: 900,
				stale: false,
				repo_count: 1,
				error_count: 0,
				dirty_count: 0,
				agent_online: false,
				allow_remote_actions: true,
			},
			{
				machine_id: "host-b",
				display_name: "Host B",
				os: "linux",
				git_version: "2.45",
				app_version: "1.20.0",
				last_seen_at: 190,
				last_snapshot_id: null,
				scan_interval_secs: 1800,
				age_secs: 10,
				stale: false,
				repo_count: 1,
				error_count: 0,
				dirty_count: 0,
				agent_online: true,
				allow_remote_actions: true,
			},
		];

		const options = buildHostOptions(group, machines);
		const picked = pickDefaultRemoteHost(options, group.primaryMachineId);
		expect(picked?.machineId).toBe("host-b");

		expect(
			formatRemotePlanError("Unsupported remote job action 'read_plan_file'.", "Pendragon"),
		).toContain("Update RepoTracker on Pendragon");
		expect(
			formatRemotePlanError("Machine 'pendragon' has remote_actions_disabled", "Pendragon"),
		).toContain("Remote actions are disabled on Pendragon");
		expect(formatRemotePlanError("Repository is redacted on host", "Pendragon")).toContain(
			"redacted on Pendragon",
		);
	});
});
