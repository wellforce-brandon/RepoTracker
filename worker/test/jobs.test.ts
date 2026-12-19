import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { sha256Hex } from "../src/auth";
import {
	claimNextRemoteJob,
	createRemoteJob,
	JOB_TIMEOUT_ERROR,
	pruneOldRemoteJobs,
} from "../src/jobs";
import { serializeResultCapped } from "../src/jobs_types";
import type { Env } from "../src/types";
import { createTestD1 } from "./d1-shim";

const COLT_TOKEN = "colt-job-token";
const PEN_TOKEN = "pendragon-job-token";
const OTHER_TOKEN = "other-job-token";
const MCP_TOKEN = "mcp-job-token";

async function seedJobsEnv() {
	const db = createTestD1();
	const env: Env = {
		DB: db,
		MACHINE_TOKENS_JSON: JSON.stringify({
			"colt-shine": await sha256Hex(COLT_TOKEN),
			pendragon: await sha256Hex(PEN_TOKEN),
			"other-box": await sha256Hex(OTHER_TOKEN),
		}),
		MCP_TOKEN_HASH: await sha256Hex(MCP_TOKEN),
		DEFAULT_SCAN_INTERVAL_SECS: "1800",
	};

	const now = Math.floor(Date.now() / 1000);
	const insert = db.sqlite.prepare(
		`INSERT INTO machines (machine_id, display_name, os, git_version, app_version, last_seen_at, last_snapshot_id, scan_interval_secs)
     VALUES (?, ?, ?, '2.56.1', '1.15.0', ?, ?, 1800)`,
	);
	insert.run("colt-shine", "Colt-Shine", "windows", now - 30, "snap-1");
	insert.run("pendragon", "Pendragon", "linux", now - 30, "snap-2");
	insert.run("other-box", "Other", "linux", now - 30, "snap-3");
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
	it("rejects agent_never_seen, then runs create -> claim -> heartbeat -> complete lifecycle with auth isolation", async () => {
		const app = createApp();
		const { env } = await seedJobsEnv();

		// Reject when agent has never checked in yet
		const neverSeen = await app.fetch(
			req("/v1/machines/pendragon/jobs", {
				method: "POST",
				token: COLT_TOKEN,
				body: { action: "rescan" },
			}),
			env,
		);
		expect(neverSeen.status).toBe(409);
		const neverBody = (await neverSeen.json()) as { error: string };
		expect(neverBody.error).toBe("agent_never_seen");

		// Pendragon checks in once with allow_remote_actions=true
		const initialClaim = await app.fetch(
			req("/v1/machines/me/jobs/claim", {
				method: "POST",
				token: PEN_TOKEN,
				body: { allow_remote_actions: true },
			}),
			env,
		);
		expect(initialClaim.status).toBe(200);
		expect(((await initialClaim.json()) as { job: unknown }).job).toBeNull();

		// Now Colt-Shine can queue pull_safe on Pendragon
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
		expect(created.warning).toBeNull();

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
		const claimed = (await penClaim.json()) as {
			job: { job_id: string; status: string; lease_expires_at: number | null };
		};
		expect(claimed.job.job_id).toBe(created.job.job_id);
		expect(claimed.job.status).toBe("running");
		expect(claimed.job.lease_expires_at).toBeTypeOf("number");

		// Colt-Shine cannot heartbeat or complete Pendragon's job (403)
		const wrongHb = await app.fetch(
			req(`/v1/jobs/${created.job.job_id}/heartbeat`, { method: "POST", token: COLT_TOKEN }),
			env,
		);
		expect(wrongHb.status).toBe(403);

		const wrongComplete = await app.fetch(
			req(`/v1/jobs/${created.job.job_id}/complete`, {
				method: "POST",
				token: COLT_TOKEN,
				body: { status: "succeeded" },
			}),
			env,
		);
		expect(wrongComplete.status).toBe(403);

		// Pendragon extends lease via heartbeat
		const penHb = await app.fetch(
			req(`/v1/jobs/${created.job.job_id}/heartbeat`, { method: "POST", token: PEN_TOKEN }),
			env,
		);
		expect(penHb.status).toBe(200);
		const hbBody = (await penHb.json()) as { ok: boolean; lease_expires_at: number };
		expect(hbBody.ok).toBe(true);
		expect(hbBody.lease_expires_at).toBeGreaterThanOrEqual(claimed.job.lease_expires_at ?? 0);

		// Cannot cancel once running (409)
		const cancelRunning = await app.fetch(
			req(`/v1/jobs/${created.job.job_id}/cancel`, {
				method: "POST",
				token: COLT_TOKEN,
			}),
			env,
		);
		expect(cancelRunning.status).toBe(409);

		// Pendragon completes job with 'partial'
		const penComplete = await app.fetch(
			req(`/v1/jobs/${created.job.job_id}/complete`, {
				method: "POST",
				token: PEN_TOKEN,
				body: {
					status: "partial",
					result: { action: "pull_safe", pulled_count: 1 },
					error_message: "1 repo failed",
				},
			}),
			env,
		);
		expect(penComplete.status).toBe(200);
		const completed = (await penComplete.json()) as {
			job: { status: string; result: { pulled_count: number } };
		};
		expect(completed.job.status).toBe("partial");
		expect(completed.job.result.pulled_count).toBe(1);
	});

	it("enforces accept_jobs_from on create and cancel while allowing self-cancel", async () => {
		const app = createApp();
		const { db, env, now } = await seedJobsEnv();

		db.sqlite
			.prepare(
				"UPDATE machines SET agent_last_seen_at = ?, allow_remote_actions = 1, accept_jobs_from = ? WHERE machine_id = 'pendragon'",
			)
			.run(now, JSON.stringify(["colt-shine"]));

		// other-box is blocked from creating on pendragon
		const deniedCreate = await app.fetch(
			req("/v1/machines/pendragon/jobs", {
				method: "POST",
				token: OTHER_TOKEN,
				body: { action: "rescan" },
			}),
			env,
		);
		expect(deniedCreate.status).toBe(403);

		// colt-shine is allowed
		const allowedCreate = await app.fetch(
			req("/v1/machines/pendragon/jobs", {
				method: "POST",
				token: COLT_TOKEN,
				body: { action: "rescan" },
			}),
			env,
		);
		expect(allowedCreate.status).toBe(201);
		const jobId = ((await allowedCreate.json()) as { job: { job_id: string } }).job.job_id;

		// other-box cannot cancel colt-shine's job on pendragon
		const deniedCancel = await app.fetch(
			req(`/v1/jobs/${jobId}/cancel`, { method: "POST", token: OTHER_TOKEN }),
			env,
		);
		expect(deniedCancel.status).toBe(403);

		// target machine (pendragon) can always cancel its own jobs even when mcp_only
		db.sqlite
			.prepare(
				"UPDATE machines SET accept_jobs_from = '\"mcp_only\"' WHERE machine_id = 'pendragon'",
			)
			.run();
		const blockedColtNow = await app.fetch(
			req("/v1/machines/pendragon/jobs", {
				method: "POST",
				token: COLT_TOKEN,
				body: { action: "rescan" },
			}),
			env,
		);
		expect(blockedColtNow.status).toBe(403);

		const selfCancel = await app.fetch(
			req(`/v1/jobs/${jobId}/cancel`, { method: "POST", token: PEN_TOKEN }),
			env,
		);
		expect(selfCancel.status).toBe(200);
		expect(((await selfCancel.json()) as { cancelled: boolean }).cancelled).toBe(true);
	});

	it("stores late completion results as completed_late and handles pure GET reads, UTF-8 byte cap, and unknown actions", async () => {
		const app = createApp();
		const { db, env, now } = await seedJobsEnv();

		db.sqlite
			.prepare(
				"UPDATE machines SET agent_last_seen_at = ?, allow_remote_actions = 1 WHERE machine_id = 'pendragon'",
			)
			.run(now);

		// 1. Corrupt unknown action stored in D1 fails instead of executing as pull_safe
		db.sqlite
			.prepare(
				`INSERT INTO remote_jobs (job_id, machine_id, action, payload_json, status, requested_by, created_at, expires_at)
         VALUES ('corrupt-job-1', 'pendragon', 'rm_rf', '{}', 'pending', 'mcp', ?, ?)`,
			)
			.run(now, now + 900);
		const claimCorrupt = await claimNextRemoteJob(
			env,
			"pendragon",
			{ allowRemoteActions: true },
			now,
		);
		expect(claimCorrupt.job).toBeNull();
		const corruptRow = db.sqlite
			.prepare("SELECT status, error_message FROM remote_jobs WHERE job_id = 'corrupt-job-1'")
			.get() as { status: string; error_message: string };
		expect(corruptRow.status).toBe("failed");
		expect(corruptRow.error_message).toContain("Unknown stored job action");

		// 2. Pure GET read projects expired status without writing D1
		db.sqlite
			.prepare(
				`INSERT INTO remote_jobs (job_id, machine_id, action, payload_json, status, requested_by, created_at, expires_at)
         VALUES ('expired-read-only', 'pendragon', 'rescan', '{}', 'pending', 'mcp', ?, ?)`,
			)
			.run(now - 2000, now - 10);
		const getRes = await app.fetch(req("/v1/jobs/expired-read-only", { token: COLT_TOKEN }), env);
		expect(getRes.status).toBe(200);
		expect(((await getRes.json()) as { job: { status: string } }).job.status).toBe("expired");
		const listRes = await app.fetch(
			req("/v1/jobs?machine=pendragon&status=expired", { token: COLT_TOKEN }),
			env,
		);
		expect(listRes.status).toBe(200);
		expect(
			((await listRes.json()) as { jobs: Array<{ job_id: string }> }).jobs.some(
				(j) => j.job_id === "expired-read-only",
			),
		).toBe(true);
		const stillPendingInDb = db.sqlite
			.prepare("SELECT status FROM remote_jobs WHERE job_id = 'expired-read-only'")
			.get() as { status: string };
		expect(stillPendingInDb.status).toBe("pending");

		// 3. Timed-out running job accepts late result as completed_late
		db.sqlite
			.prepare(
				`INSERT INTO remote_jobs (job_id, machine_id, action, payload_json, status, requested_by, created_at, expires_at, started_at, completed_at, error_message)
         VALUES ('late-job-1', 'pendragon', 'pull_safe', '{}', 'failed', 'mcp', ?, ?, ?, ?, ?)`,
			)
			.run(now - 1200, now - 300, now - 1100, now - 500, JOB_TIMEOUT_ERROR);
		const lateRes = await app.fetch(
			req("/v1/jobs/late-job-1/complete", {
				method: "POST",
				token: PEN_TOKEN,
				body: { status: "succeeded", result: { action: "pull_safe", pulled_count: 2 } },
			}),
			env,
		);
		expect(lateRes.status).toBe(200);
		const lateBody = (await lateRes.json()) as {
			job: { status: string; result: { pulled_count: number } };
		};
		expect(lateBody.job.status).toBe("completed_late");
		expect(lateBody.job.result.pulled_count).toBe(2);

		// 4. UTF-8 byte cap counts bytes, not UTF-16 chars (20,000 4-byte emoji = 80,000 UTF-8 bytes > 65,536)
		const bigEmoji = "🚀".repeat(20000);
		const capped = serializeResultCapped({ action: "pull_safe", note: bigEmoji });
		expect(capped).not.toBeNull();
		expect(JSON.parse(capped ?? "{}").truncated).toBe(true);

		// 5. Prune cleans all terminal statuses including partial and completed_late
		const { job: pendingJob } = await createRemoteJob(
			env,
			{ machineId: "pendragon", action: "rescan", requestedBy: "mcp", ttlMinutes: 5 },
			now,
		);
		await app.fetch(
			req(`/v1/jobs/${pendingJob.job_id}/cancel`, { method: "POST", token: COLT_TOKEN }),
			env,
		);
		const pruneRes = await pruneOldRemoteJobs(db, now + 15 * 86400);
		expect(pruneRes.deletedJobs).toBe(4);
	});

	it("validates launch_t3_handoff payload strictly", async () => {
		const app = createApp();
		const { db, env, now } = await seedJobsEnv();
		db.sqlite
			.prepare(
				"UPDATE machines SET agent_last_seen_at = ?, allow_remote_actions = 1 WHERE machine_id = 'pendragon'",
			)
			.run(now);

		const missingKey = await app.fetch(
			req("/v1/machines/pendragon/jobs", {
				method: "POST",
				token: COLT_TOKEN,
				body: { action: "launch_t3_handoff", payload: {} },
			}),
			env,
		);
		expect(missingKey.status).toBe(400);

		const unpairedProvider = await app.fetch(
			req("/v1/machines/pendragon/jobs", {
				method: "POST",
				token: COLT_TOKEN,
				body: {
					action: "launch_t3_handoff",
					payload: { repo_key: "github.com/boardpandas/tcg", provider: "antigravity" },
				},
			}),
			env,
		);
		expect(unpairedProvider.status).toBe(400);

		const badDir = await app.fetch(
			req("/v1/machines/pendragon/jobs", {
				method: "POST",
				token: COLT_TOKEN,
				body: {
					action: "launch_t3_handoff",
					payload: { repo_key: "github.com/boardpandas/tcg", handoff_dir: "../escape" },
				},
			}),
			env,
		);
		expect(badDir.status).toBe(400);

		const validRes = await app.fetch(
			req("/v1/machines/pendragon/jobs", {
				method: "POST",
				token: COLT_TOKEN,
				body: {
					action: "launch_t3_handoff",
					payload: {
						repo_key: "GitHub.com/BoardPandas/tcg",
						title: "Resolve tcg blockers",
						handoff_dir: "tasks/handoffs",
						save_handoff_file: true,
						provider: "antigravity",
						model: "gemini-pro:high",
					},
				},
			}),
			env,
		);
		expect(validRes.status).toBe(201);
		const created = (await validRes.json()) as {
			job: { action: string; payload: Record<string, unknown> };
		};
		expect(created.job.action).toBe("launch_t3_handoff");
		expect(created.job.payload.repo_key).toBe("github.com/boardpandas/tcg");
		expect(created.job.payload.save_handoff_file).toBe(true);
		expect(created.job.payload.provider).toBe("antigravity");
	});

	it("validates read_plan_file payload strictly and applies 384 KB result cap", async () => {
		const app = createApp();
		const { db, env, now } = await seedJobsEnv();
		db.sqlite
			.prepare(
				"UPDATE machines SET agent_last_seen_at = ?, allow_remote_actions = 1 WHERE machine_id = 'pendragon'",
			)
			.run(now);

		const badPayloads = [
			{ repo_key: "github.com/org/caravail" },
			{ repo_key: "github.com/org/caravail", rel_path: "../secret.md" },
			{ repo_key: "github.com/org/caravail", rel_path: "/etc/passwd.md" },
			{ repo_key: "github.com/org/caravail", rel_path: "C:/plans/a.md" },
			{ repo_key: "github.com/org/caravail", rel_path: "tasks/script.sh" },
			{ repo_key: "github.com/org/caravail", rel_path: "tasks/plan.md\n" },
			{
				repo_key: "github.com/org/caravail",
				rel_path: "tasks/plan.md",
				source_worktree: "../escape",
			},
			{
				repo_key: "github.com/org/caravail",
				rel_path: "tasks/plan.md",
				source_worktree: "/abs/wt",
			},
		];
		for (const payload of badPayloads) {
			const res = await app.fetch(
				req("/v1/machines/pendragon/jobs", {
					method: "POST",
					token: COLT_TOKEN,
					body: { action: "read_plan_file", payload },
				}),
				env,
			);
			expect(res.status).toBe(400);
		}

		const validRes = await app.fetch(
			req("/v1/machines/pendragon/jobs", {
				method: "POST",
				token: COLT_TOKEN,
				body: {
					action: "read_plan_file",
					payload: {
						repo_key: "GitHub.com/Org/Caravail",
						rel_path: "tasks\\2026-12-08-caravail-app-plan.md",
						source_worktree: "caravail-wt1",
					},
				},
			}),
			env,
		);
		expect(validRes.status).toBe(201);
		const created = (await validRes.json()) as {
			job: { action: string; payload: Record<string, unknown> };
		};
		expect(created.job.action).toBe("read_plan_file");
		expect(created.job.payload.repo_key).toBe("github.com/org/caravail");
		expect(created.job.payload.rel_path).toBe("tasks/2026-12-08-caravail-app-plan.md");
		expect(created.job.payload.source_worktree).toBe("caravail-wt1");

		// 200 KB Markdown passes under the 384 KB cap for read_plan_file
		const mediumMd = `# Plan\n${"a".repeat(200_000)}`;
		const uncapped = serializeResultCapped({
			action: "read_plan_file",
			content: mediumMd,
			size_bytes: mediumMd.length,
			truncated: false,
		});
		expect(uncapped).not.toBeNull();
		const parsedOk = JSON.parse(uncapped ?? "{}") as { truncated: boolean; content: string };
		expect(parsedOk.truncated).toBe(false);
		expect(parsedOk.content.length).toBe(mediumMd.length);

		// Above 384 KB falls back with action + size_bytes + truncated: true
		const hugeMd = "x".repeat(420_000);
		const capped = serializeResultCapped({
			action: "read_plan_file",
			content: hugeMd,
			size_bytes: hugeMd.length,
			truncated: false,
		});
		expect(capped).not.toBeNull();
		const parsedFallback = JSON.parse(capped ?? "{}") as {
			truncated: boolean;
			action: string;
			size_bytes: number;
		};
		expect(parsedFallback.truncated).toBe(true);
		expect(parsedFallback.action).toBe("read_plan_file");
		expect(parsedFallback.size_bytes).toBe(hugeMd.length);
	});
});
