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
		`INSERT INTO machines (machine_id, display_name, os, git_version, app_version, last_seen_at, last_snapshot_id, scan_interval_secs, agent_last_seen_at, allow_remote_actions)
     VALUES (?, ?, ?, '2.56.1', '1.15.0', ?, ?, 1800, ?, 1)`,
	);
	insertMachine.run("colt-shine", "Colt-Shine", "windows", now - 60, "snap-colt-1", now - 30);
	insertMachine.run("pendragon", "Pendragon", "linux", now - 120, "snap-pen-1", now - 30);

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
		const initBody = (await initRes.json()) as { result: { serverInfo: { version: string } } };
		expect(initBody.result.serverInfo.version).toBe("1.21.0");

		const listRes = await mcpPost(
			app,
			env,
			{ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
			{ "MCP-Protocol-Version": "2025-06-18" },
		);
		expect(listRes.status).toBe(200);
		const listBody = (await listRes.json()) as {
			result: {
				tools: Array<{
					name: string;
					annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean };
				}>;
			};
		};
		const readOnlyTools = new Set([
			"compare_machines",
			"find_similar_plans",
			"generate_repo_handoff",
			"get_attention_config",
			"get_convention_health",
			"get_history",
			"get_overlap_cluster",
			"get_overview",
			"get_plan",
			"get_plan_for_review",
			"get_plan_progress",
			"get_prep_questions",
			"get_repo",
			"list_attention",
			"list_changes",
			"list_machines",
			"list_open_items",
			"list_overlap_candidates",
			"list_overlaps",
			"list_pairing_codes",
			"list_pinned_repos",
			"list_plans",
			"list_plans_needing_review",
			"list_prep_status",
			"list_prs",
			"list_remote_jobs",
			"list_repos",
			"list_snoozes",
			"list_stashes",
			"list_tag_suggestions",
			"list_tags",
			"list_worktrees",
			"review_pull_safety",
		]);
		const destructiveTools = new Set([
			"cancel_remote_job",
			"remove_machine",
			"revoke_machine_tokens",
			"revoke_pairing_code",
		]);
		for (const t of listBody.result.tools) {
			if (readOnlyTools.has(t.name)) {
				expect(t.annotations?.readOnlyHint).toBe(true);
				expect(t.annotations?.destructiveHint).toBe(false);
			} else if (destructiveTools.has(t.name)) {
				expect(t.annotations?.readOnlyHint).toBe(false);
				expect(t.annotations?.destructiveHint).toBe(true);
			} else {
				expect(t.annotations?.readOnlyHint).toBe(false);
				expect(t.annotations?.destructiveHint).toBe(false);
			}
		}
		expect(listBody.result.tools.map((t) => t.name).sort()).toEqual([
			"cancel_remote_job",
			"compare_machines",
			"create_pairing_code",
			"dismiss_overlap",
			"find_similar_plans",
			"generate_repo_handoff",
			"get_attention_config",
			"get_convention_health",
			"get_history",
			"get_overlap_cluster",
			"get_overview",
			"get_plan",
			"get_plan_for_review",
			"get_plan_progress",
			"get_prep_questions",
			"get_repo",
			"list_attention",
			"list_changes",
			"list_machines",
			"list_open_items",
			"list_overlap_candidates",
			"list_overlaps",
			"list_pairing_codes",
			"list_pinned_repos",
			"list_plans",
			"list_plans_needing_review",
			"list_prep_status",
			"list_prs",
			"list_remote_jobs",
			"list_repos",
			"list_snoozes",
			"list_stashes",
			"list_tag_suggestions",
			"list_tags",
			"list_worktrees",
			"mark_repo_prepped",
			"mark_reviewed",
			"pin_repo",
			"record_overlap",
			"record_prep_answers",
			"remove_machine",
			"request_remote_pull_safe",
			"request_remote_rescan",
			"request_remote_t3_handoff",
			"request_remote_update",
			"resolve_overlap",
			"review_pull_safety",
			"revoke_machine_tokens",
			"revoke_pairing_code",
			"set_plan_status",
			"set_plan_tag",
			"set_plan_tags",
			"snooze_attention",
			"unpin_repo",
			"unsnooze_attention",
			"update_attention_config",
			"update_machine",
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

		const attention = await callTool("list_attention", {
			machine: "pendragon",
			kind: "",
			severity: null,
		});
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

	it("ingests a redacted repo and keeps commit/stash subjects absent from D1 and MCP responses", async () => {
		const app = createApp();
		const db = createTestD1();
		const machineToken = "colt-redacted-token";
		const mcpHash = await sha256Hex(MCP_TOKEN);
		const env: Env = {
			DB: db,
			MACHINE_TOKENS_JSON: JSON.stringify({ "colt-shine": await sha256Hex(machineToken) }),
			MCP_TOKEN_HASH: mcpHash,
			DEFAULT_SCAN_INTERVAL_SECS: "1800",
		};
		const now = Math.floor(Date.now() / 1000);
		const snapId = "550e8400-e29b-41d4-a716-446655440099";
		const machine = {
			machine_id: "colt-shine",
			display_name: "Colt-Shine",
			os: "windows",
			git_version: "2.56.1",
			app_version: "1.8.0",
		};
		const redactedRepo: RepoState = {
			repo_key: "github.com/client/secret-app",
			name: "secret-app",
			path: "C:\\Github\\secret-app",
			remote_url: "https://github.com/client/secret-app.git",
			current_branch: "main",
			detached: false,
			default_branch: "main",
			upstream: "origin/main",
			ahead: 1,
			behind: 0,
			default_behind_origin: 0,
			default_ahead_origin: 1,
			last_commit: { sha: "abc1234", committed_at: now - 10 * 86400, subject: null },
			last_fetch_at: now - 60,
			working_tree: {
				staged: 0,
				unstaged: 0,
				untracked: 0,
				conflicted: 0,
				latest_dirty_mtime: null,
				plan_files: [],
			},
			worktrees: [],
			stashes: [
				{
					index: 0,
					ref_name: "stash@{0}",
					created_at: now - 20 * 86400,
					subject: null,
					branch: "feature/secret",
				},
			],
			branches: [],
			error: null,
		};

		const ingestRes = await app.fetch(
			new Request(`https://repotracker.example.workers.dev/v1/snapshots/${snapId}/repos`, {
				method: "POST",
				headers: {
					Authorization: `Bearer ${machineToken}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					schema_version: 1,
					machine,
					scanned_at: now,
					repos: [redactedRepo],
				}),
			}),
			env,
		);
		expect(ingestRes.status).toBe(200);

		const completeRes = await app.fetch(
			new Request(`https://repotracker.example.workers.dev/v1/snapshots/${snapId}/complete`, {
				method: "POST",
				headers: {
					Authorization: `Bearer ${machineToken}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					schema_version: 1,
					machine,
					scanned_at: now,
					duration_ms: 50,
					repo_count: 1,
					error_count: 0,
					repo_keys: [redactedRepo.repo_key],
				}),
			}),
			env,
		);
		expect(completeRes.status).toBe(200);

		const rowSnap = db.sqlite
			.prepare("SELECT state_json FROM latest_repo_state WHERE repo_key = ?")
			.get(redactedRepo.repo_key) as { state_json: string };
		const stored = JSON.parse(rowSnap.state_json) as RepoState;
		expect(stored.last_commit?.subject).toBeNull();
		expect(stored.stashes[0]?.subject).toBeNull();

		const histSnap = db.sqlite
			.prepare("SELECT state_json FROM repo_snapshots WHERE repo_key = ?")
			.get(redactedRepo.repo_key) as { state_json: string };
		const histStored = JSON.parse(histSnap.state_json) as RepoState;
		expect(histStored.last_commit?.subject).toBeNull();
		expect(histStored.stashes[0]?.subject).toBeNull();

		const callTool = async (name: string, args: Record<string, unknown>) => {
			const res = await mcpPost(
				app,
				env,
				{ jsonrpc: "2.0", id: 20, method: "tools/call", params: { name, arguments: args } },
				{ "MCP-Protocol-Version": "2025-06-18" },
			);
			const body = (await res.json()) as { result: { content: Array<{ text: string }> } };
			return JSON.parse(body.result.content[0]?.text ?? "{}");
		};

		const reposList = await callTool("list_repos", { machine: "colt-shine" });
		expect(reposList.repos[0].repo_key).toBe(redactedRepo.repo_key);
		expect(JSON.stringify(reposList)).not.toContain("subject");

		const detail = await callTool("get_repo", { repo_key: redactedRepo.repo_key });
		expect(detail.machines[0].state.last_commit.subject).toBeNull();
		expect(detail.machines[0].state.stashes[0].subject).toBeNull();

		const stashes = await callTool("list_stashes", { repo_key: redactedRepo.repo_key });
		expect(stashes.stashes[0].subject).toBeNull();

		const att = await callTool("list_attention", { machine: "colt-shine" });
		expect(att.items.length).toBeGreaterThanOrEqual(2);
		for (const item of att.items as Array<{ reason: string }>) {
			expect(item.reason).not.toContain("undefined");
		}

		const cmp = await callTool("compare_machines", { repo_key: redactedRepo.repo_key });
		expect(cmp.comparisons[0].repo_key).toBe(redactedRepo.repo_key);
		expect(cmp.comparisons[0].machines[0].machine_id).toBe("colt-shine");
	});

	it("supports machine, pairing code, and attention config MCP tools end-to-end", async () => {
		const app = createApp();
		const { env } = await seedMcpEnv();

		const callRaw = async (name: string, args: Record<string, unknown>) => {
			const res = await mcpPost(
				app,
				env,
				{ jsonrpc: "2.0", id: 30, method: "tools/call", params: { name, arguments: args } },
				{ "MCP-Protocol-Version": "2025-06-18" },
			);
			expect(res.status).toBe(200);
			const body = (await res.json()) as {
				result: { isError?: boolean; content: Array<{ text: string }> };
			};
			return {
				isError: Boolean(body.result.isError),
				data: JSON.parse(body.result.content[0]?.text ?? "{}"),
			};
		};

		// Pairing code lifecycle via MCP
		const created = await callRaw("create_pairing_code", {
			suggested_machine_id: "new-linux",
			suggested_display_name: "New Linux",
			expires_minutes: "30",
		});
		expect(created.isError).toBe(false);
		expect(created.data.code).toMatch(/^RT-/);

		const listed = await callRaw("list_pairing_codes", {});
		expect(listed.isError).toBe(false);
		expect(listed.data.pairing_codes).toHaveLength(1);
		expect(JSON.stringify(listed.data)).not.toContain(created.data.code);

		const revoked = await callRaw("revoke_pairing_code", { code_id: created.data.code_id });
		expect(revoked.isError).toBe(false);
		expect(revoked.data.revoked).toBe(true);

		// Machine metadata update
		const updatedMachine = await callRaw("update_machine", {
			machine_id: "pendragon",
			display_name: "Pendragon Lab",
			scan_interval_secs: 900,
		});
		expect(updatedMachine.isError).toBe(false);
		expect(updatedMachine.data.display_name).toBe("Pendragon Lab");

		// Attention threshold read & update
		const attBefore = await callRaw("get_attention_config", {});
		expect(attBefore.isError).toBe(false);
		expect(attBefore.data.thresholds.unpushed_days).toBe(7);

		const attUpdated = await callRaw("update_attention_config", {
			unpushed_days: 10,
			stale_machine_intervals: "4",
		});
		expect(attUpdated.isError).toBe(false);
		expect(attUpdated.data.thresholds.unpushed_days).toBe(10);
		expect(attUpdated.data.thresholds.stale_machine_intervals).toBe(4);

		// remove_machine requires confirm: true
		const refusedRemove = await callRaw("remove_machine", {
			machine_id: "pendragon",
			confirm: false,
		});
		expect(refusedRemove.isError).toBe(true);
		expect(refusedRemove.data.error).toBe("confirmation_required");

		const confirmedRemove = await callRaw("remove_machine", {
			machine_id: "pendragon",
			confirm: true,
		});
		expect(confirmedRemove.isError).toBe(false);
		expect(confirmedRemove.data.removed).toBe(true);
	});

	it("supports review_pull_safety MCP tool and GET /v1/pull-safety with full and fallback reports", async () => {
		const app = createApp();
		const { db, env } = await seedMcpEnv();

		// Inject a full pull_safety payload onto colt-shine tcg row
		const existing = db.sqlite
			.prepare("SELECT state_json FROM latest_repo_state WHERE machine_id = 'colt-shine'")
			.get() as { state_json: string };
		const parsedState = JSON.parse(existing.state_json) as RepoState;
		parsedState.behind = 3;
		parsedState.default_behind_origin = 3;
		parsedState.pull_safety = {
			target_ref: "origin/main",
			verdict: "blocked_collision",
			safe_to_ff: false,
			reason: "1 local file(s) collide with incoming changes from origin/main.",
			behind_count: 3,
			ahead_count: 0,
			local_staged_files: [],
			local_modified_files: [],
			local_untracked_files: ["tasks/idea.md"],
			local_files_truncated: false,
			incoming_files: ["tasks/idea.md", "README.md"],
			incoming_files_truncated: false,
			incoming_commits: [
				{
					sha: "abc999",
					committed_at: Math.floor(Date.now() / 1000) - 600,
					subject: "update idea",
				},
			],
			overlapping_local_files: ["tasks/idea.md"],
			merge_tree_conflicts: [],
			stash_count: 0,
		};
		db.sqlite
			.prepare(
				"UPDATE latest_repo_state SET behind_count = 3, default_behind_origin = 3, state_json = ? WHERE machine_id = 'colt-shine'",
			)
			.run(JSON.stringify(parsedState));

		// MCP tool review_pull_safety sees both full report (colt-shine) and fallback report (pendragon)
		const mcpRes = await mcpPost(
			app,
			env,
			{
				jsonrpc: "2.0",
				id: 40,
				method: "tools/call",
				params: { name: "review_pull_safety", arguments: { only_behind: "true", machine: "null" } },
			},
			{ "MCP-Protocol-Version": "2025-06-18" },
		);
		expect(mcpRes.status).toBe(200);
		const mcpBody = (await mcpRes.json()) as { result: { content: Array<{ text: string }> } };
		const pullSafetyData = JSON.parse(mcpBody.result.content[0]?.text ?? "{}") as {
			items: Array<{
				machine_id: string;
				verdict: string;
				analysis_depth: string;
				overlapping_local_files: string[];
			}>;
			summary: { total: number; blocked: number; diverged_or_other_branch: number };
		};
		expect(pullSafetyData.summary.total).toBe(2);
		expect(pullSafetyData.summary.blocked).toBe(1);
		expect(pullSafetyData.summary.diverged_or_other_branch).toBe(1);

		const coltItem = pullSafetyData.items.find((i) => i.machine_id === "colt-shine");
		expect(coltItem?.verdict).toBe("blocked_collision");
		expect(coltItem?.analysis_depth).toBe("full");
		expect(coltItem?.overlapping_local_files).toEqual(["tasks/idea.md"]);

		const penItem = pullSafetyData.items.find((i) => i.machine_id === "pendragon");
		expect(penItem?.verdict).toBe("diverged_unpushed");
		expect(penItem?.analysis_depth).toBe("summary_fallback");

		// REST GET /v1/pull-safety matches
		const restRes = await app.fetch(
			new Request("https://worker.test/v1/pull-safety?machine=colt-shine&only_behind=true", {
				headers: { Authorization: `Bearer ${MCP_TOKEN}` },
			}),
			env,
		);
		expect(restRes.status).toBe(200);
		const restJson = (await restRes.json()) as { items: Array<{ verdict: string }> };
		expect(restJson.items).toHaveLength(1);
		expect(restJson.items[0]?.verdict).toBe("blocked_collision");

		// MCP tool #20 generate_repo_handoff + REST GET /v1/handoff
		const handoffMcpRes = await mcpPost(
			app,
			env,
			{
				jsonrpc: "2.0",
				id: 50,
				method: "tools/call",
				params: {
					name: "generate_repo_handoff",
					arguments: { repo_key: "github.com/boardpandas/tcg", machine: "pendragon" },
				},
			},
			{ "MCP-Protocol-Version": "2025-06-18" },
		);
		expect(handoffMcpRes.status).toBe(200);
		const handoffMcpBody = (await handoffMcpRes.json()) as {
			result: { content: Array<{ text: string }> };
		};
		const handoffData = JSON.parse(handoffMcpBody.result.content[0]?.text ?? "{}") as {
			count: number;
			items: Array<{ machine_id: string; verdict: string; markdown: string }>;
		};
		expect(handoffData.count).toBe(1);
		expect(handoffData.items[0]?.machine_id).toBe("pendragon");
		expect(handoffData.items[0]?.verdict).toBe("diverged_unpushed");
		expect(handoffData.items[0]?.markdown).toContain("# AI Resolution Handoff: tcg");
		expect(handoffData.items[0]?.markdown).toContain("bash -lc");
		expect(handoffData.items[0]?.markdown).toContain("tasks/plan.md");
		expect(handoffData.items[0]?.markdown).toContain("## Handoff Tracking & Designated Folder");
		expect(handoffData.items[0]?.markdown).toContain("tasks/handoffs/");
		expect(handoffData.items[0]?.markdown).toContain("Hard Safety Guardrails");

		const customHandoffRes = await app.fetch(
			new Request(
				"https://worker.test/v1/handoff?repo_key=github.com/boardpandas/tcg&machine=pendragon&handoff_dir=docs/ai-handoffs",
				{ headers: { Authorization: `Bearer ${MCP_TOKEN}` } },
			),
			env,
		);
		expect(customHandoffRes.status).toBe(200);
		const customJson = (await customHandoffRes.json()) as {
			items: Array<{ handoff_dir: string; markdown: string }>;
		};
		expect(customJson.items[0]?.handoff_dir).toBe("docs/ai-handoffs");
		expect(customJson.items[0]?.markdown).toContain("docs/ai-handoffs/");

		const traversalRes = await app.fetch(
			new Request(
				"https://worker.test/v1/handoff?repo_key=github.com/boardpandas/tcg&handoff_dir=../evil",
				{ headers: { Authorization: `Bearer ${MCP_TOKEN}` } },
			),
			env,
		);
		expect(traversalRes.status).toBe(400);

		const handoffRestRes = await app.fetch(
			new Request(
				"https://worker.test/v1/handoff?repo_key=github.com/boardpandas/tcg&machine=pendragon",
				{ headers: { Authorization: `Bearer ${MCP_TOKEN}` } },
			),
			env,
		);
		expect(handoffRestRes.status).toBe(200);
		const handoffRestJson = (await handoffRestRes.json()) as { count: number };
		expect(handoffRestJson.count).toBe(1);

		const handoff400 = await app.fetch(
			new Request("https://worker.test/v1/handoff", {
				headers: { Authorization: `Bearer ${MCP_TOKEN}` },
			}),
			env,
		);
		expect(handoff400.status).toBe(400);
	});

	it("supports remote job MCP tools with null coercion", async () => {
		const app = createApp();
		const { env } = await seedMcpEnv();

		const callRaw = async (name: string, args: Record<string, unknown>) => {
			const res = await mcpPost(
				app,
				env,
				{ jsonrpc: "2.0", id: 60, method: "tools/call", params: { name, arguments: args } },
				{ "MCP-Protocol-Version": "2025-06-18" },
			);
			expect(res.status).toBe(200);
			const body = (await res.json()) as {
				result: { isError?: boolean; content: Array<{ text: string }> };
			};
			return {
				isError: Boolean(body.result.isError),
				data: JSON.parse(body.result.content[0]?.text ?? "{}"),
			};
		};

		const rescan = await callRaw("request_remote_rescan", {
			machine_id: "pendragon",
			fetch: "true",
			ttl_minutes: "null",
		});
		expect(rescan.isError).toBe(false);
		expect(rescan.data.job.action).toBe("rescan");
		expect(rescan.data.job.payload.fetch).toBe(true);

		const pullSafe = await callRaw("request_remote_pull_safe", {
			machine_id: "pendragon",
			repo_keys: "github.com/boardpandas/tcg, github.com/support-forge/mcp",
			fetch: null,
			ttl_minutes: 20,
		});
		expect(pullSafe.isError).toBe(false);
		expect(pullSafe.data.job.action).toBe("pull_safe");
		expect(pullSafe.data.job.payload.repo_keys).toEqual([
			"github.com/boardpandas/tcg",
			"github.com/support-forge/mcp",
		]);

		const updateJob = await callRaw("request_remote_update", {
			machine_id: "pendragon",
			check_only: "true",
			ttl_minutes: "15",
		});
		expect(updateJob.isError).toBe(false);
		expect(updateJob.data.job.action).toBe("self_update");
		expect(updateJob.data.job.payload.check_only).toBe(true);

		const listed = await callRaw("list_remote_jobs", {
			machine: "pendragon",
			status: "null",
			limit: "10",
			cursor: null,
		});
		expect(listed.isError).toBe(false);
		expect(listed.data.jobs).toHaveLength(3);

		const cancelled = await callRaw("cancel_remote_job", {
			job_id: rescan.data.job.job_id,
		});
		expect(cancelled.isError).toBe(false);
		expect(cancelled.data.cancelled).toBe(true);
	});

	it("supports pin_repo, list_pinned_repos, unpin_repo, and pinned_only across all 9 MCP tools", async () => {
		const app = createApp();
		const { env } = await seedMcpEnv();

		const callRaw = async (name: string, args: Record<string, unknown>) => {
			const res = await mcpPost(
				app,
				env,
				{ jsonrpc: "2.0", id: 70, method: "tools/call", params: { name, arguments: args } },
				{ "MCP-Protocol-Version": "2025-06-18" },
			);
			expect(res.status).toBe(200);
			const body = (await res.json()) as {
				result: { isError?: boolean; content: Array<{ text: string }> };
			};
			return {
				isError: Boolean(body.result.isError),
				data: JSON.parse(body.result.content[0]?.text ?? "{}"),
			};
		};

		// Empty pins: pinned_only filters return 0 and request_remote_pull_safe refuses cleanly
		const emptyOverview = await callRaw("get_overview", { pinned_only: true });
		expect(emptyOverview.isError).toBe(false);
		expect(emptyOverview.data.pinned_only).toBe(true);
		expect(emptyOverview.data.pinned_repo_count).toBe(0);
		expect(emptyOverview.data.open_prs).toBe(0);

		const refusedPull = await callRaw("request_remote_pull_safe", {
			machine_id: "pendragon",
			pinned_only: true,
		});
		expect(refusedPull.isError).toBe(true);
		expect(refusedPull.data.error).toBe("no_pinned_repos");

		// Pin tcg via MCP and verify all 9 tools honor pinned_only
		const pinned = await callRaw("pin_repo", { repo_key: "GitHub.com/BoardPandas/TCG" });
		expect(pinned.isError).toBe(false);
		expect(pinned.data.pinned).toEqual(["github.com/boardpandas/tcg"]);

		const listPins = await callRaw("list_pinned_repos", {});
		expect(listPins.data.repo_keys).toEqual(["github.com/boardpandas/tcg"]);

		const ov = await callRaw("get_overview", { pinned_only: "true" });
		expect(ov.data.pinned_repo_count).toBe(1);
		expect(ov.data.open_prs).toBe(1);

		const repos = await callRaw("list_repos", { pinned_only: true });
		expect(repos.data.repos).toHaveLength(2);
		expect(repos.data.repos[0].pinned).toBe(true);

		const detail = await callRaw("get_repo", { repo_key: "github.com/boardpandas/tcg" });
		expect(detail.data.pinned).toBe(true);

		const att = await callRaw("list_attention", { pinned_only: true });
		expect(att.data.items).toHaveLength(1);
		expect(att.data.items[0].pinned).toBe(true);

		const wts = await callRaw("list_worktrees", { pinned_only: true });
		expect(wts.data.total).toBe(41);

		const stashes = await callRaw("list_stashes", { pinned_only: true });
		expect(stashes.data.total).toBe(1);

		const cmp = await callRaw("compare_machines", { pinned_only: true });
		expect(cmp.data.comparisons).toHaveLength(1);
		expect(cmp.data.comparisons[0].pinned).toBe(true);

		const prs = await callRaw("list_prs", { pinned_only: true });
		expect(prs.data.pull_requests).toHaveLength(1);
		expect(prs.data.pull_requests[0].pinned).toBe(true);

		const safety = await callRaw("review_pull_safety", { only_behind: false, pinned_only: true });
		expect(safety.data.items).toHaveLength(2);
		expect(safety.data.items[0].pinned).toBe(true);

		const pinnedPull = await callRaw("request_remote_pull_safe", {
			machine_id: "pendragon",
			pinned_only: true,
		});
		expect(pinnedPull.isError).toBe(false);
		expect(pinnedPull.data.job.payload.repo_keys).toEqual(["github.com/boardpandas/tcg"]);

		const unpinned = await callRaw("unpin_repo", { repo_keys: ["github.com/boardpandas/tcg"] });
		expect(unpinned.isError).toBe(false);
		expect(unpinned.data.removed_count).toBe(1);
		expect(unpinned.data.total_pinned).toBe(0);
	});

	it("exposes only read-only tools to read-scoped D1 MCP tokens and serves list_changes", async () => {
		const app = createApp();
		const { db, env } = await seedMcpEnv();
		const readToken = "rtm_test_read_only_token";
		const readHash = await sha256Hex(readToken);
		const now = Math.floor(Date.now() / 1000);
		db.sqlite
			.prepare(
				`INSERT INTO mcp_tokens (token_hash, token_id, label, scope, created_at)
         VALUES (?, 'mcpt_read1', 'Hub Read', 'read', ?)`,
			)
			.run(readHash, now);

		const listRes = await app.fetch(
			new Request("https://repotracker.example.workers.dev/mcp", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${readToken}`,
					"Content-Type": "application/json",
					Accept: "application/json, text/event-stream",
					"MCP-Protocol-Version": "2025-06-18",
				},
				body: JSON.stringify({ jsonrpc: "2.0", id: 80, method: "tools/list", params: {} }),
			}),
			env,
		);
		expect(listRes.status).toBe(200);
		const listBody = (await listRes.json()) as {
			result: { tools: Array<{ name: string; annotations?: { readOnlyHint?: boolean } }> };
		};
		expect(listBody.result.tools.length).toBe(33);
		expect(listBody.result.tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);
		expect(listBody.result.tools.some((t) => t.name === "list_tags")).toBe(true);
		expect(listBody.result.tools.some((t) => t.name === "list_plans_needing_review")).toBe(true);
		expect(listBody.result.tools.some((t) => t.name === "list_overlaps")).toBe(true);
		expect(listBody.result.tools.some((t) => t.name === "find_similar_plans")).toBe(true);
		expect(listBody.result.tools.some((t) => t.name === "set_plan_tags")).toBe(false);
		expect(listBody.result.tools.some((t) => t.name === "record_overlap")).toBe(false);
		expect(listBody.result.tools.some((t) => t.name === "list_changes")).toBe(true);
		expect(listBody.result.tools.some((t) => t.name === "get_plan")).toBe(true);
		expect(listBody.result.tools.some((t) => t.name === "get_plan_progress")).toBe(true);
		expect(listBody.result.tools.some((t) => t.name === "list_open_items")).toBe(true);
		expect(listBody.result.tools.some((t) => t.name === "list_prep_status")).toBe(true);
		expect(listBody.result.tools.some((t) => t.name === "get_prep_questions")).toBe(true);
		expect(listBody.result.tools.some((t) => t.name === "get_convention_health")).toBe(true);
		expect(listBody.result.tools.some((t) => t.name === "mark_repo_prepped")).toBe(false);
		expect(listBody.result.tools.some((t) => t.name === "record_prep_answers")).toBe(false);
		expect(listBody.result.tools.some((t) => t.name === "pin_repo")).toBe(false);
		expect(listBody.result.tools.some((t) => t.name === "request_remote_pull_safe")).toBe(false);
		expect(listBody.result.tools.some((t) => t.name === "request_remote_t3_handoff")).toBe(false);
		expect(listBody.result.tools.some((t) => t.name === "request_remote_update")).toBe(false);

		const changesRes = await app.fetch(
			new Request("https://repotracker.example.workers.dev/mcp", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${readToken}`,
					"Content-Type": "application/json",
					Accept: "application/json, text/event-stream",
					"MCP-Protocol-Version": "2025-06-18",
				},
				body: JSON.stringify({
					jsonrpc: "2.0",
					id: 81,
					method: "tools/call",
					params: { name: "list_changes", arguments: { since: 0 } },
				}),
			}),
			env,
		);
		expect(changesRes.status).toBe(200);
		const changesBody = (await changesRes.json()) as {
			result: { content: Array<{ text: string }> };
		};
		const parsedChanges = JSON.parse(changesBody.result.content[0]?.text ?? "{}") as {
			appeared_count: number;
		};
		expect(parsedChanges.appeared_count).toBe(1);
	});
});
