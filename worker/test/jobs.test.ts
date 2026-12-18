import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { sha256Hex } from "../src/auth";
import { claimNextRemoteJob, createRemoteJob, pruneOldRemoteJobs } from "../src/jobs";
import type { Env } from "../src/types";
import { createTestD1 } from "./d1-shim";

const COLT_TOKEN = "colt-job-token";
const PEN_TOKEN = "pendragon-job-token";
const MCP_TOKEN = "mcp-job-token";

async function seedJobsEnv() {
	const db = createTestD1();
	const env: Env = {
		DB: db,
		MACHINE_TOKENS_JSON: JSON.stringify({
			"colt-shine": await sha256Hex(COLT_TOKEN),
			pendragon: await sha256Hex(PEN_TOKEN),
		}),
		MCP_TOKEN_HASH: await sha256Hex(MCP_TOKEN),
		DEFAULT_SCAN_INTERVAL_SECS: "1800",
	};

	const now = Math.floor(Date.now() / 1000);
	const insert = db.sqlite.prepare(
		`INSERT INTO machines (machine_id, display_name, os, git_version, app_version, last_seen_at, last_snapshot_id, scan_interval_secs)
     VALUES (?, ?, ?, '2.56.1', '1.12.1', ?, ?, 1800)`,
	);
	insert.run("colt-shine", "Colt-Shine", "windows", now - 30, "snap-1");
	insert.run("pendragon", "Pendragon", "linux", now - 30, "snap-2");
	return { db, env, now };
}

function req(
	path: string,
	init: { method?: string; token?: string; body?: unknown } = {},
): Request {
	const headers: Record<string, string> = {};
	if (init.token) headers.Authorization = `Bearer ${init.token}`;
	if (init.body !== undefined) headers["Content-Type"] = "application/json";
	return new Request(`https://worker.test${path}`, {
		method: init.method ?? "GET",
		headers,
		body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
	});
}

