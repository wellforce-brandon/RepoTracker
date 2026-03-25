# RepoTracker

Desktop dashboard for tracking GitHub repos and local git clones. Built with Tauri 2.x -- lightweight, fast, and distributable with a Windows installer.

## What It Does

RepoTracker gives you a single-pane-of-glass view of all your repositories. Launch it, scan your directories, and see sync status, open PRs, CI results, and more -- all in one place.

- **Multi-directory scanning** -- track repos across multiple folders
- **Sync status** -- ahead/behind/diverged/synced with commit counts
- **GitHub integration** -- PRs, issues, CI status, security alerts
- **User metadata** -- notes, tags, dev ports, primary URLs per repo
- **Quick actions** -- open in VS Code, terminal, or GitHub with one click
- **Auto-updates** -- checks for updates on launch via GitHub Releases
- **First-run wizard** -- guided setup for scan directories and GitHub auth

## Tech Stack

| Layer | Choice |
|-------|--------|
| Desktop framework | Tauri 2.x |
| Language | TypeScript (frontend) + Rust (backend) |
| Frontend | React 19 + Vite 6 |
| UI library | shadcn/ui |
| Styling | Tailwind CSS v4 |
| Icons | Tabler Icons |
| Data tables | TanStack Table v8 |
| Database | SQLite (local, via tauri-plugin-sql) |
| ORM | Drizzle ORM (sqlite-proxy bridge) |
| Package manager | pnpm |
| Linter/Formatter | Biome |
| Test runner | Vitest |

## Architecture

```
+---------------------------------------------------+
|                   Tauri Window                     |
|  +---------------------------------------------+  |
|  |           React Frontend (Vite)              |  |
|  |   shadcn/ui + Tailwind CSS v4 + TanStack     |  |
|  +---------------------------------------------+  |
|              Tauri invoke() / events               |
|  +---------------------------------------------+  |
|  |           Rust Backend (Tauri Core)          |  |
|  |  +----------+  +-----------+  +-----------+ |  |
|  |  | Git CLI  |  | gh CLI    |  | SQLite    | |  |
|  |  | Scanner  |  | (GitHub)  |  | (local)   | |  |
|  |  +----------+  +-----------+  +-----------+ |  |
|  +---------------------------------------------+  |
+---------------------------------------------------+

App Launch Flow:
  1. Check for updates (GitHub Releases)
  2. First-run check (setup wizard if needed)
  3. Load cached data, start background scan
  4. Render dashboard with live results
```

## Prerequisites

| Tool | Check | Install |
|------|-------|---------|
| Rust | `rustc --version` | https://rustup.rs |
| Node.js 20+ | `node --version` | https://nodejs.org |
| pnpm | `pnpm --version` | `npm i -g pnpm` |
| Git | `git --version` | https://git-scm.com |
| gh CLI | `gh --version` | https://cli.github.com (optional, enables GitHub features) |

## Getting Started

```bash
# Clone the repo
git clone https://github.com/your-org/repo-tracker.git
cd repo-tracker

# Install frontend dependencies
pnpm install

# Run in development mode (starts Vite devserver + Tauri)
pnpm tauri dev

# Build for production (creates Windows installer)
pnpm tauri build
```

## Project Structure

```
repo-tracker/
├── .claude/                    # Claude Code configuration
├── .github/
│   └── workflows/
│       └── release.yml         # Auto-build + publish to GitHub Releases
├── src/                        # React frontend
│   ├── components/
│   │   ├── ui/                 # shadcn/ui components
│   │   ├── layout/             # Shell, Sidebar, Header
│   │   ├── wizard/             # First-run setup wizard
│   │   ├── dashboard/          # Repo list, status badges, filters
│   │   └── settings/           # Settings panel, update checker
│   ├── hooks/                  # Custom React hooks
│   ├── lib/                    # Utilities, Tauri invoke wrappers, Drizzle bridge
│   ├── db/                     # Drizzle schema and migrations
│   ├── styles/                 # Tailwind entry, global styles
│   ├── App.tsx
│   └── main.tsx
├── src-tauri/                  # Rust backend
│   ├── src/
│   │   ├── main.rs             # Tauri entry point
│   │   ├── commands/           # Tauri invoke commands (scan, git, github)
│   │   ├── db/                 # SQLite setup, migrations
│   │   └── lib.rs
│   ├── Cargo.toml
│   ├── tauri.conf.json         # Tauri config (window, plugins, permissions)
│   └── icons/
├── tasks/                      # Plan files
├── CHANGELOG.md
├── CLAUDE.md
├── package.json
├── biome.json
├── tsconfig.json
├── vite.config.ts
└── README.md
```

## GitHub Auth

RepoTracker uses the `gh` CLI for GitHub authentication -- no tokens to manage manually.

```bash
# Check if already authenticated
gh auth status

# Log in (opens browser for OAuth)
gh auth login
```

The app detects `gh` CLI on startup. If not installed or not authenticated, GitHub features are disabled and the app works in local-only mode.

## Development Phases

### Phase 1: Foundation
- Scaffold Tauri 2.x + React + Vite project
- SQLite schema and migrations (repos, scan results, user metadata, tags, config)
- First-run setup wizard (directory picker, GitHub auth detection)
- Local git scanning across configured directories
- Basic dashboard: repo list with sync status
- Auto-updater integration (check on launch, prompt before scanning)

### Phase 2: Core
- GitHub API integration (PRs, issues, CI status)
- Match local repos to GitHub repos by remote URL
- Full scan result display with all fields
- User metadata editing (notes, tags, ports, URLs)
- Search, sort, filter, pin, archive
- On-demand rescan with progress

### Phase 3: Polish
- Keyboard navigation (vim-style)
- Compact/detailed view toggle
- Dark/light theme (default dark, OS-aware)
- Cached results on launch (show stale data while scanning)
- Export (CSV/JSON)
- Error handling edge cases (offline, missing repos, auth failures)

### Phase 4: Ship
- App icon and branding
- Windows NSIS installer via Tauri
- GitHub Actions CI/CD (auto-build on push, publish to Releases)
- README with screenshots
- Settings persistence and migration

## Build & Distribution

### Local Build

```bash
pnpm tauri build
```

Produces a Windows NSIS installer in `src-tauri/target/release/bundle/nsis/`.

### Auto-Release (CI/CD)

On push to `main`, if app code changed (`src/`, `src-tauri/`, `package.json`, `tauri.conf.json`), GitHub Actions automatically:
1. Builds the Windows installer
2. Creates a GitHub Release with the version from `package.json`
3. Uploads the installer as a release asset

### Auto-Updates

The app uses `tauri-plugin-updater` to check GitHub Releases on launch. If a newer version is found, the user is prompted to update before scanning begins.

## License

MIT
