import { describe, expect, it } from "vitest";
import type { RepoRow } from "@/hooks/useRepos";
import type { WorkerPlanItem } from "@/types/cleanup";
import type { MachineReposInput } from "@/types/compare";
import {
	buildTriageQueue,
	countDistinctOpenPlans,
	groupPlansAcrossMachines,
	isClosedPlanStatus,
	planGroupKey,
	suggestTriageAction,
} from "./plans";

function makePlan(overrides: Partial<WorkerPlanItem> = {}): WorkerPlanItem {
	return {
		machine_id: "pendragon",
		repo_key: "github.com/boardpandas/vigilis",
		repo_name: "vigilis",
		pinned: false,
		path: "tasks/2026-09-24-crm-pivot-reports-plan.md",
		title: "CRM Reports (#1065) implementation plan",
		open_tasks: 17,
		done_tasks: 3,
		modified_at: 1794500000,
		committed: true,
		is_handoff: false,
		...overrides,
	};
}

function makeRepo(overrides: Partial<RepoRow> = {}): RepoRow {
	return {
		id: 1,
		name: "vigilis",
		localPath: "C:\\Github\\vigilis",
		githubUrl: "https://github.com/boardpandas/vigilis",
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
		repoKey: "github.com/boardpandas/vigilis",
		plans: [],
		...overrides,
	};
}

