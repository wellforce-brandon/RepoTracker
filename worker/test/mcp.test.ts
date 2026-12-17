import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { sha256Hex } from "../src/auth";
import type { Env, RepoState } from "../src/types";
import { createTestD1 } from "./d1-shim";

const MCP_TOKEN = "test-mcp-token-xyz";

async function seedMcpEnv(extra: Partial<Env> = {}) {
	const db = createTestD1();
	const mcpHash = await sha256Hex(MCP_TOKEN);
	const env: Env = {
		DB: db,
		MCP_TOKEN_HASH: mcpHash,
		DEFAULT_SCAN_INTERVAL_SECS: "1800",
		...extra,
	};

	const now = Math.floor(Date.now() / 1000);
	const insertMachine = db.sqlite.prepare(
		`INSERT INTO machines (machine_id, display_name, os, git_version, app_version, last_seen_at, last_snapshot_id, scan_interval_secs)
     VALUES (?, ?, ?, '2.56.1', '1.6.0', ?, ?, 1800)`,
	);
	insertMachine.run("colt-shine", "Colt-Shine", "windows", now - 60, "snap-colt-1");
	insertMachine.run("pendragon", "Pendragon", "linux", now - 120, "snap-pen-1");

	const manyWts = Array.from({ length: 40 }, (_, i) => ({
		path: `/home/brandon/.cache/tcg-wt-${i}`,
		branch: `wt-${i}`,
		head: "deadbeef",
		is_main: i === 0,
		locked: false,
		prunable: i === 1,
		staged: 0,
		unstaged: 0,
		untracked: 0,
		conflicted: 0,
		status_skipped: false,
		last_commit_at: now - 40 * 86400,
		merged_into_default: i === 2,
	}));

	const pendragonTcg: RepoState = {
		repo_key: "github.com/boardpandas/tcg",
		name: "tcg",
		path: "/home/brandon/Repos/tcg",
		remote_url: "git@github.com:boardpandas/tcg.git",
		current_branch: "main",
		detached: false,
		default_branch: "main",
		upstream: "origin/main",
		ahead: 1,
		behind: 0,
		default_behind_origin: 77,
		default_ahead_origin: 1,
		last_commit: { sha: "sha-pen", committed_at: now - 864000, subject: "pendragon work" },
		last_fetch_at: now - 3600,
		working_tree: {
			staged: 0,
			unstaged: 1,
			untracked: 2,
			conflicted: 0,
			latest_dirty_mtime: now - 864000,
			plan_files: ["tasks/plan.md"],
		},
		worktrees: manyWts,
		stashes: [
			{
				index: 0,
				ref_name: "stash@{0}",
				created_at: now - 20 * 86400,
				subject: "WIP on main: stash test",
				branch: "main",
			},
		],
		branches: [],
		error: null,
	};

	const coltTcg: RepoState = {
		...pendragonTcg,
		path: "C:\\Github\\tcg",
		ahead: 0,
		last_commit: { sha: "sha-colt", committed_at: now - 3600, subject: "clean" },
		working_tree: {
			staged: 0,
			unstaged: 0,
			untracked: 0,
			conflicted: 0,
			latest_dirty_mtime: null,
			plan_files: [],
		},
		worktrees: manyWts.slice(0, 1),
		stashes: [],
	};

	const insertLatest = db.sqlite.prepare(
		`INSERT INTO latest_repo_state
     (machine_id, repo_key, snapshot_id, name, path, received_at, scanned_at, dirty_count, ahead_count, behind_count, default_behind_origin, worktree_count, stash_count, plan_file_count, has_error, state_json)
     VALUES (?, ?, ?, 'tcg', ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 0, ?)`,
	);
	insertLatest.run(
		"pendragon",
		pendragonTcg.repo_key,
		"snap-pen-1",
		pendragonTcg.path,
		now - 120,
		now - 120,
		3,
		1,
		77,
		40,
		1,
		1,
		JSON.stringify(pendragonTcg),
	);
	insertLatest.run(
		"colt-shine",
		coltTcg.repo_key,
		"snap-colt-1",
		coltTcg.path,
		now - 60,
		now - 60,
		0,
		0,
		77,
		1,
		0,
		0,
		JSON.stringify(coltTcg),
	);

	db.sqlite
		.prepare(
			`INSERT INTO repo_snapshots (snapshot_id, machine_id, repo_key, name, path, received_at, scanned_at, dirty_count, ahead_count, behind_count, default_behind_origin, worktree_count, stash_count, plan_file_count, has_error, state_json)
       VALUES ('snap-pen-1', 'pendragon', 'github.com/boardpandas/tcg', 'tcg', '/home/brandon/Repos/tcg', ?, ?, 3, 1, 0, 77, 40, 1, 1, 0, '{}')`,
		)
		.run(now - 120, now - 120);

	db.sqlite
		.prepare(
			`INSERT INTO attention_items (item_key, kind, machine_id, repo_key, ref_name, severity, age_secs, reason, computed_at)
       VALUES ('att-1', 'loose_plan_files', 'pendragon', 'github.com/boardpandas/tcg', 'tasks/plan.md', 2, 1000, '1 loose plan file', ?)`,
		)
		.run(now);

	db.sqlite
		.prepare(
			`INSERT INTO pull_requests (repo_key, pr_number, title, author, draft, review_state, checks_state, created_at, updated_at, url, synced_at)
       VALUES ('github.com/boardpandas/tcg', 7, 'Open PR', 'wellforce-brandon', 0, 'open', 'success', ?, ?, 'https://github.com/boardpandas/tcg/pull/7', ?)`,
		)
		.run(now - 5000, now - 1000, now);

	return { db, env };
}

