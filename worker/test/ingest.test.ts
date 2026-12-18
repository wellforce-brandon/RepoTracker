import { describe, expect, it } from "vitest";
import snapshotSchema from "../../schema/snapshot.schema.json";
import { createApp } from "../src/app";
import { sha256Hex } from "../src/auth";
import type { Env, MachineInfo, RepoState } from "../src/types";
import { repoStateSchema } from "../src/validate";
import { createTestD1 } from "./d1-shim";

const COLT_TOKEN = "colt-secret-token-123";
const PENDRAGON_TOKEN = "pendragon-secret-token-456";
const MCP_TOKEN = "mcp-secret-token-789";

async function makeTestEnv() {
	const db = createTestD1();
	const coltHash = await sha256Hex(COLT_TOKEN);
	const pendragonHash = await sha256Hex(PENDRAGON_TOKEN);
	const mcpHash = await sha256Hex(MCP_TOKEN);
	const env: Env = {
		DB: db,
		MACHINE_TOKENS_JSON: JSON.stringify({
			"colt-shine": coltHash,
			pendragon: pendragonHash,
		}),
		MCP_TOKEN_HASH: mcpHash,
		DEFAULT_SCAN_INTERVAL_SECS: "1800",
	};
	return { db, env };
}

function makeMachine(id = "colt-shine", display = "Colt-Shine"): MachineInfo {
	return {
		machine_id: id,
		display_name: display,
		os: id === "pendragon" ? "linux" : "windows",
		git_version: "2.56.1",
		app_version: "1.6.0",
	};
}

function makeRepo(overrides: Partial<RepoState> = {}): RepoState {
	return {
		repo_key: "github.com/wellforce-brandon/repotracker",
		name: "RepoTracker",
		path: "C:\\Github\\RepoTracker",
		remote_url: "https://github.com/wellforce-brandon/RepoTracker.git",
		current_branch: "main",
		detached: false,
		default_branch: "main",
		upstream: "origin/main",
		ahead: 0,
		behind: 0,
		default_behind_origin: 0,
		default_ahead_origin: 0,
		last_commit: {
			sha: "abc123",
			committed_at: Math.floor(Date.now() / 1000) - 3600,
			subject: "Initial commit",
		},
		last_fetch_at: Math.floor(Date.now() / 1000) - 1800,
		working_tree: {
			staged: 0,
			unstaged: 0,
			untracked: 0,
			conflicted: 0,
			latest_dirty_mtime: null,
			plan_files: [],
		},
		worktrees: [
			{
				path: "C:\\Github\\RepoTracker",
				branch: "main",
				head: "abc123",
				is_main: true,
				locked: false,
				prunable: false,
				staged: 0,
				unstaged: 0,
				untracked: 0,
				conflicted: 0,
				status_skipped: false,
				last_commit_at: Math.floor(Date.now() / 1000) - 3600,
				merged_into_default: false,
			},
		],
		stashes: [],
		branches: [
			{
				name: "main",
				upstream: "origin/main",
				ahead_upstream: 0,
				behind_upstream: 0,
				upstream_gone: false,
				ahead_default: 0,
				behind_default: 0,
				last_commit_at: Math.floor(Date.now() / 1000) - 3600,
				merged: false,
			},
		],
		error: null,
		...overrides,
	};
}

