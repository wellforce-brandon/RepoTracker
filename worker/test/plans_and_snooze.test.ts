import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { sha256Hex } from "../src/auth";
import type { Env } from "../src/types";
import { createTestD1 } from "./d1-shim";

function jsonReq(path: string, body: unknown, headers: Record<string, string> = {}): Request {
	return new Request(`http://localhost${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json", ...headers },
		body: JSON.stringify(body),
	});
}

async function seedRepoWithPlansAndWorktrees(
	app: ReturnType<typeof createApp>,
	env: Env,
	token: string,
	nowSecs: number,
) {
	const repo = {
		repo_key: "github.com/boardpandas/tcg",
		name: "tcg",
		path: "C:\\Github\\tcg",
		remote_url: "https://github.com/BoardPandas/tcg.git",
		current_branch: "main",
		detached: false,
		default_branch: "main",
		upstream: "origin/main",
		ahead: 0,
		behind: 0,
		default_behind_origin: 0,
		default_ahead_origin: 0,
		last_commit: { sha: "abc1234", committed_at: nowSecs - 86400, subject: "feat: demo" },
		last_fetch_at: nowSecs,
		working_tree: {
			staged: 0,
			unstaged: 0,
			untracked: 1,
			conflicted: 0,
			latest_dirty_mtime: nowSecs - 10 * 86400,
			plan_files: ["tasks/loose.md"],
		},
		worktrees: [
			{
				path: "C:\\Github\\tcg",
				branch: "main",
				head: "abc1234",
				is_main: true,
				locked: false,
				prunable: false,
				staged: 0,
				unstaged: 0,
				untracked: 0,
				conflicted: 0,
				status_skipped: false,
				last_commit_at: nowSecs - 86400,
				merged_into_default: false,
				ahead_of_default: 0,
				agent_kind: null,
			},
			{
				path: "C:\\Github\\tcg\\.claude\\worktrees\\wt1",
				branch: "claude/done-task",
				head: "abc1234",
				is_main: false,
				locked: false,
				prunable: false,
				staged: 0,
				unstaged: 0,
				untracked: 0,
				conflicted: 0,
				status_skipped: false,
				last_commit_at: nowSecs - 40 * 86400,
				merged_into_default: true,
				ahead_of_default: 0,
				agent_kind: "claude",
			},
			{
				path: "C:\\Github\\tcg\\.claude\\worktrees\\wt2",
				branch: "codex/dirty-task",
				head: "def5678",
				is_main: false,
				locked: false,
				prunable: false,
				staged: 0,
				unstaged: 2,
				untracked: 0,
				conflicted: 0,
				status_skipped: false,
				last_commit_at: nowSecs - 5 * 86400,
				merged_into_default: false,
				ahead_of_default: 2,
				agent_kind: "codex",
			},
		],
		stashes: [
			{
				index: 0,
				ref_name: "stash@{0}",
				created_at: nowSecs - 20 * 86400,
				subject: "WIP on main: wip",
				branch: "main",
				sha: "1122334455667788",
				files_changed: 3,
				insertions: 42,
				deletions: 7,
				files: ["src/a.ts", "src/b.ts"],
			},
		],
		branches: [],
		plans: [
			{
				path: "tasks/loose.md",
				title: "Loose Idea",
				open_tasks: 3,
				done_tasks: 1,
				modified_at: nowSecs - 3600,
				committed: false,
				is_handoff: false,
			},
			{
				path: "tasks/shipped.md",
				title: "Shipped Plan",
				open_tasks: 0,
				done_tasks: 4,
				modified_at: nowSecs - 7200,
				committed: true,
				is_handoff: false,
			},
			{
				path: "tasks/handoffs/2026-12-18-tcg.md",
				title: "Handoff Log",
				open_tasks: 0,
				done_tasks: 0,
				modified_at: nowSecs - 1800,
				committed: false,
				is_handoff: true,
			},
		],
		error: null,
	};

	const machine = {
		machine_id: "colt-shine",
		display_name: "Colt-Shine",
		os: "windows",
		git_version: "2.48.0",
		app_version: "1.16.0",
	};

	const r1 = await app.fetch(
		jsonReq(
			"/v1/snapshots/snap_plans_01/repos",
			{ schema_version: 1, machine, scanned_at: nowSecs, repos: [repo] },
			{ Authorization: `Bearer ${token}` },
		),
		env,
	);
	expect(r1.status).toBe(200);

	const r2 = await app.fetch(
		jsonReq(
			"/v1/snapshots/snap_plans_01/complete",
			{
				schema_version: 1,
				machine,
				scanned_at: nowSecs,
				duration_ms: 100,
				repo_count: 1,
				error_count: 0,
				repo_keys: [repo.repo_key],
			},
			{ Authorization: `Bearer ${token}` },
		),
		env,
	);
	expect(r2.status).toBe(200);
}

describe("Plans, Attention Snooze, and Worktree/Stash Enrichment", () => {
	it("lists plans, snoozes attention, and enforces read vs write MCP scopes", async () => {
		const machineToken = "mach-secret-plans-test";
		const readMcpToken = "rtm_read_scope_test_token";
		const writeMcpToken = "rtm_write_scope_test_token";
		const nowSecs = Math.floor(Date.now() / 1000);

		const db = createTestD1();
		const env: Env = {
			DB: db,
			MACHINE_TOKENS_JSON: JSON.stringify({ "colt-shine": await sha256Hex(machineToken) }),
			ALLOW_STATIC_TOKENS: "true",
		};

		await db
			.prepare(
				"INSERT INTO mcp_tokens (token_id, label, token_hash, scope, created_at) VALUES (?1, ?2, ?3, ?4, CAST(?5 AS INTEGER))",
			)
			.bind("tok-read", "Reader", await sha256Hex(readMcpToken), "read", nowSecs)
			.run();
		await db
			.prepare(
				"INSERT INTO mcp_tokens (token_id, label, token_hash, scope, created_at) VALUES (?1, ?2, ?3, ?4, CAST(?5 AS INTEGER))",
			)
			.bind("tok-write", "Writer", await sha256Hex(writeMcpToken), "write", nowSecs)
			.run();

		const app = createApp();
		await seedRepoWithPlansAndWorktrees(app, env, machineToken, nowSecs);

		// 1. GET /v1/plans excludes handoffs by default and filters open tasks
		const plansRes = await app.fetch(
			new Request("http://localhost/v1/plans?has_open_tasks=true", {
				headers: { Authorization: `Bearer ${machineToken}` },
			}),
			env,
		);
		expect(plansRes.status).toBe(200);
		const plansBody = (await plansRes.json()) as {
			plans: Array<{ path: string; open_tasks: number }>;
			summary: { total: number; handoffs_excluded: number };
		};
		expect(plansBody.plans).toHaveLength(1);
		expect(plansBody.plans[0]?.path).toBe("tasks/loose.md");
		expect(plansBody.plans[0]?.open_tasks).toBe(3);
		expect(plansBody.summary.handoffs_excluded).toBe(1);

		// 2. Active attention has items (old_stash, idle_worktree, loose_plan_files)
		const attBefore = await app.fetch(
			new Request("http://localhost/v1/attention", {
				headers: { Authorization: `Bearer ${machineToken}` },
			}),
			env,
		);
		const attBeforeBody = (await attBefore.json()) as {
			items: Array<{ item_key: string; kind: string }>;
			snoozed_count: number;
		};
		expect(attBeforeBody.items.length).toBeGreaterThanOrEqual(2);
		const targetKey = attBeforeBody.items[0]?.item_key ?? "";
		expect(targetKey.length).toBeGreaterThan(0);

		// 3. Read-only MCP token cannot POST /v1/attention/snooze (403)
		const deniedSnooze = await app.fetch(
			jsonReq(
				"/v1/attention/snooze",
				{ item_key: targetKey, days: 30, reason: "keep for now" },
				{ Authorization: `Bearer ${readMcpToken}` },
			),
			env,
		);
		expect(deniedSnooze.status).toBe(403);

		// 4. Machine token snoozes item; hidden by default, shown with include_snoozed=true
		const snoozeRes = await app.fetch(
			jsonReq(
				"/v1/attention/snooze",
				{ item_key: targetKey, days: 30, reason: "intentional WIP" },
				{ Authorization: `Bearer ${machineToken}` },
			),
			env,
		);
		expect(snoozeRes.status).toBe(200);

		const attAfter = await app.fetch(
			new Request("http://localhost/v1/attention", {
				headers: { Authorization: `Bearer ${machineToken}` },
			}),
			env,
		);
		const attAfterBody = (await attAfter.json()) as {
			items: Array<{ item_key: string }>;
			snoozed_count: number;
		};
		expect(attAfterBody.snoozed_count).toBe(1);
		expect(attAfterBody.items.some((i) => i.item_key === targetKey)).toBe(false);

		const attIncl = await app.fetch(
			new Request("http://localhost/v1/attention?include_snoozed=true", {
				headers: { Authorization: `Bearer ${machineToken}` },
			}),
			env,
		);
		const attInclBody = (await attIncl.json()) as {
			items: Array<{ item_key: string; snooze_reason: string | null }>;
		};
		const snoozedItem = attInclBody.items.find((i) => i.item_key === targetKey);
		expect(snoozedItem?.snooze_reason).toBe("intentional WIP");

		// 5. Unsnooze restores visibility
		const unsnoozeRes = await app.fetch(
			new Request(
				`http://localhost/v1/attention/snooze?item_key=${encodeURIComponent(targetKey)}`,
				{ method: "DELETE", headers: { Authorization: `Bearer ${machineToken}` } },
			),
			env,
		);
		expect(unsnoozeRes.status).toBe(200);
		const attRestored = await app.fetch(
			new Request("http://localhost/v1/attention", {
				headers: { Authorization: `Bearer ${machineToken}` },
			}),
			env,
		);
		const attRestoredBody = (await attRestored.json()) as {
			items: Array<{ item_key: string }>;
			snoozed_count: number;
		};
		expect(attRestoredBody.snoozed_count).toBe(0);
		expect(attRestoredBody.items.some((i) => i.item_key === targetKey)).toBe(true);

		// 6. MCP read scope exposes list_plans/list_snoozes but not snooze_attention
		const readToolsRes = await app.fetch(
			new Request("http://localhost/mcp", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${readMcpToken}`,
					"Content-Type": "application/json",
					Accept: "application/json, text/event-stream",
				},
				body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
			}),
			env,
		);
		const readToolsText = await readToolsRes.text();
		expect(readToolsText).toContain("list_plans");
		expect(readToolsText).toContain("list_snoozes");
		expect(readToolsText).not.toContain("snooze_attention");

		// 7. MCP write scope exposes snooze_attention + enriched list_worktrees bucket/summary
		const wtRes = await app.fetch(
			new Request("http://localhost/mcp", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${writeMcpToken}`,
					"Content-Type": "application/json",
					Accept: "application/json, text/event-stream",
				},
				body: JSON.stringify({
					jsonrpc: "2.0",
					id: 2,
					method: "tools/call",
					params: {
						name: "list_worktrees",
						arguments: { bucket: "safe_to_remove", agent_only: true },
					},
				}),
			}),
			env,
		);
		const wtText = await wtRes.text();
		expect(wtText).toContain("claude/done-task");
		expect(wtText).not.toContain("codex/dirty-task");
	});

	it("deduplicates cross-machine plans on /v1/plans?deduplicate=true and MCP list_plans by default", async () => {
		const coltToken = "mach-colt-dedup-test";
		const pendragonToken = "mach-pendragon-dedup-test";
		const readMcpToken = "rtm_dedup_read_token";
		const nowSecs = Math.floor(Date.now() / 1000);

		const db = createTestD1();
		const env: Env = {
			DB: db,
			MACHINE_TOKENS_JSON: JSON.stringify({
				"colt-shine": await sha256Hex(coltToken),
				pendragon: await sha256Hex(pendragonToken),
			}),
			ALLOW_STATIC_TOKENS: "true",
		};
		await db
			.prepare(
				"INSERT INTO mcp_tokens (token_id, label, token_hash, scope, created_at) VALUES (?1, ?2, ?3, ?4, CAST(?5 AS INTEGER))",
			)
			.bind("tok-dedup-read", "Reader", await sha256Hex(readMcpToken), "read", nowSecs)
			.run();

		const app = createApp();
		const baseRepo = {
			repo_key: "github.com/boardpandas/vigilis",
			name: "vigilis",
			remote_url: "https://github.com/BoardPandas/vigilis.git",
			current_branch: "main",
			detached: false,
			default_branch: "main",
			upstream: "origin/main",
			ahead: 0,
			behind: 0,
			default_behind_origin: 0,
			default_ahead_origin: 0,
			last_commit: { sha: "abc1234", committed_at: nowSecs - 3600, subject: "feat: crm" },
			last_fetch_at: nowSecs,
			working_tree: {
				staged: 0,
				unstaged: 0,
				untracked: 0,
				conflicted: 0,
				latest_dirty_mtime: null,
				plan_files: [],
			},
			worktrees: [],
			stashes: [],
			branches: [],
			error: null,
		};

		const pushSnapshot = async (
			snapId: string,
			token: string,
			machineId: string,
			displayName: string,
			os: string,
			repoPath: string,
			plans: Array<{
				path: string;
				title: string;
				open_tasks: number;
				done_tasks: number;
				modified_at: number;
				committed: boolean;
				is_handoff: boolean;
			}>,
		) => {
			const machine = {
				machine_id: machineId,
				display_name: displayName,
				os,
				git_version: "2.48.0",
				app_version: "1.17.1",
			};
			const repo = { ...baseRepo, path: repoPath, plans };
			const r1 = await app.fetch(
				jsonReq(
					`/v1/snapshots/${snapId}/repos`,
					{ schema_version: 1, machine, scanned_at: nowSecs, repos: [repo] },
					{ Authorization: `Bearer ${token}` },
				),
				env,
			);
			expect(r1.status).toBe(200);
			const r2 = await app.fetch(
				jsonReq(
					`/v1/snapshots/${snapId}/complete`,
					{
						schema_version: 1,
						machine,
						scanned_at: nowSecs,
						duration_ms: 50,
						repo_count: 1,
						error_count: 0,
						repo_keys: [repo.repo_key],
					},
					{ Authorization: `Bearer ${token}` },
				),
				env,
			);
			expect(r2.status).toBe(200);
		};

		await pushSnapshot(
			"snap_dedup_colt",
			coltToken,
			"colt-shine",
			"Colt-Shine",
			"windows",
			"C:\\Github\\vigilis",
			[
				{
					path: "tasks\\2026-09-24-crm-pivot-reports-plan.md",
					title: "CRM Reports (#1065) implementation plan",
					open_tasks: 17,
					done_tasks: 2,
					modified_at: nowSecs - 7200,
					committed: true,
					is_handoff: false,
				},
				{
					path: "tasks/active-wip.md",
					title: "Active WIP",
					open_tasks: 0,
					done_tasks: 1,
					modified_at: nowSecs - 3600,
					committed: true,
					is_handoff: false,
				},
				{
					path: "tasks\\handoffs\\2026-12-18-vigilis.md",
					title: "Handoff",
					open_tasks: 0,
					done_tasks: 0,
					modified_at: nowSecs - 600,
					committed: false,
					is_handoff: true,
				},
			],
		);

		await pushSnapshot(
			"snap_dedup_pend",
			pendragonToken,
			"pendragon",
			"Pendragon",
			"linux",
			"/home/brandon/Repos/vigilis",
			[
				{
					path: "tasks/2026-09-24-crm-pivot-reports-plan.md",
					title: "CRM Reports (#1065) implementation plan",
					open_tasks: 17,
					done_tasks: 2,
					modified_at: nowSecs - 1800,
					committed: true,
					is_handoff: false,
				},
				{
					path: "tasks/active-wip.md",
					title: "Active WIP (local edits)",
					open_tasks: 3,
					done_tasks: 1,
					modified_at: nowSecs - 900,
					committed: false,
					is_handoff: false,
				},
				{
					path: "tasks/handoffs/2026-12-18-vigilis.md",
					title: "Handoff",
					open_tasks: 0,
					done_tasks: 0,
					modified_at: nowSecs - 300,
					committed: false,
					is_handoff: true,
				},
			],
		);

		// Raw /v1/plans stays per-machine for backward compatibility
		const rawRes = await app.fetch(
			new Request("http://localhost/v1/plans", {
				headers: { Authorization: `Bearer ${coltToken}` },
			}),
			env,
		);
		expect(rawRes.status).toBe(200);
		const rawBody = (await rawRes.json()) as {
			plans: Array<{ machine_id: string; path: string }>;
			summary: { total: number; handoffs_excluded: number };
		};
		expect(rawBody.plans).toHaveLength(4);
		expect(rawBody.summary.total).toBe(4);
		expect(rawBody.summary.handoffs_excluded).toBe(2);

		// Deduplicated /v1/plans?deduplicate=true groups identical and diverged entries
		const dedupRes = await app.fetch(
			new Request("http://localhost/v1/plans?deduplicate=true&has_open_tasks=true", {
				headers: { Authorization: `Bearer ${coltToken}` },
			}),
			env,
		);
		expect(dedupRes.status).toBe(200);
		const dedupBody = (await dedupRes.json()) as {
			deduplicated: boolean;
			plans: Array<{
				path: string;
				title: string | null;
				open_tasks: number;
				committed: boolean;
				has_uncommitted: boolean;
				counts_differ: boolean;
				machines: string[];
				machine_details: Array<{ machine_id: string; open_tasks: number; committed: boolean }>;
			}>;
			summary: {
				total: number;
				with_open_tasks: number;
				uncommitted: number;
				committed: number;
				handoffs_excluded: number;
				raw_machine_entries: number;
			};
		};
		expect(dedupBody.deduplicated).toBe(true);
		expect(dedupBody.plans).toHaveLength(2);
		expect(dedupBody.summary).toEqual({
			total: 2,
			with_open_tasks: 2,
			uncommitted: 1,
			committed: 1,
			handoffs_excluded: 1,
			reference_excluded: 0,
			raw_machine_entries: 4,
		});

		const crmPlan = dedupBody.plans.find((p) => p.path.includes("crm-pivot-reports"));
		expect(crmPlan?.machines).toEqual(["colt-shine", "pendragon"]);
		expect(crmPlan?.counts_differ).toBe(false);
		expect(crmPlan?.has_uncommitted).toBe(false);
		expect(crmPlan?.committed).toBe(true);

		const wipPlan = dedupBody.plans.find((p) => p.path === "tasks/active-wip.md");
		expect(wipPlan?.machines).toEqual(["colt-shine", "pendragon"]);
		expect(wipPlan?.open_tasks).toBe(3);
		expect(wipPlan?.counts_differ).toBe(true);
		expect(wipPlan?.has_uncommitted).toBe(true);
		expect(wipPlan?.committed).toBe(false);
		expect(wipPlan?.title).toBe("Active WIP (local edits)");
		expect(wipPlan?.machine_details).toHaveLength(2);

		// MCP list_plans defaults deduplicate=true (even when passed null)
		const mcpDefaultRes = await app.fetch(
			new Request("http://localhost/mcp", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${readMcpToken}`,
					"Content-Type": "application/json",
					Accept: "application/json, text/event-stream",
				},
				body: JSON.stringify({
					jsonrpc: "2.0",
					id: 10,
					method: "tools/call",
					params: { name: "list_plans", arguments: { deduplicate: null } },
				}),
			}),
			env,
		);
		expect(mcpDefaultRes.status).toBe(200);
		const mcpDefaultBody = (await mcpDefaultRes.json()) as {
			result: { content: Array<{ text: string }> };
		};
		const parsedDefault = JSON.parse(mcpDefaultBody.result.content[0]?.text ?? "{}") as {
			deduplicated: boolean;
			plans: Array<{ machines: string[] }>;
		};
		expect(parsedDefault.deduplicated).toBe(true);
		expect(parsedDefault.plans).toHaveLength(2);
		expect(parsedDefault.plans[0]?.machines).toEqual(["colt-shine", "pendragon"]);

		// MCP list_plans with deduplicate=false returns raw per-machine rows
		const mcpRawRes = await app.fetch(
			new Request("http://localhost/mcp", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${readMcpToken}`,
					"Content-Type": "application/json",
					Accept: "application/json, text/event-stream",
				},
				body: JSON.stringify({
					jsonrpc: "2.0",
					id: 11,
					method: "tools/call",
					params: { name: "list_plans", arguments: { deduplicate: false } },
				}),
			}),
			env,
		);
		expect(mcpRawRes.status).toBe(200);
		const mcpRawBody = (await mcpRawRes.json()) as {
			result: { content: Array<{ text: string }> };
		};
		const parsedRaw = JSON.parse(mcpRawBody.result.content[0]?.text ?? "{}") as {
			plans: Array<{ machine_id: string }>;
		};
		expect(parsedRaw.plans).toHaveLength(4);
	});
});