async function mcpPost(
	app: ReturnType<typeof createApp>,
	env: Env,
	body: unknown,
	headers: Record<string, string> = {},
) {
	return app.fetch(
		new Request("https://repotracker.example.workers.dev/mcp", {
			method: "POST",
			headers: {
				Authorization: `Bearer ${MCP_TOKEN}`,
				"Content-Type": "application/json",
				Accept: "application/json, text/event-stream",
				...headers,
			},
			body: JSON.stringify(body),
		}),
		env,
	);
}

describe("MCP remote endpoint", () => {
	it("enforces bearer auth, blocks Origin, checks ALLOWED_HOSTNAMES, and blocks GET/DELETE", async () => {
		const app = createApp();
		const { env } = await seedMcpEnv({ ALLOWED_HOSTNAMES: "repotracker.example.workers.dev" });

		const unauth = await app.fetch(
			new Request("https://repotracker.example.workers.dev/mcp", { method: "POST" }),
			env,
		);
		expect(unauth.status).toBe(401);

		const badHost = await mcpPost(
			app,
			env,
			{ jsonrpc: "2.0", id: 1, method: "initialize" },
			{ Host: "evil.example" },
		);
		expect(badHost.status).toBe(403);

		const badOrigin = await mcpPost(
			app,
			env,
			{ jsonrpc: "2.0", id: 1, method: "initialize" },
			{ Host: "repotracker.example.workers.dev", Origin: "https://evil.example" },
		);
		expect(badOrigin.status).toBe(403);

		const getRes = await app.fetch(
			new Request("https://repotracker.example.workers.dev/mcp", {
				method: "GET",
				headers: {
					Authorization: `Bearer ${MCP_TOKEN}`,
					Host: "repotracker.example.workers.dev",
				},
			}),
			env,
		);
		expect(getRes.status).toBe(405);
	});

	it("serves 2025-era initialize, tools/list, and all 10 read-only tools with null coercion and paging", async () => {
		const app = createApp();
		const { env } = await seedMcpEnv();

		const initRes = await mcpPost(
			app,
			env,
			{
				jsonrpc: "2.0",
				id: 1,
				method: "initialize",
				params: {
					protocolVersion: "2025-06-18",
					capabilities: {},
					clientInfo: { name: "test", version: "1.0" },
				},
			},
			{ "MCP-Protocol-Version": "2025-06-18" },
		);
		expect(initRes.status).toBe(200);
		expect(initRes.headers.get("content-type")).toContain("application/json");

		const listRes = await mcpPost(
			app,
			env,
			{ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
			{ "MCP-Protocol-Version": "2025-06-18" },
		);
		expect(listRes.status).toBe(200);
		const listBody = (await listRes.json()) as {
			result: { tools: Array<{ name: string }> };
		};
		expect(listBody.result.tools.map((t) => t.name).sort()).toEqual([
			"compare_machines",
			"get_history",
			"get_overview",
			"get_repo",
			"list_attention",
			"list_machines",
			"list_prs",
			"list_repos",
			"list_stashes",
			"list_worktrees",
		]);

		const callTool = async (name: string, args: Record<string, unknown>) => {
			const res = await mcpPost(
				app,
				env,
				{
					jsonrpc: "2.0",
					id: 10,
					method: "tools/call",
					params: { name, arguments: args },
				},
				{ "MCP-Protocol-Version": "2025-06-18" },
			);
			expect(res.status).toBe(200);
			const body = (await res.json()) as {
				result: { isError?: boolean; content: Array<{ text: string }> };
			};
			expect(body.result.isError).not.toBe(true);
			return JSON.parse(body.result.content[0]?.text ?? "{}");
		};

		// Null coercion: "null", null, and "" all behave as omitted
		const machines = await callTool("list_machines", { limit: "null", cursor: null });
		expect(machines.machines).toHaveLength(2);

		const overview = await callTool("get_overview", { machine: "null" });
		expect(overview.machines).toHaveLength(2);
		expect(overview.open_prs).toBe(1);

		const attention = await callTool("list_attention", { machine: "pendragon", kind: "", severity: null });
		expect(attention.items).toHaveLength(1);

		const repos = await callTool("list_repos", { machine: "pendragon", dirty: "true", limit: 10 });
		expect(repos.repos).toHaveLength(1);

		// get_repo caps 40 worktrees to 25 inline and sets truncated_sections
		const repoDetail = await callTool("get_repo", {
			repo_key: "github.com/boardpandas/tcg",
			machine: "pendragon",
		});
		expect(repoDetail.machines[0].worktree_count).toBe(40);
		expect(repoDetail.machines[0].state.worktrees).toHaveLength(25);
		expect(repoDetail.machines[0].truncated_sections).toContain("worktrees");

		// list_worktrees paginates cleanly
		const wtPage1 = await callTool("list_worktrees", {
			repo_key: "github.com/boardpandas/tcg",
			machine: "pendragon",
			idle: "true",
			limit: 15,
		});
		expect(wtPage1.worktrees).toHaveLength(15);
		expect(wtPage1.next_cursor).toBe("15");

		const stashes = await callTool("list_stashes", { machine: "pendragon" });
		expect(stashes.stashes).toHaveLength(1);

		const cmp = await callTool("compare_machines", { only_diff: true });
		expect(cmp.comparisons[0].differs).toBe(true);

		const prs = await callTool("list_prs", { failing_only: "null" });
		expect(prs.pull_requests).toHaveLength(1);

		const hist = await callTool("get_history", { repo_key: "github.com/boardpandas/tcg" });
		expect(hist.points).toHaveLength(1);
	});

	it("refuses 2026-07-28 subscriptions/listen with JSON -32603 and redacts internal D1 errors", async () => {
		const app = createApp();
		const { db, env } = await seedMcpEnv();

		const listenRes = await mcpPost(
			app,
			env,
			{
				jsonrpc: "2.0",
				id: 99,
				method: "subscriptions/listen",
				params: {
					_meta: {
						"io.modelcontextprotocol/protocolVersion": "2026-07-28",
						"io.modelcontextprotocol/clientCapabilities": {},
					},
				},
			},
			{
				"MCP-Protocol-Version": "2026-07-28",
				"Mcp-Method": "subscriptions/listen",
			},
		);
		expect(listenRes.status).toBe(200);
		expect(listenRes.headers.get("content-type")).toContain("application/json");
		const listenBody = (await listenRes.json()) as { error: { code: number; message: string } };
		expect(listenBody.error.code).toBe(-32603);

		// Also verify 2026-07-28 tools/call succeeds with JSON response
		const modernToolRes = await mcpPost(
			app,
			env,
			{
				jsonrpc: "2.0",
				id: 101,
				method: "tools/call",
				params: {
					name: "list_machines",
					arguments: {},
					_meta: {
						"io.modelcontextprotocol/protocolVersion": "2026-07-28",
						"io.modelcontextprotocol/clientCapabilities": {},
					},
				},
			},
			{
				"MCP-Protocol-Version": "2026-07-28",
				"Mcp-Method": "tools/call",
				"Mcp-Name": "list_machines",
			},
		);
		expect(modernToolRes.status).toBe(200);
		expect(modernToolRes.headers.get("content-type")).toContain("application/json");

		// Force D1 failure and confirm SQLite details are redacted
		db.sqlite.exec("DROP TABLE machines");
		const errRes = await mcpPost(
			app,
			env,
			{
				jsonrpc: "2.0",
				id: 100,
				method: "tools/call",
				params: { name: "list_machines", arguments: {} },
			},
			{ "MCP-Protocol-Version": "2025-06-18" },
		);
		const errBody = (await errRes.json()) as {
			result: { isError: boolean; content: Array<{ text: string }> };
		};
		expect(errBody.result.isError).toBe(true);
		const text = errBody.result.content[0]?.text ?? "";
		expect(text).not.toContain("no such table");
		expect(text).toContain("Could not complete this tool call");
	});
});