describe("Worker ingest and read API", () => {
	it("rejects missing auth (401), machine spoofing (403), and invalid bodies (400)", async () => {
		const app = createApp();
		const { env } = await makeTestEnv();

		const noAuth = await app.fetch(
			new Request("https://worker.test/v1/snapshots/snap-12345678/repos", {
				method: "POST",
				body: "{}",
			}),
			env,
		);
		expect(noAuth.status).toBe(401);

		const spoof = await app.fetch(
			new Request("https://worker.test/v1/snapshots/snap-12345678/repos", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${COLT_TOKEN}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					schema_version: 1,
					machine: makeMachine("pendragon", "Pendragon"),
					scanned_at: 1797542400,
					repos: [],
				}),
			}),
			env,
		);
		expect(spoof.status).toBe(403);

		const badBody = await app.fetch(
			new Request("https://worker.test/v1/snapshots/snap-12345678/repos", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${COLT_TOKEN}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ schema_version: 1, machine: makeMachine(), repos: "bad" }),
			}),
			env,
		);
		expect(badBody.status).toBe(400);
	});

	it("handles idempotent batch retries without duplicate repo_snapshots rows", async () => {
		const app = createApp();
		const { db, env } = await makeTestEnv();
		const snapId = "11111111-2222-4333-8444-555555555555";
		const repoA = makeRepo({ repo_key: "github.com/wellforce-brandon/a", name: "a" });
		const repoB = makeRepo({
			repo_key: "github.com/wellforce-brandon/b",
			name: "b",
			ahead: 2,
			working_tree: {
				staged: 1,
				unstaged: 0,
				untracked: 0,
				conflicted: 0,
				latest_dirty_mtime: 1797500000,
				plan_files: ["tasks/plan.md"],
			},
		});

		const batchPayload = {
			schema_version: 1,
			machine: makeMachine(),
			scanned_at: 1797542400,
			repos: [repoA, repoB],
		};

		// First attempt + duplicate retry of same batch
		for (let i = 0; i < 2; i++) {
			const res = await app.fetch(
				new Request(`https://worker.test/v1/snapshots/${snapId}/repos`, {
					method: "POST",
					headers: {
						Authorization: `Bearer ${COLT_TOKEN}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify(batchPayload),
				}),
				env,
			);
			expect(res.status).toBe(200);
		}

		// Duplicate complete call
		const completePayload = {
			schema_version: 1,
			machine: makeMachine(),
			scanned_at: 1797542400,
			duration_ms: 420,
			repo_count: 2,
			error_count: 0,
			repo_keys: [repoA.repo_key, repoB.repo_key],
		};
		for (let i = 0; i < 2; i++) {
			const res = await app.fetch(
				new Request(`https://worker.test/v1/snapshots/${snapId}/complete`, {
					method: "POST",
					headers: {
						Authorization: `Bearer ${COLT_TOKEN}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify(completePayload),
				}),
				env,
			);
			expect(res.status).toBe(200);
		}

		const countRow = db.sqlite
			.prepare("SELECT COUNT(*) AS cnt FROM repo_snapshots WHERE snapshot_id = ?")
			.get(snapId) as { cnt: number };
		expect(countRow.cnt).toBe(2);

		// Read API verifies machines, repos, wildcard repo_key lookup, attention, and history
		const machinesRes = await app.fetch(
			new Request("https://worker.test/v1/machines", {
				headers: { Authorization: `Bearer ${COLT_TOKEN}` },
			}),
			env,
		);
		expect(machinesRes.status).toBe(200);
		const machinesJson = (await machinesRes.json()) as { machines: Array<{ repo_count: number; stale: boolean }> };
		expect(machinesJson.machines).toHaveLength(1);
		expect(machinesJson.machines[0]?.repo_count).toBe(2);
		expect(machinesJson.machines[0]?.stale).toBe(false);

		const repoDetailRes = await app.fetch(
			new Request("https://worker.test/v1/repos/github.com/wellforce-brandon/b", {
				headers: { Authorization: `Bearer ${MCP_TOKEN}` },
			}),
			env,
		);
		expect(repoDetailRes.status).toBe(200);
		const detail = (await repoDetailRes.json()) as { repo_key: string; machines: unknown[] };
		expect(detail.repo_key).toBe("github.com/wellforce-brandon/b");
		expect(detail.machines).toHaveLength(1);

		const attRes = await app.fetch(
			new Request("https://worker.test/v1/attention?machine=colt-shine", {
				headers: { Authorization: `Bearer ${COLT_TOKEN}` },
			}),
			env,
		);
		expect(attRes.status).toBe(200);
		const attJson = (await attRes.json()) as { items: Array<{ kind: string }> };
		expect(attJson.items.some((item) => item.kind === "loose_plan_files")).toBe(true);
	});

	it("validates RepoState matching schema/snapshot.schema.json required fields", () => {
		const sample = makeRepo();
		for (const key of snapshotSchema.definitions.RepoState.required) {
			expect(sample).toHaveProperty(key);
		}
		expect(repoStateSchema.safeParse(sample).success).toBe(true);
	});

	it("never echoes D1 internal error text in HTTP responses", async () => {
		const app = createApp();
		const { db, env } = await makeTestEnv();
		db.sqlite.exec("DROP TABLE snapshots");

		const res = await app.fetch(
			new Request("https://worker.test/v1/snapshots/snap-broken-1234/repos", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${COLT_TOKEN}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					schema_version: 1,
					machine: makeMachine(),
					scanned_at: 1797542400,
					repos: [makeRepo()],
				}),
			}),
			env,
		);
		expect(res.status).toBe(500);
		const body = await res.text();
		expect(body).not.toContain("no such table");
		expect(body).toContain("Internal storage error");
	});

	it("supports 3-step token rotation and cuts off the old token", async () => {
		const app = createApp();
		const { env } = await makeTestEnv();
		const oldHash = await sha256Hex(COLT_TOKEN);
		const nextColtToken = "colt-rotated-token-999";
		const nextHash = await sha256Hex(nextColtToken);
		const pendragonHash = await sha256Hex(PENDRAGON_TOKEN);

		// Phase A: before rotation, old token -> 200, new token -> 401
		const oldBefore = await app.fetch(
			new Request("https://worker.test/v1/machines", {
				headers: { Authorization: `Bearer ${COLT_TOKEN}` },
			}),
			env,
		);
		expect(oldBefore.status).toBe(200);

		const newBefore = await app.fetch(
			new Request("https://worker.test/v1/machines", {
				headers: { Authorization: `Bearer ${nextColtToken}` },
			}),
			env,
		);
		expect(newBefore.status).toBe(401);

		// Phase B: overlap array [old, new] -> both 200
		const overlapEnv: Env = {
			...env,
			MACHINE_TOKENS_JSON: JSON.stringify({
				"colt-shine": [oldHash, nextHash],
				pendragon: pendragonHash,
			}),
		};
		const oldOverlap = await app.fetch(
			new Request("https://worker.test/v1/machines", {
				headers: { Authorization: `Bearer ${COLT_TOKEN}` },
			}),
			overlapEnv,
		);
		expect(oldOverlap.status).toBe(200);

		const newOverlap = await app.fetch(
			new Request("https://worker.test/v1/machines", {
				headers: { Authorization: `Bearer ${nextColtToken}` },
			}),
			overlapEnv,
		);
		expect(newOverlap.status).toBe(200);

		// Phase C: cutover [new] -> old token returns 401, new token returns 200, pendragon unaffected
		const cutoverEnv: Env = {
			...env,
			MACHINE_TOKENS_JSON: JSON.stringify({
				"colt-shine": nextHash,
				pendragon: pendragonHash,
			}),
		};
		const oldAfter = await app.fetch(
			new Request("https://worker.test/v1/machines", {
				headers: { Authorization: `Bearer ${COLT_TOKEN}` },
			}),
			cutoverEnv,
		);
		expect(oldAfter.status).toBe(401);

		const newAfter = await app.fetch(
			new Request("https://worker.test/v1/machines", {
				headers: { Authorization: `Bearer ${nextColtToken}` },
			}),
			cutoverEnv,
		);
		expect(newAfter.status).toBe(200);

		const pendragonAfter = await app.fetch(
			new Request("https://worker.test/v1/machines", {
				headers: { Authorization: `Bearer ${PENDRAGON_TOKEN}` },
			}),
			cutoverEnv,
		);
		expect(pendragonAfter.status).toBe(200);
	});
});
