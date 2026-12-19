import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { sha256Hex } from "../src/auth";
import type { Env } from "../src/types";
import { createTestD1 } from "./d1-shim";

const COLT_TOKEN = "colt-secret-token-123";
const MCP_TOKEN = "mcp-secret-token-789";

async function makeEnrollmentEnv() {
	const db = createTestD1();
	const coltHash = await sha256Hex(COLT_TOKEN);
	const mcpHash = await sha256Hex(MCP_TOKEN);
	const env: Env = {
		DB: db,
		MACHINE_TOKENS_JSON: JSON.stringify({ "colt-shine": coltHash }),
		ADMIN_MACHINE_IDS: "colt-shine",
		MCP_TOKEN_HASH: mcpHash,
		DEFAULT_SCAN_INTERVAL_SECS: "1800",
	};
	return { db, env };
}

describe("Machine enrollment, D1 tokens, and admin APIs", () => {
	it("creates pairing code, lists masked hints, redeems atomically once, and authenticates D1 token", async () => {
		const app = createApp();
		const { env } = await makeEnrollmentEnv();

		const createRes = await app.fetch(
			new Request("https://worker.test/v1/pairing-codes", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${COLT_TOKEN}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					suggested_machine_id: "home-laptop",
					suggested_display_name: "Home Laptop",
					expires_minutes: 30,
				}),
			}),
			env,
		);
		expect(createRes.status).toBe(201);
		const created = (await createRes.json()) as {
			code_id: string;
			code: string;
			code_hint: string;
			suggested_machine_id: string;
		};
		expect(created.code).toMatch(/^RT-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
		expect(created.code_id).toMatch(/^pair_[0-9a-f]{8}$/);
		expect(created.code_hint.endsWith("**")).toBe(true);

		// List pairing codes never exposes raw secret code
		const listRes = await app.fetch(
			new Request("https://worker.test/v1/pairing-codes", {
				headers: { Authorization: `Bearer ${MCP_TOKEN}` },
			}),
			env,
		);
		expect(listRes.status).toBe(200);
		const listText = await listRes.text();
		expect(listText).not.toContain(created.code);
		const listJson = JSON.parse(listText) as {
			pairing_codes: Array<{ code_id: string; status: string }>;
		};
		expect(
			listJson.pairing_codes.some((c) => c.code_id === created.code_id && c.status === "active"),
		).toBe(true);

		// Redeem with lowercased spaces/hyphens stripped -> succeeds once
		const redeemRes = await app.fetch(
			new Request("https://worker.test/v1/pairing-codes/redeem", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					code: created.code.toLowerCase().replace(/-/g, " "),
					machine_id: "home-laptop",
					display_name: "Home Laptop",
					os: "linux",
					git_version: "2.56.1",
					app_version: "1.9.0",
				}),
			}),
			env,
		);
		expect(redeemRes.status).toBe(200);
		const redeemed = (await redeemRes.json()) as { machine_id: string; token: string };
		expect(redeemed.machine_id).toBe("home-laptop");
		expect(redeemed.token).toMatch(/^rtk_[0-9a-f]{64}$/);

		// Replay of same pairing code must fail with 401
		const replayRes = await app.fetch(
			new Request("https://worker.test/v1/pairing-codes/redeem", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					code: created.code,
					machine_id: "attacker-box",
					display_name: "Attacker",
					os: "linux",
				}),
			}),
			env,
		);
		expect(replayRes.status).toBe(401);

		// Newly paired D1 token can read /v1/machines and see auth_source="d1"
		const machinesRes = await app.fetch(
			new Request("https://worker.test/v1/machines", {
				headers: { Authorization: `Bearer ${redeemed.token}` },
			}),
			env,
		);
		expect(machinesRes.status).toBe(200);
		const machinesJson = (await machinesRes.json()) as {
			machines: Array<{ machine_id: string; auth_source: string; active_token_count: number }>;
		};
		const laptop = machinesJson.machines.find((m) => m.machine_id === "home-laptop");
		expect(laptop?.auth_source).toBe("d1");
		expect(laptop?.active_token_count).toBe(1);

		// Newly paired D1 token can ingest snapshots
		const ingestRes = await app.fetch(
			new Request("https://worker.test/v1/snapshots/snap-pair-001/repos", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${redeemed.token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					schema_version: 1,
					machine: {
						machine_id: "home-laptop",
						display_name: "Home Laptop",
						os: "linux",
						git_version: "2.56.1",
						app_version: "1.9.0",
					},
					scanned_at: Math.floor(Date.now() / 1000),
					repos: [],
				}),
			}),
			env,
		);
		expect(ingestRes.status).toBe(200);

		// Revoking D1 tokens immediately rejects future requests with 401
		const revokeRes = await app.fetch(
			new Request("https://worker.test/v1/machines/home-laptop/revoke", {
				method: "POST",
				headers: { Authorization: `Bearer ${COLT_TOKEN}` },
			}),
			env,
		);
		expect(revokeRes.status).toBe(200);
		const revokeJson = (await revokeRes.json()) as {
			revoked_count: number;
			has_static_env_token: boolean;
		};
		expect(revokeJson.revoked_count).toBe(1);
		expect(revokeJson.has_static_env_token).toBe(false);

		const afterRevokeRes = await app.fetch(
			new Request("https://worker.test/v1/machines", {
				headers: { Authorization: `Bearer ${redeemed.token}` },
			}),
			env,
		);
		expect(afterRevokeRes.status).toBe(401);
	});

	it("rejects expired and cancelled pairing codes, supports rename/remove, and updates attention config", async () => {
		const app = createApp();
		const { db, env } = await makeEnrollmentEnv();

		// Create and cancel a pairing code
		const c1 = (await (
			await app.fetch(
				new Request("https://worker.test/v1/pairing-codes", {
					method: "POST",
					headers: { Authorization: `Bearer ${MCP_TOKEN}`, "Content-Type": "application/json" },
					body: JSON.stringify({ suggested_machine_id: "temp-box" }),
				}),
				env,
			)
		).json()) as { code_id: string; code: string };

		const delCodeRes = await app.fetch(
			new Request(`https://worker.test/v1/pairing-codes/${c1.code_id}`, {
				method: "DELETE",
				headers: { Authorization: `Bearer ${MCP_TOKEN}` },
			}),
			env,
		);
		expect(delCodeRes.status).toBe(200);
		expect(((await delCodeRes.json()) as { revoked: boolean }).revoked).toBe(true);

		const redeemCancelled = await app.fetch(
			new Request("https://worker.test/v1/pairing-codes/redeem", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ code: c1.code, machine_id: "temp-box", os: "linux" }),
			}),
			env,
		);
		expect(redeemCancelled.status).toBe(401);

		// Create and force-expire another code
		const c2 = (await (
			await app.fetch(
				new Request("https://worker.test/v1/pairing-codes", {
					method: "POST",
					headers: { Authorization: `Bearer ${MCP_TOKEN}`, "Content-Type": "application/json" },
					body: JSON.stringify({}),
				}),
				env,
			)
		).json()) as { code_id: string; code: string };
		db.sqlite.prepare("UPDATE pairing_codes SET expires_at = 1 WHERE code_id = ?").run(c2.code_id);

		const redeemExpired = await app.fetch(
			new Request("https://worker.test/v1/pairing-codes/redeem", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ code: c2.code, machine_id: "expired-box", os: "linux" }),
			}),
			env,
		);
		expect(redeemExpired.status).toBe(401);

		// Create & redeem c3, rename, then remove
		const c3 = (await (
			await app.fetch(
				new Request("https://worker.test/v1/pairing-codes", {
					method: "POST",
					headers: { Authorization: `Bearer ${MCP_TOKEN}`, "Content-Type": "application/json" },
					body: JSON.stringify({}),
				}),
				env,
			)
		).json()) as { code: string };
		await app.fetch(
			new Request("https://worker.test/v1/pairing-codes/redeem", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					code: c3.code,
					machine_id: "rename-box",
					display_name: "Before",
					os: "windows",
				}),
			}),
			env,
		);

		const patchRes = await app.fetch(
			new Request("https://worker.test/v1/machines/rename-box", {
				method: "PATCH",
				headers: { Authorization: `Bearer ${MCP_TOKEN}`, "Content-Type": "application/json" },
				body: JSON.stringify({ display_name: "After Rename", scan_interval_secs: 900 }),
			}),
			env,
		);
		expect(patchRes.status).toBe(200);
		const patched = (await patchRes.json()) as { display_name: string; scan_interval_secs: number };
		expect(patched.display_name).toBe("After Rename");
		expect(patched.scan_interval_secs).toBe(900);

		const removeRes = await app.fetch(
			new Request("https://worker.test/v1/machines/rename-box", {
				method: "DELETE",
				headers: { Authorization: `Bearer ${MCP_TOKEN}` },
			}),
			env,
		);
		expect(removeRes.status).toBe(200);
		expect(((await removeRes.json()) as { removed: boolean }).removed).toBe(true);

		// Attention config read and update
		const attPatch = await app.fetch(
			new Request("https://worker.test/v1/attention/config", {
				method: "PATCH",
				headers: { Authorization: `Bearer ${MCP_TOKEN}`, "Content-Type": "application/json" },
				body: JSON.stringify({ unpushed_days: 5, stale_machine_intervals: 3 }),
			}),
			env,
		);
		expect(attPatch.status).toBe(200);
		const attUpdated = (await attPatch.json()) as {
			thresholds: { unpushed_days: number; stale_machine_intervals: number };
		};
		expect(attUpdated.thresholds.unpushed_days).toBe(5);
		expect(attUpdated.thresholds.stale_machine_intervals).toBe(3);

		const attGet = await app.fetch(
			new Request("https://worker.test/v1/attention/config", {
				headers: { Authorization: `Bearer ${COLT_TOKEN}` },
			}),
			env,
		);
		expect(attGet.status).toBe(200);
		expect(
			((await attGet.json()) as { thresholds: { unpushed_days: number } }).thresholds.unpushed_days,
		).toBe(5);
	});

	it("authenticates D1 tokens when MACHINE_TOKENS_JSON is empty, enforces member vs admin, exchanges static tokens, and manages scoped MCP tokens", async () => {
		const app = createApp();
		const { env } = await makeEnrollmentEnv();

		// Create & redeem member machine 'member-box'
		const pc = (await (
			await app.fetch(
				new Request("https://worker.test/v1/pairing-codes", {
					method: "POST",
					headers: { Authorization: `Bearer ${COLT_TOKEN}`, "Content-Type": "application/json" },
					body: JSON.stringify({ suggested_machine_id: "member-box" }),
				}),
				env,
			)
		).json()) as { code: string };
		const memberToken = (
			(await (
				await app.fetch(
					new Request("https://worker.test/v1/pairing-codes/redeem", {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ code: pc.code, machine_id: "member-box", os: "linux" }),
					}),
					env,
				)
			).json()) as { token: string }
		).token;

		// Member machine cannot call admin routes or edit another machine
		const denyPair = await app.fetch(
			new Request("https://worker.test/v1/pairing-codes", {
				method: "POST",
				headers: { Authorization: `Bearer ${memberToken}`, "Content-Type": "application/json" },
				body: JSON.stringify({}),
			}),
			env,
		);
		expect(denyPair.status).toBe(403);

		const denyOtherPatch = await app.fetch(
			new Request("https://worker.test/v1/machines/colt-shine", {
				method: "PATCH",
				headers: { Authorization: `Bearer ${memberToken}`, "Content-Type": "application/json" },
				body: JSON.stringify({ accept_jobs_from: "any" }),
			}),
			env,
		);
		expect(denyOtherPatch.status).toBe(403);

		// Member machine CAN update its own accept_jobs_from
		const selfPatch = await app.fetch(
			new Request("https://worker.test/v1/machines/member-box", {
				method: "PATCH",
				headers: { Authorization: `Bearer ${memberToken}`, "Content-Type": "application/json" },
				body: JSON.stringify({ accept_jobs_from: "mcp_only" }),
			}),
			env,
		);
		expect(selfPatch.status).toBe(200);
		expect(((await selfPatch.json()) as { accept_jobs_from: string }).accept_jobs_from).toBe(
			"mcp_only",
		);

		// Regression test: D1 token still authenticates when MACHINE_TOKENS_JSON is completely empty
		const noStaticEnv: Env = { ...env, MACHINE_TOKENS_JSON: "" };
		const d1ReadRes = await app.fetch(
			new Request("https://worker.test/v1/machines", {
				headers: { Authorization: `Bearer ${memberToken}` },
			}),
			noStaticEnv,
		);
		expect(d1ReadRes.status).toBe(200);

		// One-time exchange swaps static token for D1 token
		const exRes = await app.fetch(
			new Request("https://worker.test/v1/auth/exchange", {
				method: "POST",
				headers: { Authorization: `Bearer ${COLT_TOKEN}` },
			}),
			env,
		);
		expect(exRes.status).toBe(200);
		const exBody = (await exRes.json()) as {
			machine_id: string;
			token: string;
			exchanged: boolean;
		};
		expect(exBody.machine_id).toBe("colt-shine");
		expect(exBody.exchanged).toBe(true);
		expect(exBody.token).toMatch(/^rtk_[0-9a-f]{64}$/);

		// Exchange fails when ALLOW_STATIC_TOKENS="false"
		const exDisabled = await app.fetch(
			new Request("https://worker.test/v1/auth/exchange", {
				method: "POST",
				headers: { Authorization: `Bearer ${COLT_TOKEN}` },
			}),
			{ ...env, ALLOW_STATIC_TOKENS: "false" },
		);
		expect(exDisabled.status).toBe(401);

		// Scoped MCP token CRUD + revocation
		const createReadMcp = await app.fetch(
			new Request("https://worker.test/v1/mcp-tokens", {
				method: "POST",
				headers: { Authorization: `Bearer ${COLT_TOKEN}`, "Content-Type": "application/json" },
				body: JSON.stringify({ label: "Hub Read", scope: "read" }),
			}),
			env,
		);
		expect(createReadMcp.status).toBe(201);
		const mcpCreated = (await createReadMcp.json()) as {
			token_id: string;
			token: string;
			scope: string;
		};
		expect(mcpCreated.scope).toBe("read");
		expect(mcpCreated.token).toMatch(/^rtm_[0-9a-f]{64}$/);

		const listMcp = await app.fetch(
			new Request("https://worker.test/v1/mcp-tokens", {
				headers: { Authorization: `Bearer ${COLT_TOKEN}` },
			}),
			env,
		);
		expect(listMcp.status).toBe(200);
		const listMcpText = await listMcp.text();
		expect(listMcpText).not.toContain(mcpCreated.token);

		// Read-scoped MCP token cannot create pairing codes (403)
		const readMcpAdminDeny = await app.fetch(
			new Request("https://worker.test/v1/pairing-codes", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${mcpCreated.token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({}),
			}),
			env,
		);
		expect(readMcpAdminDeny.status).toBe(403);

		// Revoke MCP token -> immediate 401
		const revMcp = await app.fetch(
			new Request(`https://worker.test/v1/mcp-tokens/${mcpCreated.token_id}`, {
				method: "DELETE",
				headers: { Authorization: `Bearer ${COLT_TOKEN}` },
			}),
			env,
		);
		expect(revMcp.status).toBe(200);
		expect(((await revMcp.json()) as { revoked: boolean }).revoked).toBe(true);

		const afterMcpRevoke = await app.fetch(
			new Request("https://worker.test/v1/machines", {
				headers: { Authorization: `Bearer ${mcpCreated.token}` },
			}),
			env,
		);
		expect(afterMcpRevoke.status).toBe(401);
	});

	it("does not grant implicit admin without ADMIN_MACHINE_IDS and auto-promotes first paired machine on fresh DB", async () => {
		const app = createApp();
		const db = createTestD1();
		const coltHash = await sha256Hex(COLT_TOKEN);
		const freshEnv: Env = {
			DB: db,
			MACHINE_TOKENS_JSON: JSON.stringify({ "colt-shine": coltHash }),
			DEFAULT_SCAN_INTERVAL_SECS: "1800",
		};

		// Without ADMIN_MACHINE_IDS or a D1 admin row, colt-shine is NOT implicitly admin
		const deniedCreate = await app.fetch(
			new Request("https://worker.test/v1/pairing-codes", {
				method: "POST",
				headers: { Authorization: `Bearer ${COLT_TOKEN}`, "Content-Type": "application/json" },
				body: JSON.stringify({}),
			}),
			freshEnv,
		);
		expect(deniedCreate.status).toBe(403);

		// Simulate bootstrap script inserting a one-time pairing code directly into D1
		const bootstrapCode = "RT-BOOT-2345-6789";
		const bootstrapHash = await sha256Hex("RTBOOT23456789");
		const nowSecs = Math.floor(Date.now() / 1000);
		await db
			.prepare(
				`INSERT INTO pairing_codes (code_id, code_hash, code_hint, created_by, created_at, expires_at)
         VALUES (?1, ?2, ?3, 'bootstrap', ?4, ?5)`,
			)
			.bind("pair_boot0001", bootstrapHash, "RT-BO**", nowSecs, nowSecs + 3600)
			.run();

		// First machine paired on fresh DB automatically becomes admin
		const firstRedeem = await app.fetch(
			new Request("https://worker.test/v1/pairing-codes/redeem", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					code: bootstrapCode,
					machine_id: "alice-desktop",
					display_name: "Alice Desktop",
					os: "windows",
				}),
			}),
			freshEnv,
		);
		expect(firstRedeem.status).toBe(200);
		const first = (await firstRedeem.json()) as { machine_id: string; token: string };

		// First machine can immediately create a pairing code for a second machine
		const secondCodeRes = await app.fetch(
			new Request("https://worker.test/v1/pairing-codes", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${first.token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ suggested_machine_id: "alice-linux" }),
			}),
			freshEnv,
		);
		expect(secondCodeRes.status).toBe(201);
		const secondCode = (await secondCodeRes.json()) as { code: string };

		// Second machine paired receives member role (cannot create pairing codes)
		const secondRedeem = await app.fetch(
			new Request("https://worker.test/v1/pairing-codes/redeem", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					code: secondCode.code,
					machine_id: "alice-linux",
					display_name: "Alice Linux",
					os: "linux",
				}),
			}),
			freshEnv,
		);
		expect(secondRedeem.status).toBe(200);
		const second = (await secondRedeem.json()) as { token: string };

		const secondDenied = await app.fetch(
			new Request("https://worker.test/v1/pairing-codes", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${second.token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({}),
			}),
			freshEnv,
		);
		expect(secondDenied.status).toBe(403);
	});
});
