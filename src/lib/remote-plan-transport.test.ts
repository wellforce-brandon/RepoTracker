import { describe, expect, it, vi } from "vitest";
import { fetchRemotePlanTransport } from "@/lib/remote-plan-transport";
import type { GroupedPlanItem } from "@/types/plans";
import type { RemoteJob } from "@/types/remote-jobs";

function makeGroup(overrides: Partial<GroupedPlanItem> = {}): GroupedPlanItem {
	return {
		groupKey: "github.com/org/caravail::tasks/plan.md",
		repoKey: "github.com/org/caravail",
		repoName: "caravail",
		path: "tasks/plan.md",
		title: "Caravail v1",
		pinned: false,
		isHandoff: false,
		openTasks: 2,
		doneTasks: 1,
		partialTasks: 0,
		modifiedAt: 1700000500,
		hasUncommitted: false,
		allUncommitted: false,
		countsDiffer: false,
		primaryMachineId: "pendragon",
		machines: [
			{
				machineId: "pendragon",
				displayName: "Pendragon",
				openTasks: 2,
				doneTasks: 1,
				modifiedAt: 1700000500,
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
		...overrides,
	};
}

function makeJob(
	status: RemoteJob["status"],
	result: unknown = null,
	error_message: string | null = null,
): RemoteJob {
	return {
		job_id: "job-1",
		machine_id: "pendragon",
		action: "read_plan_file",
		payload: { repo_key: "github.com/org/caravail", rel_path: "tasks/plan.md" },
		status,
		requested_by: "machine:colt-shine",
		created_at: 100,
		expires_at: 400,
		started_at: status === "pending" ? null : 101,
		completed_at: status === "succeeded" || status === "failed" ? 102 : null,
		result,
		error_message,
	};
}

describe("fetchRemotePlanTransport", () => {
	it("uses GitHub fast path for committed plans without queuing a remote job", async () => {
		const fetchGitHub = vi.fn().mockResolvedValue({
			path: "tasks/plan.md",
			content: "# From GitHub",
			size_bytes: 13,
			truncated: false,
			git_ref: "main",
		});
		const createJob = vi.fn();
		const controller = new AbortController();

		const result = await fetchRemotePlanTransport({
			group: makeGroup(),
			machineId: "pendragon",
			machineName: "Pendragon",
			targetRemoteModifiedAt: 1700000500,
			forceRemoteHost: false,
			signal: controller.signal,
			onStatus: () => {},
			onJobCreated: () => {},
			deps: { fetchGitHub, createJob },
		});

		expect(result?.sourceKind).toBe("github_api");
		expect(result?.content).toBe("# From GitHub");
		expect(createJob).not.toHaveBeenCalled();
	});

	it("falls back to read_plan_file remote job on GitHub miss and polls to completion", async () => {
		const fetchGitHub = vi.fn().mockRejectedValue(new Error("404 Not Found"));
		const createJob = vi.fn().mockResolvedValue({
			job: makeJob("pending"),
			warning: null,
		});
		const getJob = vi
			.fn()
			.mockResolvedValueOnce({ job: makeJob("running"), server_time: 101 })
			.mockResolvedValueOnce({
				job: makeJob("succeeded", {
					action: "read_plan_file",
					repo_key: "github.com/org/caravail",
					repo_name: "caravail",
					path: "tasks/plan.md",
					content: "# From Agent",
					size_bytes: 12,
					truncated: false,
					modified_at: 1700000550,
					machine_id: "pendragon",
				}),
				server_time: 102,
			});
		const statuses: string[] = [];
		const controller = new AbortController();

		const result = await fetchRemotePlanTransport({
			group: makeGroup(),
			machineId: "pendragon",
			machineName: "Pendragon",
			targetRemoteModifiedAt: 1700000500,
			forceRemoteHost: false,
			signal: controller.signal,
			onStatus: (s) => statuses.push(s),
			onJobCreated: () => {},
			deps: {
				fetchGitHub,
				createJob,
				getJob,
				pollIntervalMs: 1,
				pollTimeoutMs: 5000,
			},
		});

		expect(result?.sourceKind).toBe("remote_job");
		expect(result?.content).toBe("# From Agent");
		expect(result?.remoteModifiedAt).toBe(1700000550);
		expect(statuses.some((s) => s.includes("Fetching plan from Pendragon"))).toBe(true);
	});

	it("aborts cleanly during polling without throwing", async () => {
		const createJob = vi.fn().mockResolvedValue({
			job: makeJob("pending"),
			warning: null,
		});
		const getJob = vi.fn();
		const controller = new AbortController();

		const promise = fetchRemotePlanTransport({
			group: makeGroup({ allUncommitted: true }),
			machineId: "pendragon",
			machineName: "Pendragon",
			targetRemoteModifiedAt: 1700000500,
			forceRemoteHost: true,
			signal: controller.signal,
			onStatus: () => {},
			onJobCreated: () => {
				controller.abort();
			},
			deps: {
				createJob,
				getJob,
				pollIntervalMs: 5000,
				pollTimeoutMs: 10000,
			},
		});

		const result = await promise;
		expect(result).toBeNull();
		expect(getJob).not.toHaveBeenCalled();
	});
});