describe("remote jobs API and domain", () => {
	it("runs full create -> claim -> complete lifecycle for pull_safe and rescan with auth isolation", async () => {
		const app = createApp();
		const { env } = await seedJobsEnv();

		// Warning included when agent has never polled yet
		const createRes = await app.fetch(
			req("/v1/machines/pendragon/jobs", {
				method: "POST",
				token: COLT_TOKEN,
				body: {
					action: "pull_safe",
					payload: {
						repo_keys: ["GitHub.com/Support-Forge/MCP", "github.com/support-forge/mcp"],
						fetch: true,
					},
				},
			}),
			env,
		);
		expect(createRes.status).toBe(201);
		const created = (await createRes.json()) as {
			job: {
				job_id: string;
				machine_id: string;
				action: string;
				status: string;
				payload: { repo_keys?: string[]; fetch?: boolean };
				requested_by: string;
			};
			warning: string | null;
		};
		expect(created.job.machine_id).toBe("pendragon");
		expect(created.job.action).toBe("pull_safe");
		expect(created.job.status).toBe("pending");
		expect(created.job.requested_by).toBe("machine:colt-shine");
		expect(created.job.payload.repo_keys).toEqual(["github.com/support-forge/mcp"]);
		expect(created.job.payload.fetch).toBe(true);
		expect(created.warning).toContain("has not checked in yet");

		// MCP token cannot claim or complete
		const mcpClaim = await app.fetch(
			req("/v1/machines/me/jobs/claim", {
				method: "POST",
				token: MCP_TOKEN,
				body: { allow_remote_actions: true },
			}),
			env,
		);
		expect(mcpClaim.status).toBe(401);

		const mcpComplete = await app.fetch(
			req(`/v1/jobs/${created.job.job_id}/complete`, {
				method: "POST",
				token: MCP_TOKEN,
				body: { status: "succeeded" },
			}),
			env,
		);
		expect(mcpComplete.status).toBe(401);

		// Colt-Shine cannot claim Pendragon's job
		const coltClaim = await app.fetch(
			req("/v1/machines/me/jobs/claim", {
				method: "POST",
				token: COLT_TOKEN,
				body: { allow_remote_actions: true },
			}),
			env,
		);
		expect(coltClaim.status).toBe(200);
		expect(((await coltClaim.json()) as { job: unknown }).job).toBeNull();

		// Pendragon claims atomically
		const penClaim = await app.fetch(
			req("/v1/machines/me/jobs/claim", {
				method: "POST",
				token: PEN_TOKEN,
				body: { allow_remote_actions: true },
			}),
			env,
		);
		expect(penClaim.status).toBe(200);
		const claimed = (await penClaim.json()) as { job: { job_id: string; status: string } };
		expect(claimed.job.job_id).toBe(created.job.job_id);
		expect(claimed.job.status).toBe("running");

		// Colt-Shine cannot complete Pendragon's job (403)
		const wrongComplete = await app.fetch(
			req(`/v1/jobs/${created.job.job_id}/complete`, {
				method: "POST",
				token: COLT_TOKEN,
				body: { status: "succeeded" },
			}),
			env,
		);
		expect(wrongComplete.status).toBe(403);

		// Cannot cancel once running (409)
		const cancelRunning = await app.fetch(
			req(`/v1/jobs/${created.job.job_id}/cancel`, {
				method: "POST",
				token: COLT_TOKEN,
			}),
			env,
		);
		expect(cancelRunning.status).toBe(409);

		// Pendragon completes job
		const penComplete = await app.fetch(
			req(`/v1/jobs/${created.job.job_id}/complete`, {
				method: "POST",
				token: PEN_TOKEN,
				body: { status: "succeeded", result: { action: "pull_safe", pulled_count: 1 } },
			}),
			env,
		);
		expect(penComplete.status).toBe(200);
		const completed = (await penComplete.json()) as {
			job: { status: string; result: { pulled_count: number } };
		};
		expect(completed.job.status).toBe("succeeded");
		expect(completed.job.result.pulled_count).toBe(1);

		// Queue & complete a rescan job too; GET /v1/machines reflects agent status
		const rescanCreate = await app.fetch(
			req("/v1/machines/pendragon/jobs", {
				method: "POST",
				token: MCP_TOKEN,
				body: { action: "rescan", payload: { fetch: false } },
			}),
			env,
		);
		expect(rescanCreate.status).toBe(201);
		const rescanJob = (await rescanCreate.json()) as {
			job: { job_id: string };
			warning: string | null;
		};
		expect(rescanJob.warning).toBeNull();

		const machinesRes = await app.fetch(req("/v1/machines", { token: COLT_TOKEN }), env);
		expect(machinesRes.status).toBe(200);
		const machinesBody = (await machinesRes.json()) as {
			machines: Array<{
				machine_id: string;
				agent_online: boolean;
				agent_last_seen_at: number | null;
				allow_remote_actions: boolean;
			}>;
		};
		const pen = machinesBody.machines.find((m) => m.machine_id === "pendragon");
		expect(pen?.agent_online).toBe(true);
		expect(pen?.agent_last_seen_at).toBeTypeOf("number");
		expect(pen?.allow_remote_actions).toBe(true);

		const colt = machinesBody.machines.find((m) => m.machine_id === "colt-shine");
		expect(colt?.agent_online).toBe(true);
		expect(colt?.allow_remote_actions).toBe(true);
	});

	it("throttles idle poll heartbeat writes and refuses jobs when allow_remote_actions is false", async () => {
		const { db, env, now } = await seedJobsEnv();

		// First idle poll writes heartbeat
		const first = await claimNextRemoteJob(env, "pendragon", { allowRemoteActions: false }, now);
		expect(first.job).toBeNull();
		const row1 = db.sqlite
			.prepare(
				"SELECT agent_last_seen_at, allow_remote_actions FROM machines WHERE machine_id = 'pendragon'",
			)
			.get() as { agent_last_seen_at: number; allow_remote_actions: number };
		expect(row1.agent_last_seen_at).toBe(now);
		expect(row1.allow_remote_actions).toBe(0);

		// Second idle poll within 300s performs 0 heartbeat writes (timestamp unchanged)
		await claimNextRemoteJob(env, "pendragon", { allowRemoteActions: false }, now + 30);
		const row2 = db.sqlite
			.prepare("SELECT agent_last_seen_at FROM machines WHERE machine_id = 'pendragon'")
			.get() as { agent_last_seen_at: number };
		expect(row2.agent_last_seen_at).toBe(now);

		// Poll after 300s updates heartbeat
		await claimNextRemoteJob(env, "pendragon", { allowRemoteActions: false }, now + 301);
		const row3 = db.sqlite
			.prepare("SELECT agent_last_seen_at FROM machines WHERE machine_id = 'pendragon'")
			.get() as { agent_last_seen_at: number };
		expect(row3.agent_last_seen_at).toBe(now + 301);

		// Refuses job creation when machine reported allow_remote_actions = false
		await expect(
			createRemoteJob(
				env,
				{ machineId: "pendragon", action: "rescan", requestedBy: "mcp" },
				now + 305,
			),
		).rejects.toMatchObject({ status: 409, code: "remote_actions_disabled" });
	});

	it("cancels pending jobs, expires stale jobs, and prunes old terminal jobs", async () => {
		const app = createApp();
		const { db, env, now } = await seedJobsEnv();

		const { job: pendingJob } = await createRemoteJob(
			env,
			{ machineId: "pendragon", action: "rescan", requestedBy: "mcp", ttlMinutes: 5 },
			now,
		);
		const cancelRes = await app.fetch(
			req(`/v1/jobs/${pendingJob.job_id}/cancel`, { method: "POST", token: COLT_TOKEN }),
			env,
		);
		expect(cancelRes.status).toBe(200);
		expect(((await cancelRes.json()) as { cancelled: boolean }).cancelled).toBe(true);

		// Expired pending job is skipped by claim and marked expired
		const { job: expiringJob } = await createRemoteJob(
			env,
			{ machineId: "pendragon", action: "rescan", requestedBy: "mcp", ttlMinutes: 1 },
			now,
		);
		const claimLate = await claimNextRemoteJob(
			env,
			"pendragon",
			{ allowRemoteActions: true },
			now + 120,
		);
		expect(claimLate.job).toBeNull();
		const expiredRow = db.sqlite
			.prepare("SELECT status FROM remote_jobs WHERE job_id = ?")
			.get(expiringJob.job_id) as { status: string };
		expect(expiredRow.status).toBe("expired");

		// Prune deletes terminal jobs older than 14 days
		const pruneRes = await pruneOldRemoteJobs(db, now + 15 * 86400);
		expect(pruneRes.deletedJobs).toBe(2);
	});
});
