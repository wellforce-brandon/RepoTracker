#!/usr/bin/env node
/**
 * RepoTracker Worker First-Time Setup & Bootstrap Helper
 *
 * Guides a new user through:
 *   1. Verifying Cloudflare login (`wrangler whoami`)
 *   2. Creating `worker/wrangler.toml` from `worker/wrangler.toml.example`
 *   3. Creating a D1 database (or reusing an existing database_id)
 *   4. Applying remote D1 migrations
 *   5. Deploying the Worker
 *   6. Minting a one-time pairing code (`RT-XXXX-XXXX-XXXX`) directly in D1
 *      (the first machine to redeem it automatically becomes an admin)
 *
 * Usage:
 *   pnpm --dir worker run setup                 # Dry-run plan + check prerequisites
 *   pnpm --dir worker run setup -- --apply      # Execute setup end-to-end
 *   pnpm --dir worker run setup -- --code-only  # Mint a fresh pairing code on an already-deployed Worker
 */

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKER_DIR = path.resolve(__dirname, "..", "worker");
const WRANGLER_TOML = path.join(WORKER_DIR, "wrangler.toml");
const WRANGLER_EXAMPLE = path.join(WORKER_DIR, "wrangler.toml.example");
const PAIRING_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const args = new Set(process.argv.slice(2));
const apply = args.has("--apply");
const codeOnly = args.has("--code-only");
const dbNameFlagIndex = process.argv.indexOf("--db-name");
const dbName =
	dbNameFlagIndex >= 0 && process.argv[dbNameFlagIndex + 1]
		? process.argv[dbNameFlagIndex + 1]
		: "repotracker";

function runWrangler(wranglerArgs, { capture = false } = {}) {
	const cmd = process.platform === "win32" ? "npx.cmd" : "npx";
	const opts = {
		cwd: WORKER_DIR,
		encoding: "utf8",
		shell: process.platform === "win32",
		stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
	};
	return execFileSync(cmd, ["wrangler", ...wranglerArgs], opts);
}

