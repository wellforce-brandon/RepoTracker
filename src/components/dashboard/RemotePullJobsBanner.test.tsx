import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RemoteJob } from "@/types/remote-jobs";
import { PullReviewFilters } from "./PullReviewFilters";
import { RemotePullJobsBanner } from "./RemotePullJobsBanner";

function makeRescanJob(overrides: Partial<RemoteJob> = {}): RemoteJob {
	return {
		job_id: "job-rescan-1",
		machine_id: "pendragon",
		action: "rescan",
		payload: { fetch: true },
		status: "pending",
		requested_by: "machine:colt-shine",
		created_at: 1_800_000_000,
		expires_at: 1_800_000_900,
		started_at: null,
		completed_at: null,
		result: null,
		error_message: null,
		...overrides,
	};
}

describe("RemotePullJobsBanner", () => {
	it("should render active remote fetch & rescan jobs, completed summaries, warnings, and errors", () => {
		const activePending = makeRescanJob();
		const activeRunning = makeRescanJob({
			job_id: "job-rescan-2",
			machine_id: "workstation",
			payload: { fetch: false },
			status: "running",
			started_at: 1_800_000_010,
		});
		const doneRescan = makeRescanJob({
			job_id: "job-rescan-3",
			machine_id: "laptop",
			status: "succeeded",
			completed_at: 1_800_000_050,
			result: { action: "rescan", repo_count: 14, error_count: 0, pushed: true },
		});

		const html = renderToStaticMarkup(
			<RemotePullJobsBanner
				activeJobs={[activePending, activeRunning]}
				recentDoneJobs={[doneRescan]}
				warning="Machine 'pendragon' agent appears offline."
				error="Machine 'readonly-box' has remote actions disabled."
				onCancelJob={() => {}}
				onDismissJob={() => {}}
			/>,
		);

		expect(html).toContain("pendragon: Remote fetch &amp; rescan");
		expect(html).toContain("Queued (waiting for 30s agent poll)...");
		expect(html).toContain("Cancel");
		expect(html).toContain("workstation: Remote rescan");
		expect(html).toContain("Running on workstation...");
		expect(html).toContain("laptop (rescan): Scanned 14 repo(s) (0 error(s)).");
		expect(html).toContain("agent appears offline.");
		expect(html).toContain("has remote actions disabled.");
	});

	it("should return empty markup when there are no jobs, warnings, or errors", () => {
		const html = renderToStaticMarkup(
			<RemotePullJobsBanner
				activeJobs={[]}
				recentDoneJobs={[]}
				onCancelJob={() => {}}
				onDismissJob={() => {}}
			/>,
		);
		expect(html).toBe("");
	});

	it("should render active and completed self_update jobs", () => {
		const activeUpdate = makeRescanJob({
			job_id: "job-update-active",
			machine_id: "pendragon",
			action: "self_update",
			payload: { check_only: false },
			status: "running",
			started_at: 1_800_000_010,
		});
		const doneUpdate = makeRescanJob({
			job_id: "job-update-done",
			machine_id: "colt-shine",
			action: "self_update",
			payload: { check_only: true },
			status: "succeeded",
			completed_at: 1_800_000_050,
			result: {
				action: "self_update",
				mode: "desktop",
				current_version: "1.19.0",
				up_to_date: true,
				check_only: true,
				installing: false,
			},
		});

		const html = renderToStaticMarkup(
			<RemotePullJobsBanner
				activeJobs={[activeUpdate]}
				recentDoneJobs={[doneUpdate]}
				onCancelJob={() => {}}
				onDismissJob={() => {}}
			/>,
		);

		expect(html).toContain("pendragon: Remote self-update");
		expect(html).toContain("colt-shine (self_update): Already up to date (v1.19.0).");
	});
});

describe("PullReviewFilters", () => {
	it("should render custom scoped button label, title, and disabled state while queueing", () => {
		const html = renderToStaticMarkup(
			<PullReviewFilters
				kpiValues={{
					safe_fast_forward: 2,
					needs_stash: 1,
					blocked: 0,
					diverged_or_branch: 0,
				}}
				bucketFilter="all"
				onBucketFilterChange={() => {}}
				machines={[
					{ machineId: "colt-shine", displayName: "Colt-Shine", repos: [] },
					{ machineId: "pendragon", displayName: "Pendragon", repos: [] },
				]}
				machineFilter="pendragon"
				onMachineFilterChange={() => {}}
				query=""
				onQueryChange={() => {}}
				isRefreshing={true}
				disabled={true}
				refreshButtonLabel="Queueing..."
				refreshButtonTitle="Queue a remote fetch and rescan on Pendragon"
				onFetchRecheckAll={() => {}}
			/>,
		);

		expect(html).toContain("Queueing...");
		expect(html).toContain('title="Queue a remote fetch and rescan on Pendragon"');
		expect(html).toContain("disabled");
	});
});
