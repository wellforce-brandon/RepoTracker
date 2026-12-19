import { describe, expect, it } from "vitest";
import {
	isActiveRemoteJob,
	isCreateRemoteJobResponse,
	isRemoteJob,
	isRemoteJobsListResponse,
	parsePullSafeResult,
	parseSelfUpdateResult,
	parseT3HandoffResult,
	type RemoteJob,
} from "./remote-jobs";

const baseJob: RemoteJob = {
	job_id: "job-1",
	machine_id: "pendragon",
	action: "pull_safe",
	payload: { repo_keys: ["github.com/support-forge/mcp"] },
	status: "pending",
	requested_by: "machine:colt-shine",
	created_at: 1000,
	expires_at: 1900,
	started_at: null,
	completed_at: null,
	result: null,
	error_message: null,
};

describe("remote-jobs type guards", () => {
	it("validates valid job payloads and rejects bad action or status", () => {
		expect(isRemoteJob(baseJob)).toBe(true);
		expect(isRemoteJob({ ...baseJob, action: "shell_exec" })).toBe(false);
		expect(isRemoteJob({ ...baseJob, status: "bogus" })).toBe(false);
		expect(isCreateRemoteJobResponse({ job: baseJob, warning: null })).toBe(true);
		expect(
			isRemoteJobsListResponse({ jobs: [baseJob], next_cursor: null, server_time: 1005 }),
		).toBe(true);
	});

	it("classifies active vs terminal jobs and parses pull_safe results", () => {
		expect(isActiveRemoteJob(baseJob)).toBe(true);
		expect(isActiveRemoteJob({ ...baseJob, status: "running" })).toBe(true);
		expect(isActiveRemoteJob({ ...baseJob, status: "succeeded" })).toBe(false);
		expect(isActiveRemoteJob({ ...baseJob, status: "partial" })).toBe(false);
		expect(isActiveRemoteJob({ ...baseJob, status: "completed_late" })).toBe(false);
		expect(isActiveRemoteJob({ ...baseJob, status: "expired" })).toBe(false);
		expect(isRemoteJob({ ...baseJob, status: "partial" })).toBe(true);
		expect(isRemoteJob({ ...baseJob, status: "completed_late" })).toBe(true);

		const parsed = parsePullSafeResult({
			action: "pull_safe",
			snapshot_pushed: true,
			summary: {
				total: 1,
				pulled_count: 1,
				skipped_count: 0,
				error_count: 0,
				results: [{ path: "/r/mcp", name: "mcp", status: "pulled", message: "Fast-forwarded" }],
			},
		});
		expect(parsed?.summary?.pulled_count).toBe(1);
		expect(parsePullSafeResult({ action: "rescan" })).toBeNull();
	});

	it("validates launch_t3_handoff jobs and parses T3 handoff results", () => {
		const t3Job: RemoteJob = {
			...baseJob,
			action: "launch_t3_handoff",
			payload: { repo_key: "github.com/boardpandas/tcg", save_handoff_file: true },
			status: "succeeded",
		};
		expect(isRemoteJob(t3Job)).toBe(true);
		const parsed = parseT3HandoffResult({
			action: "launch_t3_handoff",
			repo_key: "github.com/boardpandas/tcg",
			repo_name: "tcg",
			thread_id: "thr-1",
			link: "https://app.t3.codes/threads/env/thr-1",
		});
		expect(parsed?.thread_id).toBe("thr-1");
		expect(parsed?.link).toBe("https://app.t3.codes/threads/env/thr-1");
		expect(parseT3HandoffResult({ action: "rescan" })).toBeNull();
	});

	it("validates self_update jobs in list responses and parses self-update results", () => {
		const updateJob: RemoteJob = {
			...baseJob,
			job_id: "job-update-1",
			action: "self_update",
			payload: { check_only: true },
			status: "succeeded",
			result: {
				action: "self_update",
				mode: "desktop",
				current_version: "1.19.0",
				up_to_date: true,
				check_only: true,
				installing: false,
			},
		};
		expect(isRemoteJob(updateJob)).toBe(true);
		expect(
			isRemoteJobsListResponse({
				jobs: [baseJob, updateJob],
				next_cursor: null,
				server_time: 1005,
			}),
		).toBe(true);
		const parsed = parseSelfUpdateResult(updateJob.result);
		expect(parsed?.up_to_date).toBe(true);
		expect(parsed?.current_version).toBe("1.19.0");
		expect(parseSelfUpdateResult({ action: "rescan" })).toBeNull();
	});
});