function generatePairingCode() {
	const bytes = crypto.randomBytes(12);
	let raw = "";
	for (const b of bytes) {
		raw += PAIRING_ALPHABET.charAt(b & 31);
	}
	const code = `RT-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
	const codeHint = `RT-${raw.slice(0, 2)}**`;
	const normalized = code.replace(/[^A-Z0-9]/g, "");
	const codeHash = crypto.createHash("sha256").update(normalized).digest("hex");
	const codeId = `pair_${crypto.randomBytes(4).toString("hex")}`;
	return { code, codeHint, codeHash, codeId };
}

function readDatabaseId(tomlText) {
	const match = /database_id\s*=\s*"([^"]+)"/.exec(tomlText);
	if (!match?.[1]) return null;
	const id = match[1].trim();
	if (!id || id === "REPLACE_WITH_YOUR_D1_DATABASE_ID") return null;
	return id;
}

function readDatabaseName(tomlText) {
	const match = /database_name\s*=\s*"([^"]+)"/.exec(tomlText);
	return match?.[1]?.trim() || dbName;
}

function mintPairingCodeInD1(targetDbName, expiresMinutes = 60) {
	const { code, codeHint, codeHash, codeId } = generatePairingCode();
	const nowSecs = Math.floor(Date.now() / 1000);
	const expiresAt = nowSecs + expiresMinutes * 60;

	const sql = [
		"INSERT INTO pairing_codes",
		"(code_id, code_hash, code_hint, suggested_machine_id, suggested_display_name, created_by, created_at, expires_at)",
		`VALUES ('${codeId}', '${codeHash}', '${codeHint}', NULL, NULL, 'bootstrap', ${nowSecs}, ${expiresAt});`,
	].join(" ");

	runWrangler(["d1", "execute", targetDbName, "--remote", "--command", sql]);
	return { code, codeId, expiresMinutes };
}

function main() {
	console.log("RepoTracker Cloudflare Worker Setup");
	console.log("-----------------------------------");

	if (!fs.existsSync(WRANGLER_EXAMPLE)) {
		console.error(`Missing template: ${WRANGLER_EXAMPLE}`);
		process.exit(1);
	}

	const hasConfig = fs.existsSync(WRANGLER_TOML);
	const currentToml = hasConfig ? fs.readFileSync(WRANGLER_TOML, "utf8") : null;
	const existingDbId = currentToml ? readDatabaseId(currentToml) : null;
	const activeDbName = currentToml ? readDatabaseName(currentToml) : dbName;

	console.log(`Worker dir     : ${WORKER_DIR}`);
	console.log(`wrangler.toml  : ${hasConfig ? "present" : "will copy from wrangler.toml.example"}`);
	console.log(
		`D1 database    : ${activeDbName} (${existingDbId ? `id ${existingDbId}` : "will create"})`,
	);

	if (codeOnly) {
		if (!hasConfig || !existingDbId) {
			console.error(
				"worker/wrangler.toml with a valid database_id is required for --code-only. Run with --apply first.",
			);
			process.exit(1);
		}
		console.log("\nMinting one-time pairing code in remote D1...");
		const minted = mintPairingCodeInD1(activeDbName, 60);
		console.log("\nPairing code created (valid for 60 minutes):");
		console.log(`  Code: ${minted.code}`);
		console.log(
			"\nPaste this code + your Worker URL into RepoTracker Desktop (Setup Wizard or Settings -> Worker) or run:",
		);
		console.log(`  repotracker pair https://<your-worker>.workers.dev ${minted.code}`);
		return;
	}

	if (!apply) {
		console.log("\nDry-run mode (no Cloudflare changes made). Planned steps:");
		console.log("  1. Verify Cloudflare auth (`wrangler whoami`)");
		console.log("  2. Ensure `worker/wrangler.toml` exists from `wrangler.toml.example`");
		console.log(
			existingDbId
				? `  3. Reuse existing D1 database (${existingDbId})`
				: `  3. Create D1 database '${activeDbName}' and write database_id to worker/wrangler.toml`,
		);
		console.log(`  4. Apply remote D1 migrations ('${activeDbName}')`);
		console.log("  5. Deploy Worker (`wrangler deploy`)");
		console.log(
			"  6. Mint a 60-minute initial pairing code in D1 (first paired machine becomes admin)",
		);
		console.log("\nRe-run with --apply to execute:");
		console.log("  pnpm --dir worker run setup -- --apply");
		return;
	}

	console.log("\n[1/6] Checking Cloudflare authentication...");
	runWrangler(["whoami"]);

	console.log("\n[2/6] Preparing worker/wrangler.toml...");
	if (!fs.existsSync(WRANGLER_TOML)) {
		fs.copyFileSync(WRANGLER_EXAMPLE, WRANGLER_TOML);
		console.log("Created worker/wrangler.toml from wrangler.toml.example");
	}
	let toml = fs.readFileSync(WRANGLER_TOML, "utf8");
	let dbId = readDatabaseId(toml);

	console.log("\n[3/6] Ensuring D1 database exists...");
	if (!dbId) {
		const out = runWrangler(["d1", "create", activeDbName], { capture: true });
		console.log(out);
		const idMatch = /database_id\s*=\s*"([0-9a-f-]+)"/i.exec(out);
		if (!idMatch?.[1]) {
			console.error(
				"Could not parse database_id from `wrangler d1 create` output. Paste it into worker/wrangler.toml and re-run.",
			);
			process.exit(1);
		}
		dbId = idMatch[1];
		toml = toml.replace(/database_id\s*=\s*"[^"]*"/, `database_id = "${dbId}"`);
		fs.writeFileSync(WRANGLER_TOML, toml, "utf8");
		console.log(`Updated worker/wrangler.toml with database_id = "${dbId}"`);
	} else {
		console.log(`Using existing database_id = "${dbId}"`);
	}

	console.log("\n[4/6] Applying remote D1 migrations...");
	runWrangler(["d1", "migrations", "apply", activeDbName, "--remote"]);

	console.log("\n[5/6] Deploying Cloudflare Worker...");
	const deployOut = runWrangler(["deploy"], { capture: true });
	console.log(deployOut);
	const urlMatch = /https:\/\/[^\s]+\.workers\.dev/i.exec(deployOut);
	const workerUrl = urlMatch?.[0] ?? "https://<your-worker>.workers.dev";

	console.log("\n[6/6] Minting initial admin pairing code...");
	const minted = mintPairingCodeInD1(activeDbName, 60);

	console.log("\n========================================================");
	console.log("RepoTracker Worker is live!");
	console.log(`  Worker URL   : ${workerUrl}`);
	console.log(`  Pairing Code : ${minted.code} (valid for ${minted.expiresMinutes} minutes)`);
	console.log("========================================================");
	console.log("\nNext steps:");
	console.log(
		"  1. Open RepoTracker Desktop -> Setup Wizard (or Settings -> Worker) -> Pair with Code",
	);
	console.log(`     or run: repotracker pair ${workerUrl} ${minted.code}`);
	console.log("  2. The first machine paired automatically gets admin rights.");
	console.log("  3. Pair additional machines from the Machines tab -> Add Machine.");
}

main();
