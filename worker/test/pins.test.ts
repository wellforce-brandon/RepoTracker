import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { sha256Hex } from "../src/auth";
import type { Env, RepoState } from "../src/types";
import { createTestD1 } from "./d1-shim";

const MCP_TOKEN = "pins-test-mcp";
const COLT_TOKEN = "pins-test-colt";

async function seedPinsEnv() {
	const db = createTestD1();
	const env: Env = {
		DB: db,
		MACHINE_TOKENS_JSON: JSON.stringify({ "colt-shine": await sha256Hex(COLT_TOKEN) }),
		MCP_TOKEN_HASH: await sha256Hex(MCP_TOKEN),
		DEFAULT_SCAN_INTERVAL_SECS: "1800",
	};
	const now = Math.floor(Date.now() / 1000);
	db.sqlite
		.prepare(
			`INSERT INTO machines (machine_id, display_name, os, git_version, app_version, last_seen_at, last_snapshot_id, scan_interval_secs)
       VALUES ('colt-shine', 'Colt-Shine', 'windows', '2.56.1', '1.13.1', ?, 's1', 1800)`,
		)
		.run(now - 30);

	const mkRepo = (repoKey: string, name: string, behind: number): RepoState => ({
		repo_key: repoKey,
		name,
		path: `C:\\Github\\${name}`,
		remote_url: `https://${repoKey}.git`,
		current_branch: "main",
		detached: false,
		default_branch: "main",
		upstream: "origin/main",
		ahead: 0,
		behind,
		default_behind_origin: behind,
		default_ahead_origin: 0,
		last_commit: { sha: "abc", committed_at: now - 3600, subject: "ok" },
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
		stashes: [],
		branches: [],
		error: null,
	});

	const ins = db.sqlite.prepare(
		`INSERT INTO latest_repo_state
     (machine_id, repo_key, snapshot_id, name, path, received_at, scanned_at, dirty_count, ahead_count, behind_count, default_behind_origin, worktree_count, stash_count, plan_file_count, has_error, state_json)
     VALUES ('colt-shine', ?, 's1', ?, ?, ?, ?, 0, 0, ?, ?, 1, 0, 0, 0, ?)`,
	);
	const alpha = mkRepo("github.com/org/alpha", "alpha", 2);
	const zeta = mkRepo("github.com/org/zeta", "zeta", 4);
	ins.run(alpha.repo_key, alpha.name, alpha.path, now, now, 2, 2, JSON.stringify(alpha));
	ins.run(zeta.repo_key, zeta.name, zeta.path, now, now, 4, 4, JSON.stringify(zeta));
	db.sqlite
		.prepare(
			`INSERT INTO attention_items (item_key, kind, machine_id, repo_key, ref_name, severity, age_secs, reason, computed_at)
       VALUES ('a1', 'far_behind', 'colt-shine', 'github.com/org/alpha', 'main', 2, 100, 'alpha behind', ?),
              ('a2', 'far_behind', 'colt-shine', 'github.com/org/zeta', 'main', 2, 100, 'zeta behind', ?)`,
		)
		.run(now, now);
	return { env };
}

describe("synced pins REST API", () => {
	it("supports GET/POST/DELETE /v1/pins, validation, and pinned_only read filters", async () => {
		const app = createApp();
		const { env } = await seedPinsEnv();

		const badPin = await app.fetch(
			new Request("https://worker.test/v1/pins", {
				method: "POST",
				headers: { Authorization: `Bearer ${COLT_TOKEN}`, "Content-Type": "application/json" },
				body: JSON.stringify({ repo_keys: [] }),
			}),
			env,
		);
		expect(badPin.status).toBe(400);

		const addRes = await app.fetch(
			new Request("https://worker.test/v1/pins", {
				method: "POST",
				headers: { Authorization: `Bearer ${COLT_TOKEN}`, "Content-Type": "application/json" },
				body: JSON.stringify({ repo_key: "GitHub.com/Org/Zeta" }),
			}),
			env,
		);
		expect(addRes.status).toBe(200);
		expect(((await addRes.json()) as { pinned: string[] }).pinned).toEqual(["github.com/org/zeta"]);

		const listRes = await app.fetch(
			new Request("https://worker.test/v1/pins", {
				headers: { Authorization: `Bearer ${MCP_TOKEN}` },
			}),
			env,
		);
		expect(listRes.status).toBe(200);
		expect(((await listRes.json()) as { repo_keys: string[] }).repo_keys).toEqual([
			"github.com/org/zeta",
		]);

		// All repos puts pinned zeta first; pinned_only=true returns only zeta
		const allRepos = (await (
			await app.fetch(
				new Request("https://worker.test/v1/repos", {
					headers: { Authorization: `Bearer ${MCP_TOKEN}` },
				}),
				env,
			)
		).json()) as { repos: Array<{ repo_key: string; pinned: boolean }> };
		expect(allRepos.repos.map((r) => [r.repo_key, r.pinned])).toEqual([
			["github.com/org/zeta", true],
			["github.com/org/alpha", false],
		]);

		const pinnedRepos = (await (
			await app.fetch(
				new Request("https://worker.test/v1/repos?pinned_only=true", {
					headers: { Authorization: `Bearer ${MCP_TOKEN}` },
				}),
				env,
			)
		).json()) as { repos: Array<{ repo_key: string }> };
		expect(pinnedRepos.repos.map((r) => r.repo_key)).toEqual(["github.com/org/zeta"]);

		const pinnedAtt = (await (
			await app.fetch(
				new Request("https://worker.test/v1/attention?pinned_only=true", {
					headers: { Authorization: `Bearer ${MCP_TOKEN}` },
				}),
				env,
			)
		).json()) as { items: Array<{ repo_key: string }> };
		expect(pinnedAtt.items.map((i) => i.repo_key)).toEqual(["github.com/org/zeta"]);

		const pinnedSafety = (await (
			await app.fetch(
				new Request("https://worker.test/v1/pull-safety?pinned_only=true", {
					headers: { Authorization: `Bearer ${MCP_TOKEN}` },
				}),
				env,
			)
		).json()) as { items: Array<{ repo_key: string; pinned: boolean }> };
		expect(pinnedSafety.items.map((i) => [i.repo_key, i.pinned])).toEqual([
			["github.com/org/zeta", true],
		]);

		const delRes = await app.fetch(
			new Request("https://worker.test/v1/pins?repo_key=github.com%2Forg%2Fzeta", {
				method: "DELETE",
				headers: { Authorization: `Bearer ${COLT_TOKEN}` },
			}),
			env,
		);
		expect(delRes.status).toBe(200);
		expect(((await delRes.json()) as { removed_count: number }).removed_count).toBe(1);
	});
});