describe("plan grouping across machines", () => {
	it("merges identical plans across pendragon and colt-shine with local machine first", () => {
		const plans = [
			makePlan({ machine_id: "pendragon", modified_at: 1794500000 }),
			makePlan({ machine_id: "colt-shine", modified_at: 1794400000 }),
		];
		const displayNames = new Map([
			["colt-shine", "Colt-Shine"],
			["pendragon", "Pendragon"],
		]);

		const grouped = groupPlansAcrossMachines(plans, {
			machineDisplayNames: displayNames,
			localMachineId: "colt-shine",
		});

		expect(grouped).toHaveLength(1);
		expect(grouped[0]?.machines.map((m) => m.displayName)).toEqual(["Colt-Shine", "Pendragon"]);
		expect(grouped[0]?.primaryMachineId).toBe("colt-shine");
		expect(grouped[0]?.countsDiffer).toBe(false);
		expect(grouped[0]?.hasUncommitted).toBe(false);
		expect(grouped[0]?.allUncommitted).toBe(false);
	});

	it("normalizes Windows backslashes and casing in repo_key and path", () => {
		const plans = [
			makePlan({
				machine_id: "colt-shine",
				repo_key: "GitHub.com/BoardPandas/Vigilis",
				path: "tasks\\2026-09-24-CRM-Pivot-Reports-Plan.md",
			}),
			makePlan({
				machine_id: "pendragon",
				repo_key: "github.com/boardpandas/vigilis",
				path: "tasks/2026-09-24-crm-pivot-reports-plan.md",
			}),
		];

		expect(planGroupKey(plans[0]?.repo_key ?? "", plans[0]?.path ?? "")).toBe(
			planGroupKey(plans[1]?.repo_key ?? "", plans[1]?.path ?? ""),
		);

		const grouped = groupPlansAcrossMachines(plans, { localMachineId: "colt-shine" });
		expect(grouped).toHaveLength(1);
		expect(grouped[0]?.path).toBe("tasks/2026-09-24-CRM-Pivot-Reports-Plan.md");
		expect(grouped[0]?.machines).toHaveLength(2);
	});

	it("detects diverged counts, mixed commit states, and prefers uncommitted machine as primary", () => {
		const plans = [
			makePlan({
				machine_id: "colt-shine",
				open_tasks: 10,
				done_tasks: 5,
				committed: true,
				modified_at: 2000,
			}),
			makePlan({
				machine_id: "pendragon",
				open_tasks: 14,
				done_tasks: 3,
				committed: false,
				modified_at: 3000,
			}),
		];

		const grouped = groupPlansAcrossMachines(plans, { localMachineId: "colt-shine" });
		expect(grouped).toHaveLength(1);
		const item = grouped[0];
		expect(item?.countsDiffer).toBe(true);
		expect(item?.hasUncommitted).toBe(true);
		expect(item?.allUncommitted).toBe(false);
		expect(item?.primaryMachineId).toBe("pendragon");
		expect(item?.openTasks).toBe(14);
		expect(item?.doneTasks).toBe(5);
		expect(item?.modifiedAt).toBe(3000);
	});

	it("keeps local-only repos with no shared remote separate", () => {
		const plans = [
			makePlan({
				machine_id: "colt-shine",
				repo_key: "local:colt-shine:C:\\Github\\scratch",
				repo_name: "scratch",
				path: "tasks/idea.md",
			}),
			makePlan({
				machine_id: "pendragon",
				repo_key: "local:pendragon:/home/brandon/Repos/scratch",
				repo_name: "scratch",
				path: "tasks/idea.md",
			}),
		];

		const grouped = groupPlansAcrossMachines(plans);
		expect(grouped).toHaveLength(2);
	});

	it("deduplicates duplicate machine entries within a bucket preferring newer modified_at", () => {
		const plans = [
			makePlan({ machine_id: "pendragon", open_tasks: 2, modified_at: 100 }),
			makePlan({ machine_id: "pendragon", open_tasks: 5, modified_at: 200 }),
		];

		const grouped = groupPlansAcrossMachines(plans);
		expect(grouped).toHaveLength(1);
		expect(grouped[0]?.machines).toHaveLength(1);
		expect(grouped[0]?.openTasks).toBe(5);
	});

	it("deduplicates open non-handoff plans across machines for sidebar badge count", () => {
		const sharedPlan = {
			path: "tasks/shared.md",
			title: "Shared",
			open_tasks: 4,
			done_tasks: 0,
			modified_at: 1000,
			committed: true,
			is_handoff: false,
		};
		const handoffPlan = {
			path: "tasks/handoffs/2026-12-18-vigilis-resolution.md",
			title: "Handoff",
			open_tasks: 2,
			done_tasks: 0,
			modified_at: 1000,
			committed: false,
			is_handoff: true,
		};
		const machines: MachineReposInput[] = [
			{
				machineId: "colt-shine",
				displayName: "Colt-Shine",
				repos: [
					makeRepo({
						plans: [
							{ ...sharedPlan, path: "tasks\\shared.md" },
							handoffPlan,
							{ ...sharedPlan, path: "tasks/done.md", open_tasks: 0, done_tasks: 3 },
						],
					}),
				],
			},
			{
				machineId: "pendragon",
				displayName: "Pendragon",
				repos: [
					makeRepo({
						plans: [sharedPlan, { ...sharedPlan, path: "tasks/pendragon-only.md", open_tasks: 1 }],
					}),
				],
			},
		];

		expect(countDistinctOpenPlans(machines, [])).toBe(2);
		expect(
			countDistinctOpenPlans(
				[],
				[
					makeRepo({
						plans: [sharedPlan, handoffPlan],
					}),
				],
			),
		).toBe(1);
	});

	it("groups -plan and -spec files into one family row and builds triage queue sorted by status and age", () => {
		const now = 1_800_000_000;
		const plans = [
			makePlan({
				path: "tasks/2026-12-10-billing-plan.md",
				title: "Billing Plan",
				open_tasks: 2,
				done_tasks: 1,
				modified_at: now - 86400 * 45,
			}),
			makePlan({
				path: "tasks/2026-12-10-billing-spec.md",
				title: "Billing Spec",
				open_tasks: 0,
				done_tasks: 0,
				modified_at: now - 86400 * 46,
			}),
			makePlan({
				path: "tasks/2026-12-01-finished.md",
				title: "Finished Plan",
				open_tasks: 0,
				done_tasks: 5,
				modified_at: now - 86400 * 10,
			}),
			makePlan({
				path: "tasks/2026-12-18-explicit.md",
				title: "Explicit Active",
				open_tasks: 1,
				done_tasks: 0,
				frontmatter_status: "active",
				modified_at: now - 1000,
			}),
		];

		const grouped = groupPlansAcrossMachines(plans, { nowSecs: now, staleDays: 30 });
		expect(grouped).toHaveLength(3);
		const billing = grouped.find((g) => g.path === "tasks/2026-12-10-billing-plan.md");
		expect(billing?.familyMembers.map((m) => m.role)).toEqual(["plan", "spec"]);
		expect(billing?.status).toBe("stale");

		const triage = buildTriageQueue(grouped);
		// Explicit frontmatter plan is excluded from triage; inferred done comes before stale
		expect(triage.map((g) => g.path)).toEqual([
			"tasks/2026-12-01-finished.md",
			"tasks/2026-12-10-billing-plan.md",
		]);
		const [firstTriage, secondTriage] = triage;
		expect(firstTriage && suggestTriageAction(firstTriage)).toBe("done");
		expect(secondTriage && suggestTriageAction(secondTriage)).toBe("parked");
	});

	it("identifies closed plan statuses and excludes superseded plans from open counts", () => {
		expect(isClosedPlanStatus("done")).toBe(true);
		expect(isClosedPlanStatus("superseded")).toBe(true);
		expect(isClosedPlanStatus("dropped")).toBe(true);
		expect(isClosedPlanStatus("parked")).toBe(true);
		expect(isClosedPlanStatus("active")).toBe(false);
		expect(isClosedPlanStatus("stale")).toBe(false);
		expect(isClosedPlanStatus(null)).toBe(false);

		const repoWithClosed = makeRepo({
			plans: [
				{
					path: "tasks/active.md",
					title: "Active",
					open_tasks: 2,
					done_tasks: 0,
					modified_at: 1000,
					committed: true,
					is_handoff: false,
					frontmatter_status: "active",
				},
				{
					path: "tasks/old-superseded.md",
					title: "Old Superseded",
					open_tasks: 5,
					done_tasks: 1,
					modified_at: 1000,
					committed: true,
					is_handoff: false,
					frontmatter_status: "superseded",
				},
				{
					path: "tasks/parked.md",
					title: "Parked",
					open_tasks: 3,
					done_tasks: 0,
					modified_at: 1000,
					committed: true,
					is_handoff: false,
					frontmatter_status: "parked",
				},
			],
		});

		expect(
			countDistinctOpenPlans(
				[{ machineId: "pendragon", displayName: "Pendragon", repos: [repoWithClosed] }],
				[],
			),
		).toBe(1);
		expect(countDistinctOpenPlans([], [repoWithClosed])).toBe(1);
	});
});
