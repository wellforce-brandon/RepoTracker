import { describe, expect, it, vi } from "vitest";
import type { MachineReposInput } from "@/types/compare";
import type { WorkerMachineSummary } from "@/types/worker";
import {
	combineBannerErrors,
	executePullReviewRecheck,
	getFetchRecheckButtonMeta,
	isRemoteMachineEligibleForRescan,
	planPullReviewRecheck,
} from "./pull-review-recheck";

function makeMachine(overrides: Partial<WorkerMachineSummary> = {}): WorkerMachineSummary {
	return {
		machine_id: "pendragon",
		display_name: "Pendragon",
		os: "linux",
		git_version: "2.48.0",
		app_version: "1.17.2",
		last_seen_at: 1_800_000_000,
		last_snapshot_id: "snap-1",
		scan_interval_secs: 1800,
		age_secs: 30,
		stale: false,
		repo_count: 10,
		error_count: 0,
		dirty_count: 1,
		agent_last_seen_at: 1_800_000_000,
		agent_online: true,
		allow_remote_actions: true,
		accept_jobs_from: "any",
		revoked_at: null,
		...overrides,
	};
}

describe("isRemoteMachineEligibleForRescan", () => {
	it("should accept online and previously-seen offline remote machines with remote actions enabled", () => {
		expect(isRemoteMachineEligibleForRescan(makeMachine(), "colt-shine")).toBe(true);
		expect(
			isRemoteMachineEligibleForRescan(
				makeMachine({ agent_online: false, agent_last_seen_at: 1_799_000_000 }),
				"colt-shine",
			),
		).toBe(true);
		expect(
			isRemoteMachineEligibleForRescan(
				makeMachine({ accept_jobs_from: ["COLT-SHINE"] }),
				"colt-shine",
			),
		).toBe(true);
	});

	it("should reject local, revoked, read-only, never-seen, and policy-blocked machines", () => {
		expect(
			isRemoteMachineEligibleForRescan(makeMachine({ machine_id: "colt-shine" }), "colt-shine"),
		).toBe(false);
		expect(
			isRemoteMachineEligibleForRescan(makeMachine({ revoked_at: 1_800_000_100 }), "colt-shine"),
		).toBe(false);
		expect(
			isRemoteMachineEligibleForRescan(makeMachine({ allow_remote_actions: false }), "colt-shine"),
		).toBe(false);
		expect(
			isRemoteMachineEligibleForRescan(
				makeMachine({ allow_remote_actions: undefined }),
				"colt-shine",
			),
		).toBe(false);
		expect(
			isRemoteMachineEligibleForRescan(
				makeMachine({ agent_last_seen_at: null, agent_online: false }),
				"colt-shine",
			),
		).toBe(false);
		expect(
			isRemoteMachineEligibleForRescan(makeMachine({ accept_jobs_from: "mcp_only" }), "colt-shine"),
		).toBe(false);
		expect(
			isRemoteMachineEligibleForRescan(
				makeMachine({ accept_jobs_from: ["other-host"] }),
				"colt-shine",
			),
		).toBe(false);
	});
});

describe("planPullReviewRecheck", () => {
	const remoteMachines = [
		makeMachine({ machine_id: "pendragon", display_name: "Pendragon" }),
		makeMachine({
			machine_id: "readonly-box",
			display_name: "Readonly Box",
			allow_remote_actions: false,
		}),
		makeMachine({
			machine_id: "offline-box",
			display_name: "Offline Box",
			agent_online: false,
			agent_last_seen_at: 1_799_000_000,
		}),
		makeMachine({
			machine_id: "never-seen",
			display_name: "Never Seen",
			agent_online: false,
			agent_last_seen_at: null,
		}),
		makeMachine({
			machine_id: "mcp-box",
			display_name: "MCP Box",
			accept_jobs_from: "mcp_only",
		}),
	];

	it("should plan local fetch and eligible remote rescans when filter is all and worker is configured", () => {
		const plan = planPullReviewRecheck({
			machineFilter: "all",
			localMachineId: "colt-shine",
			workerConfigured: true,
			remoteMachines,
		});
		expect(plan).toEqual({
			runLocalFetch: true,
			reloadWorkerSnapshots: true,
			remoteTargets: ["pendragon", "offline-box"],
			skippedIneligibleRemoteIds: ["readonly-box", "never-seen", "mcp-box"],
		});
	});

	it("should plan local fetch only when filter is all and worker is not configured", () => {
		const plan = planPullReviewRecheck({
			machineFilter: "all",
			localMachineId: "colt-shine",
			workerConfigured: false,
			remoteMachines,
		});
		expect(plan).toEqual({
			runLocalFetch: true,
			reloadWorkerSnapshots: false,
			remoteTargets: [],
			skippedIneligibleRemoteIds: [],
		});
	});

	it("should plan local fetch only when filter matches localMachineId", () => {
		const plan = planPullReviewRecheck({
			machineFilter: "colt-shine",
			localMachineId: "colt-shine",
			workerConfigured: true,
			remoteMachines,
		});
		expect(plan).toEqual({
			runLocalFetch: true,
			reloadWorkerSnapshots: false,
			remoteTargets: [],
			skippedIneligibleRemoteIds: [],
		});
	});

	it("should skip local fetch and target only the selected remote machine when worker is configured", () => {
		const plan = planPullReviewRecheck({
			machineFilter: "readonly-box",
			localMachineId: "colt-shine",
			workerConfigured: true,
			remoteMachines,
		});
		expect(plan).toEqual({
			runLocalFetch: false,
			reloadWorkerSnapshots: false,
			remoteTargets: ["readonly-box"],
			skippedIneligibleRemoteIds: [],
		});
	});

	it("should not queue remote rescan for a specific remote machine when worker is not configured", () => {
		const plan = planPullReviewRecheck({
			machineFilter: "pendragon",
			localMachineId: "colt-shine",
			workerConfigured: false,
			remoteMachines: [],
		});
		expect(plan).toEqual({
			runLocalFetch: false,
			reloadWorkerSnapshots: false,
			remoteTargets: [],
			skippedIneligibleRemoteIds: [],
		});
	});
});

