# CLI Tools Reference

Claude Code reads this file to know which CLI tools are available and how to use them. When a command fails because a tool is missing, check this file for the install command and offer to install it.

## How This File Works

- **init-repo** and **plan-repo** populate this file based on the detected/chosen stack.
- Each tool entry includes: install command, version check, and common usage.
- Claude Code should check `<tool> --version` before assuming a tool is available.
- If a tool is missing and needed, ask the user before installing.

## Important: Local Desktop App

RepoTracker is a Tauri desktop app. There is no Docker, no remote database, no cloud backend in development. Everything runs locally. SQLite is embedded via Tauri's SQL plugin.

## Core Tools

### Rust / Cargo
- **Check:** `rustc --version && cargo --version`
- **Install:** https://rustup.rs (`curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`)
- **Usage:**
  - `rustup update` -- update Rust toolchain
  - `cargo build` -- build Rust code (Tauri handles this via `tauri build`)
  - `cargo check` -- fast type-check without building
  - `cargo clippy` -- Rust linter
  - `rustfmt` -- Rust formatter (included with rustup)

### Node.js / npm
- **Check:** `node --version && npm --version`
- **Install:** https://nodejs.org or `nvm install --lts`
- **Usage:** Required for pnpm and frontend tooling. Do not use npm directly -- use pnpm.

### pnpm (Package Manager)
- **Check:** `pnpm --version`
- **Install:** `npm i -g pnpm`
- **Usage:**
  - `pnpm install` -- install dependencies
  - `pnpm add <pkg>` -- add dependency
  - `pnpm add -D <pkg>` -- add dev dependency
  - `pnpm remove <pkg>` -- remove dependency
  - `pnpm run <script>` -- run package.json script
  - `pnpm dlx <command>` -- run one-off command (like npx)

### Tauri CLI v2
- **Check:** `pnpm tauri --version`
- **Install:** `pnpm add -D @tauri-apps/cli@next`
- **Usage:**
  - `pnpm tauri dev` -- start dev mode (Vite devserver + Rust watcher, hot-reload)
  - `pnpm tauri build` -- production build (creates Windows NSIS installer)
  - `pnpm tauri icon <path>` -- generate app icons from source image
  - `pnpm tauri signer generate` -- generate key pair for update signing
  - `pnpm tauri info` -- show environment info for debugging

### Git
- **Check:** `git --version`
- **Usage:** Version control. Always available. RepoTracker also spawns git commands to scan repos.

### gh CLI (GitHub CLI)
- **Check:** `gh --version`
- **Install:** https://cli.github.com or `winget install GitHub.cli`
- **Usage:**
  - `gh auth status` -- check authentication status
  - `gh auth login` -- authenticate (OAuth device flow)
  - `gh api <endpoint>` -- call GitHub API (used by RepoTracker for repo data)
  - `gh release create <tag>` -- create a release (CI/CD uses this)

## Frontend Tools

### Vite (Bundler)
- **Check:** `pnpm dlx vite --version`
- **Install:** Included as dependency. `pnpm add -D vite`
- **Usage:** Managed by Tauri CLI. `pnpm tauri dev` starts Vite automatically.

### Biome (Linter + Formatter)
- **Check:** `pnpm dlx biome --version`
- **Install:** `pnpm add -D @biomejs/biome`
- **Usage:**
  - `pnpm biome check .` -- lint and format check
  - `pnpm biome check --write .` -- lint and auto-fix + format
  - `pnpm biome format --write .` -- format only
  - `pnpm biome lint .` -- lint only
  - Configure via `biome.json` in project root

### Vitest (Test Runner)
- **Check:** `pnpm dlx vitest --version`
- **Install:** `pnpm add -D vitest`
- **Usage:**
  - `pnpm vitest` -- run tests in watch mode
  - `pnpm vitest run` -- run tests once
  - `pnpm vitest run --coverage` -- run with coverage
  - Tauri IPC mocking: use `@tauri-apps/api/mocks` with `mockIPC()`

### TypeScript
- **Check:** `pnpm dlx tsc --version`
- **Install:** `pnpm add -D typescript`
- **Usage:**
  - `pnpm tsc --noEmit` -- type-check without emitting (Vite handles compilation)

## Database Tools

