import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/useConfig", () => ({
	getConfig: vi.fn().mockResolvedValue("false"),
	setConfig: vi.fn().mockResolvedValue(undefined),
}));

import { ExperienceModeProvider } from "@/hooks/useExperienceMode";
import type { PullReviewSummaryCounts } from "@/types/pull-review";
import type { WorkerMachineSummary } from "@/types/worker";
import { HomeView } from "./HomeView";

const emptyPulls: PullReviewSummaryCounts = {
	total: 0,
	safeFastForward: 0,
	needsStash: 0,
	blocked: 0,
	divergedOrBranch: 0,
	localSafeCount: 0,
};

const activePulls: PullReviewSummaryCounts = {
	total: 3,
	safeFastForward: 2,
	needsStash: 1,
	blocked: 0,
	divergedOrBranch: 0,
	localSafeCount: 2,
};

const sampleMachines: WorkerMachineSummary[] = [
	{
		machine_id: "desktop-1",
		display_name: "Brandon Desktop",
		os: "windows",
		git_version: "2.48.0",
		app_version: "1.21.3",
		last_seen_at: 1700000000,
		last_snapshot_id: "snap-1",
		scan_interval_secs: 1800,
		age_secs: 90,
		stale: false,
		repo_count: 14,
		error_count: 0,
		dirty_count: 1,
		agent_online: true,
	},
	{
		machine_id: "laptop-2",
		display_name: "MacBook Pro",
		os: "macos",
		git_version: "2.47.0",
		app_version: "1.21.3",
		last_seen_at: 1699900000,
		last_snapshot_id: "snap-2",
		scan_interval_secs: 1800,
		age_secs: 100000,
		stale: true,
		repo_count: 9,
		error_count: 0,
		dirty_count: 0,
		agent_online: false,
	},
];

describe("HomeView", () => {
	it("renders all three summary cards, single-computer strip, and guide in Everyday Mode", () => {
		const html = renderToStaticMarkup(
			<ExperienceModeProvider initialMode="everyday">
				<HomeView
					localLabel="Brandon PC"
					localRepoCount={12}
					localDirtyCount={2}
					pullCounts={emptyPulls}
					openPlansCount={4}
					needsCheckPlansCount={1}
					attentionActiveCount={0}
					attentionHighCount={0}
					workerConfigured={false}
					workerMachines={[]}
					localMachineId="desktop-1"
					onChangeView={() => {}}
					onRescan={() => {}}
				/>
			</ExperienceModeProvider>,
		);

		expect(html).toContain("Today at a Glance");
		expect(html).toContain("All projects are up to date");
		expect(html).toContain("4 active plans");
		expect(html).toContain("Single-computer mode");
		expect(html).toContain("Connect another computer");
		expect(html).toContain("Brandon PC");
		expect(html).toContain("This PC");
		expect(html).toContain("How RepoTracker works");
		expect(html).toContain("Read-only");
	});

	it("renders multi-computer status, update breakdown, and Advanced labels", () => {
		const html = renderToStaticMarkup(
			<ExperienceModeProvider initialMode="advanced">
				<HomeView
					localLabel="Brandon Desktop"
					localRepoCount={14}
					localDirtyCount={1}
					pullCounts={activePulls}
					openPlansCount={2}
					needsCheckPlansCount={0}
					attentionActiveCount={5}
					attentionHighCount={2}
					workerConfigured={true}
					workerMachines={sampleMachines}
					localMachineId="desktop-1"
					onChangeView={() => {}}
					onRescan={() => {}}
				/>
			</ExperienceModeProvider>,
		);

		expect(html).toContain("Pull Review");
		expect(html).toContain("3 projects have updates");
		expect(html).toContain("2 safe to update");
		expect(html).toContain("1 need a quick look");
		expect(html).toContain("5 items need a look");
		expect(html).toContain("2 high priority");
		expect(html).toContain("Brandon Desktop");
		expect(html).toContain("MacBook Pro");
		expect(html).toContain("Online");
		expect(html).toContain("Needs Update");
		expect(html).toContain("Open Machines");
	});
});