describe("executePullReviewRecheck", () => {
	const remoteMachines = [
		makeMachine({ machine_id: "pendragon", display_name: "Pendragon" }),
		makeMachine({ machine_id: "workstation", display_name: "Workstation" }),
	];

	it("should run local fetch, reload snapshots, and queue rescan with fetch=true for all eligible remotes", async () => {
		const onFetchLocalSnapshot = vi.fn(async () => {});
		const onLoadAllMachines = vi.fn(async () => {});
		const queueRescan = vi.fn(async () => ({}));
		const clearNotices = vi.fn();

		const plan = planPullReviewRecheck({
			machineFilter: "all",
			localMachineId: "colt-shine",
			workerConfigured: true,
			remoteMachines,
		});
		const result = await executePullReviewRecheck({
			plan,
			remoteMachines,
			onFetchLocalSnapshot,
			onLoadAllMachines,
			queueRescan,
			clearNotices,
		});

		expect(clearNotices).toHaveBeenCalledTimes(1);
		expect(onFetchLocalSnapshot).toHaveBeenCalledTimes(1);
		expect(onLoadAllMachines).toHaveBeenCalledTimes(1);
		expect(queueRescan).toHaveBeenCalledTimes(2);
		expect(queueRescan).toHaveBeenNthCalledWith(1, "pendragon", true, { preserveNotices: true });
		expect(queueRescan).toHaveBeenNthCalledWith(2, "workstation", true, { preserveNotices: true });
		expect(result).toEqual({
			localFetched: true,
			snapshotsReloaded: true,
			queuedMachineIds: ["pendragon", "workstation"],
			failures: [],
			errorMessage: null,
		});
	});

	it("should run only local fetch when filtered to localMachineId", async () => {
		const onFetchLocalSnapshot = vi.fn(async () => {});
		const onLoadAllMachines = vi.fn(async () => {});
		const queueRescan = vi.fn(async () => ({}));
		const clearNotices = vi.fn();

		const plan = planPullReviewRecheck({
			machineFilter: "colt-shine",
			localMachineId: "colt-shine",
			workerConfigured: true,
			remoteMachines,
		});
		const result = await executePullReviewRecheck({
			plan,
			remoteMachines,
			onFetchLocalSnapshot,
			onLoadAllMachines,
			queueRescan,
			clearNotices,
		});

		expect(clearNotices).not.toHaveBeenCalled();
		expect(onFetchLocalSnapshot).toHaveBeenCalledTimes(1);
		expect(onLoadAllMachines).not.toHaveBeenCalled();
		expect(queueRescan).not.toHaveBeenCalled();
		expect(result.localFetched).toBe(true);
		expect(result.queuedMachineIds).toEqual([]);
		expect(result.errorMessage).toBeNull();
	});

	it("should skip local fetch and queue only the filtered remote machine", async () => {
		const onFetchLocalSnapshot = vi.fn(async () => {});
		const onLoadAllMachines = vi.fn(async () => {});
		const queueRescan = vi.fn(async () => ({}));
		const clearNotices = vi.fn();

		const plan = planPullReviewRecheck({
			machineFilter: "pendragon",
			localMachineId: "colt-shine",
			workerConfigured: true,
			remoteMachines,
		});
		const result = await executePullReviewRecheck({
			plan,
			remoteMachines,
			onFetchLocalSnapshot,
			onLoadAllMachines,
			queueRescan,
			clearNotices,
		});

		expect(clearNotices).toHaveBeenCalledTimes(1);
		expect(onFetchLocalSnapshot).not.toHaveBeenCalled();
		expect(onLoadAllMachines).not.toHaveBeenCalled();
		expect(queueRescan).toHaveBeenCalledTimes(1);
		expect(queueRescan).toHaveBeenCalledWith("pendragon", true, { preserveNotices: true });
		expect(result).toEqual({
			localFetched: false,
			snapshotsReloaded: false,
			queuedMachineIds: ["pendragon"],
			failures: [],
			errorMessage: null,
		});
	});

	it("should continue queuing remaining remote machines when one remote machine fails", async () => {
		const onFetchLocalSnapshot = vi.fn(async () => {});
		const onLoadAllMachines = vi.fn(async () => {});
		const queueRescan = vi.fn(async (machineId: string) => {
			if (machineId === "pendragon") {
				throw new Error("Machine 'pendragon' already has 10 active remote jobs.");
			}
			return {};
		});

		const plan = planPullReviewRecheck({
			machineFilter: "all",
			localMachineId: "colt-shine",
			workerConfigured: true,
			remoteMachines,
		});
		const result = await executePullReviewRecheck({
			plan,
			remoteMachines,
			onFetchLocalSnapshot,
			onLoadAllMachines,
			queueRescan,
		});

		expect(result.localFetched).toBe(true);
		expect(result.snapshotsReloaded).toBe(true);
		expect(result.queuedMachineIds).toEqual(["workstation"]);
		expect(result.failures).toHaveLength(1);
		expect(result.errorMessage).toBe("Machine 'pendragon' already has 10 active remote jobs.");
	});

	it("should aggregate multiple failures across local fetch and remote queues", async () => {
		const onFetchLocalSnapshot = vi.fn(async () => {
			throw new Error("git fetch failed");
		});
		const onLoadAllMachines = vi.fn(async () => {});
		const queueRescan = vi.fn(async (machineId: string) => {
			if (machineId === "workstation") {
				throw new Error("queue full");
			}
			return {};
		});

		const plan = planPullReviewRecheck({
			machineFilter: "all",
			localMachineId: "colt-shine",
			workerConfigured: true,
			remoteMachines,
		});
		const result = await executePullReviewRecheck({
			plan,
			remoteMachines,
			onFetchLocalSnapshot,
			onLoadAllMachines,
			queueRescan,
		});

		expect(result.localFetched).toBe(false);
		expect(result.snapshotsReloaded).toBe(true);
		expect(result.queuedMachineIds).toEqual(["pendragon"]);
		expect(result.failures).toHaveLength(2);
		expect(result.errorMessage).toContain("Failed to recheck 2 target(s):");
		expect(result.errorMessage).toContain("Local fetch: git fetch failed");
		expect(result.errorMessage).toContain("Workstation: queue full");
	});
});