### Drizzle Kit (ORM Migrations)
- **Check:** `pnpm dlx drizzle-kit --version`
- **Install:** `pnpm add -D drizzle-kit`
- **Usage:**
  - `pnpm drizzle-kit generate` -- generate SQL migration files from schema changes
  - `pnpm drizzle-kit push` -- push schema directly (dev only, no migration files)
  - `pnpm drizzle-kit studio` -- open Drizzle Studio (visual database browser)
  - Migrations are executed by tauri-plugin-sql at app startup, not by drizzle-kit

## shadcn/ui CLI

- **Check:** N/A (run via pnpm dlx)
- **Usage:**
  - `pnpm dlx shadcn@latest init` -- initialize shadcn/ui in project
  - `pnpm dlx shadcn@latest add <component>` -- add a component (e.g., button, dialog, table)
  - Components are copied into `src/components/ui/` -- you own the code

## Available MCP Servers

Claude Code has access to the following MCP (Model Context Protocol) servers. These provide direct integration with external services without needing CLI tools.

### Cloudflare MCPs

| MCP Server | Purpose |
|------------|---------|
| **cloudflare-observability** | Query Worker logs, inspect structured log payloads, list Workers |
| **cloudflare-workers-builds** | View and debug Workers Builds CI/CD (list builds, get build logs) |
| **cloudflare-workers-bindings** | Manage KV, R2, D1, Hyperdrive bindings; read Worker code |
| **cloudflare-containers** | Sandboxed Ubuntu container for running commands, reading/writing files |
| **cloudflare-radar** | Global internet insights: traffic, attacks, rankings, BGP, URL scanning |
| **cloudflare-docs** | Search Cloudflare documentation, Pages-to-Workers migration guides |
| **cloudflare-api** | Execute and search raw Cloudflare API endpoints |
| **cloudflare-graphql** | Query Cloudflare's GraphQL analytics API, explore schema |
| **cloudflare-dns-analytics** | DNS analytics reports, zone and account DNS settings |
| **cloudflare-audit-logs** | Query account audit logs |
| **cloudflare-logpush** | Manage Logpush jobs by account |
| **cloudflare-browser** | Fetch URL content as HTML, Markdown, or screenshot |
| **cloudflare-ai-gateway** | Inspect AI Gateway logs (request/response bodies) |
| **cloudflare-ai-search** | Search using Cloudflare AI Search / RAG |
| **cloudflare-casb** | Query CASB integrations, assets, and categories |
| **cloudflare-dex** | Digital Experience monitoring: fleet status, HTTP/traceroute tests, WARP diagnostics |
| **cloudflare-agents-sdk-docs** | Search Cloudflare Agents SDK documentation |

### GitHub MCP

| MCP Server | Purpose |
|------------|---------|
| **github** | Full GitHub integration: repos, issues, PRs, branches, commits, code search, releases, reviews |

### Communication & Productivity MCPs

| MCP Server | Purpose |
|------------|---------|
| **claude_ai_Slack** | Read/search channels, send messages, create canvases, search users |
| **claude_ai_Gmail** | Search/read emails, create drafts, get profile |
| **claude_ai_Google_Calendar** | List/create/update events, find free time, RSVP |
| **claude_ai_Notion** | Search/create/update pages and databases, query views, manage comments |

### Notion MCP (Direct)

| MCP Server | Purpose |
|------------|---------|
| **notion** | Direct Notion API: search, create/update pages, query databases, manage comments |

### Infrastructure MCPs

| MCP Server | Purpose |
|------------|---------|
| **northflank** | Full Northflank management: projects, services, addons (Postgres, Redis), jobs, secrets, volumes, domains, templates, builds, metrics |
| **railway** | Railway platform: projects, services, deployments, variables, logs, domains |
| **doppler** | Secrets management: projects, configs, secrets, environments, integrations, service accounts |

### Browser Automation MCP

| MCP Server | Purpose |
|------------|---------|
| **claude-in-chrome** | Chrome browser automation: navigate, click, type, read pages, take screenshots, record GIFs, execute JS |

### IT Management MCPs

| MCP Server | Purpose |
|------------|---------|
| **ninjaone** | RMM/endpoint management: devices, organizations, tickets, patches, scripts, alerts |
| **zendesk** | Help desk: tickets, users, organizations, triggers, automations, macros, views |
