# Self-Hosting RepoTracker (Multi-Machine Sync & MCP)

RepoTracker's desktop app works out of the box in **Local Only** mode with zero cloud setup. When you want cross-machine comparison, remote pull-safety jobs, GitHub PR radar, or a Streamable HTTP MCP endpoint (`/mcp`) for Claude / AI coding agents, deploy your own Cloudflare Worker + D1 database on Cloudflare's free tier.

## 1. Prerequisites

- [Node.js 22+](https://nodejs.org/) and [pnpm 10+](https://pnpm.io/)
- A free [Cloudflare](https://dash.cloudflare.com/) account
- Wrangler CLI authentication:
  ```bash
  npx wrangler login
  npx wrangler whoami
  ```

## 2. One-Command Worker Bootstrap

Clone the repository and install worker dependencies:

```bash
git clone https://github.com/wellforce-brandon/RepoTracker.git
cd RepoTracker
pnpm --dir worker install
```

Preview the setup plan (dry run, makes no changes):

```bash
pnpm --dir worker run setup
```

Execute the setup end-to-end:

```bash
pnpm --dir worker run setup -- --apply
```

This script automatically:
1. Copies `worker/wrangler.toml.example` to `worker/wrangler.toml` (gitignored so your personal Cloudflare IDs stay local).
2. Creates a D1 database (`repotracker`) and writes its `database_id` into `worker/wrangler.toml`.
3. Applies all D1 SQL migrations remotely.
4. Deploys the Cloudflare Worker.
5. Mints a 60-minute one-time pairing code (`RT-XXXX-XXXX-XXXX`) directly in D1 and prints your Worker URL + pairing code.

> **Automatic Admin Bootstrap**: The very first machine that redeems a pairing code on a fresh D1 database automatically receives the `admin` role. Subsequent machines default to `member`.

If your initial pairing code expires before you use it, mint a fresh one anytime:

```bash
pnpm --dir worker run setup -- --code-only
```

## 3. Pair Your First Machine

- **Desktop App**: Open the Setup Wizard (or **Settings -> Worker & Privacy -> Pair with Code**) and paste your Worker URL + pairing code.
- **Headless CLI** (Windows, Linux, or macOS): Download the prebuilt `repotracker` binary from GitHub Releases (or build with `cargo build --release -p repotracker-cli`) and run:
  ```bash
  repotracker pair https://<your-worker>.workers.dev RT-XXXX-XXXX-XXXX
  repotracker config add-root /path/to/your/repos
  repotracker scan --push
  ```

## 4. Add Additional Machines

From the Desktop App (**Machines -> Add Machine**) or via CLI (`repotracker machines pair-code`), generate a one-time `RT-XXXX-XXXX-XXXX` pairing code and redeem it on your other laptops or Linux servers.

### Background Scanning
- **Windows**: Run `.\scripts\install-windows-task.ps1` (dry run) then `.\scripts\install-windows-task.ps1 -Apply` to install a silent, user-scoped Task Scheduler job running `scan --push` every 30 minutes (prefers the windowless `repotrackerw.exe` binary and falls back to `conhost.exe --headless` if only `repotracker.exe` is present).
- **Linux**: Copy `scripts/systemd/repotracker-scan.service` and `scripts/systemd/repotracker-scan.timer` into `~/.config/systemd/user/`, then run:
  ```bash
  systemctl --user daemon-reload
  systemctl --user enable --now repotracker-scan.timer
  ```
- **Remote Job Agent (optional)**: On machines where you want to accept remote `pull_safe` / `rescan` jobs, enable `allow_remote_actions` in Settings (desktop app) or run `repotracker agent run --interval-secs 30` (CLI).

## 5. Connect AI Agents via MCP (`/mcp`)

1. In RepoTracker Desktop, go to **Settings -> MCP Tokens** and create a scoped D1 token (`read` for read-only radar/inspection, or `write` if you want agents to trigger remote jobs or tag plans).
2. Point your MCP client (Claude Code, T3 Code, Cursor, etc.) at:
   - **URL**: `https://<your-worker>.workers.dev/mcp`
   - **Header**: `Authorization: Bearer <your-rtm-token>`
3. Optional: Copy the workflow guides in `skills/` into your agent's skills directory.

## 6. Optional: GitHub PR Sync on the Worker Cron

The Worker runs a 30-minute cron (`*/30 * * * *`) to check open/merged PRs and update attention items. Configure either:
- **GitHub App (recommended for orgs + personal repos)**: Set `GITHUB_APP_ID` and `GITHUB_APP_PRIVATE_KEY` via `npx wrangler secret put` inside `worker/`.
- **Personal Access Token (simpler)**: Set `GITHUB_TOKEN` (fine-grained read-only pull requests permission) via `npx wrangler secret put GITHUB_TOKEN` inside `worker/`.

## 7. Forking & Self-Publishing Desktop Releases

If you fork RepoTracker and want your own signed Windows desktop installers with in-place auto-updates:

1. Generate a Tauri minisign keypair:
   ```bash
   pnpm tauri signer generate -w ~/.tauri/repotracker.key
   ```
2. Replace `plugins.updater.pubkey` and `plugins.updater.endpoints` in `src-tauri/tauri.conf.json` with your public key and `https://github.com/<your-org>/<your-repo>/releases/latest/download/latest.json`.
3. Add `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` as GitHub Actions repository secrets.
4. Push to `main` (or update `version` in `src-tauri/tauri.conf.json`) to trigger `.github/workflows/release.yml`, which builds both the signed Windows NSIS installer and cross-platform CLI archives.