describe("getFetchRecheckButtonMeta and combineBannerErrors", () => {
	const machines: MachineReposInput[] = [
		{ machineId: "colt-shine", displayName: "Colt-Shine", repos: [] },
		{ machineId: "pendragon", displayName: "Pendragon", repos: [] },
	];

	it("should return appropriate labels, titles, and config-disabled state per machineFilter", () => {
		expect(
			getFetchRecheckButtonMeta({
				machineFilter: "all",
				localMachineId: "colt-shine",
				machines,
				canQueueRemote: true,
				isRefreshing: false,
				queueingRemote: false,
			}),
		).toEqual({
			label: "Fetch & Recheck All",
			title: "Fetch local repositories and queue rescans on eligible remote machines",
			disabledByConfig: false,
		});

		expect(
			getFetchRecheckButtonMeta({
				machineFilter: "colt-shine",
				localMachineId: "colt-shine",
				machines,
				canQueueRemote: true,
				isRefreshing: false,
				queueingRemote: false,
			}),
		).toEqual({
			label: "Fetch & Recheck",
			title: "Fetch and recheck local repositories only",
			disabledByConfig: false,
		});

		expect(
			getFetchRecheckButtonMeta({
				machineFilter: "pendragon",
				localMachineId: "colt-shine",
				machines,
				canQueueRemote: true,
				isRefreshing: true,
				queueingRemote: true,
			}),
		).toEqual({
			label: "Queueing...",
			title: "Queue a remote fetch and rescan on Pendragon",
			disabledByConfig: false,
		});

		expect(
			getFetchRecheckButtonMeta({
				machineFilter: "pendragon",
				localMachineId: "colt-shine",
				machines,
				canQueueRemote: false,
				isRefreshing: false,
				queueingRemote: false,
			}).disabledByConfig,
		).toBe(true);
	});

	it("should deduplicate and combine banner errors cleanly", () => {
		expect(combineBannerErrors(null, null)).toBeNull();
		expect(combineBannerErrors("err A", null)).toBe("err A");
		expect(combineBannerErrors(null, "err B")).toBe("err B");
		expect(combineBannerErrors("same", "same")).toBe("same");
		expect(combineBannerErrors("err A", "err B")).toBe("err A err B");
	});
});
