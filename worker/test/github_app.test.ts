import { generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { recomputeAllAttention } from "../src/attention";
import { mintGitHubAppJwt, pemToPkcs8Der } from "../src/github_app";
import { syncGitHubPullRequests } from "../src/github_sync";
import type { Env } from "../src/types";
import { createTestD1 } from "./d1-shim";

function verifyJwt(jwt: string, publicKeyPem: string): { iss: string; iat: number; exp: number } {
	const [header, payload, signature] = jwt.split(".");
	if (!header || !payload || !signature) {
		throw new Error("Invalid JWT shape");
	}
	const sigBuf = Buffer.from(signature, "base64url");
	const ok = verify("RSA-SHA256", Buffer.from(`${header}.${payload}`), publicKeyPem, sigBuf);
	expect(ok).toBe(true);
	return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
		iss: string;
		iat: number;
		exp: number;
	};
}

describe("GitHub App JWT and GraphQL PR sync", () => {
	it("signs valid RS256 JWTs for both PKCS#1 and PKCS#8 RSA PEM keys", async () => {
		const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
		const pkcs1Pem = privateKey.export({ type: "pkcs1", format: "pem" }).toString();
		const pkcs8Pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
		const pubPem = publicKey.export({ type: "spki", format: "pem" }).toString();

		expect(pemToPkcs8Der(pkcs1Pem).byteLength).toBeGreaterThan(0);
		expect(pemToPkcs8Der(pkcs8Pem).byteLength).toBeGreaterThan(0);

		const now = 1_800_000_000;
		const jwt1 = await mintGitHubAppJwt("12345", pkcs1Pem, now);
		const claims1 = verifyJwt(jwt1, pubPem);
		expect(claims1).toEqual({ iss: "12345", iat: now - 60, exp: now + 540 });

		const jwt8 = await mintGitHubAppJwt("12345", pkcs8Pem, now);
		const claims8 = verifyJwt(jwt8, pubPem);
		expect(claims8.iss).toBe("12345");
	});

	it("caches installation token per org, batches repos via GraphQL, and creates/resolves missing_installation attention items", async () => {
		const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
		const pkcs1Pem = privateKey.export({ type: "pkcs1", format: "pem" }).toString();

		const db = createTestD1();
		const now = 1_800_000_000;
		const insertRepo = db.sqlite.prepare(
			`INSERT INTO latest_repo_state
       (machine_id, repo_key, snapshot_id, name, path, received_at, scanned_at, dirty_count, ahead_count, behind_count, default_behind_origin, worktree_count, stash_count, plan_file_count, has_error, state_json)
       VALUES ('colt-shine', ?, 's1', ?, '/tmp/r', ?, ?, 0, 0, 0, 0, 1, 0, 0, 0, '{}')`,
		);
		insertRepo.run("github.com/wellforce-brandon/repotracker", "repotracker", now, now);
		insertRepo.run(
			"github.com/boardpandas/supportforge-platform",
			"supportforge-platform",
			now,
			now,
		);

		const calls: string[] = [];
		let boardpandasInstalled = false;

		const mockFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
			const url = String(input);
			calls.push(url);
			if (url.includes("/app/installations?")) {
				const list = [{ id: 101, account: { login: "wellforce-brandon" } }];
				if (boardpandasInstalled) {
					list.push({ id: 202, account: { login: "BoardPandas" } });
				}
				return Response.json(list);
			}
			if (url.endsWith("/installations/101/access_tokens")) {
				return Response.json({ token: "ghs_wf", expires_at: "2026-12-19T00:00:00Z" });
			}
			if (url.endsWith("/installations/202/access_tokens")) {
				return Response.json({ token: "ghs_bp", expires_at: "2026-12-19T00:00:00Z" });
			}
			if (url === "https://api.github.com/graphql") {
				const auth = new Headers(init?.headers).get("Authorization");
				if (auth === "Bearer ghs_wf") {
					return Response.json({
						data: {
							r0: {
								pullRequests: {
									nodes: [
										{
											number: 10,
											title: "WF PR",
											isDraft: false,
											url: "https://github.com/wellforce-brandon/repotracker/pull/10",
											createdAt: "2026-12-10T00:00:00Z",
											updatedAt: "2026-12-11T00:00:00Z",
											author: { login: "wellforce-brandon" },
											reviewDecision: "APPROVED",
											reviewRequests: { totalCount: 0 },
											commits: { nodes: [{ commit: { statusCheckRollup: { state: "SUCCESS" } } }] },
										},
									],
								},
							},
						},
					});
				}
				return Response.json({
					data: {
						r0: {
							pullRequests: {
								nodes: [
									{
										number: 556,
										title: "BoardPandas PR",
										isDraft: false,
										url: "https://github.com/boardpandas/supportforge-platform/pull/556",
										createdAt: "2026-12-10T00:00:00Z",
										updatedAt: "2026-12-12T00:00:00Z",
										author: { login: "alice" },
										reviewDecision: "REVIEW_REQUIRED",
										reviewRequests: { totalCount: 1 },
										commits: { nodes: [{ commit: { statusCheckRollup: { state: "FAILURE" } } }] },
									},
								],
							},
						},
					},
				});
			}
			return new Response("Not Found", { status: 404 });
		};

		const env: Env = {
			DB: db,
			GITHUB_APP_ID: "999",
			GITHUB_APP_PRIVATE_KEY: pkcs1Pem,
		};

		// First run: BoardPandas missing installation -> attention item created
		const run1 = await syncGitHubPullRequests(env, now, mockFetch as typeof fetch);
		expect(run1.syncedRepos).toBe(1);
		expect(run1.openPrs).toBe(1);
		expect(run1.missingOwners).toEqual(["boardpandas"]);

		await recomputeAllAttention(db, now, 1800);
		const missingAtt = db.sqlite
			.prepare(
				"SELECT kind, resolved_at FROM attention_items WHERE item_key = 'github_sync_missing:boardpandas'",
			)
			.get() as { kind: string; resolved_at: number | null };
		expect(missingAtt.kind).toBe("github_sync_missing");
		expect(missingAtt.resolved_at).toBeNull();

		// Second run: BoardPandas installed -> both orgs synced, missing item resolves!
		boardpandasInstalled = true;
		calls.length = 0;
		const run2 = await syncGitHubPullRequests(env, now + 1800, mockFetch as typeof fetch);
		expect(run2.syncedRepos).toBe(2);
		expect(run2.openPrs).toBe(2);
		expect(run2.missingOwners).toEqual([]);
		expect(calls.filter((u) => u.endsWith("/access_tokens"))).toHaveLength(2);

		await recomputeAllAttention(db, now + 1800, 1800);
		const resolvedAtt = db.sqlite
			.prepare(
				"SELECT resolved_at FROM attention_items WHERE item_key = 'github_sync_missing:boardpandas'",
			)
			.get() as { resolved_at: number | null };
		expect(resolvedAtt.resolved_at).toBe(now + 1800);

		const prs = db.sqlite
			.prepare(
				"SELECT repo_key, pr_number, review_state, checks_state FROM pull_requests ORDER BY pr_number ASC",
			)
			.all() as Array<{
			repo_key: string;
			pr_number: number;
			review_state: string;
			checks_state: string;
		}>;
		expect(prs).toEqual([
			{
				repo_key: "github.com/wellforce-brandon/repotracker",
				pr_number: 10,
				review_state: "approved",
				checks_state: "success",
			},
			{
				repo_key: "github.com/boardpandas/supportforge-platform",
				pr_number: 556,
				review_state: "review_required",
				checks_state: "failure",
			},
		]);
	});
});
