# RepoTracker -- Desktop Repo Tracking Dashboard

## Context

This repository is currently a Claude Code bootstrap template with no application code. The goal is to build a lightweight, **user-agnostic** desktop dashboard that gives a single-pane-of-glass view of all a user's GitHub repositories and local git clones. The app is distributable with an installer -- any developer can install it, run through a first-time setup wizard, and start tracking their repos immediately.

The app should launch on demand (not run continuously), gather fresh data on startup, and allow on-demand rescans.

This plan is designed to feed directly into the `plan-repo` skill, which will finalize the tech stack.

---

## Core Requirements

1. **Desktop app** -- Tauri 2.x (lightweight, no Electron bloat, uses system WebView2), distributable with Windows installer
2. **User-agnostic** -- no hardcoded paths or accounts. Any developer can install and configure for their setup.
3. **First-run setup wizard** -- on first launch, guides the user through:
   - "Where are your repos stored?" -- add one or more local directories to scan (e.g., `C:\Github\`, `D:\Projects\`, `~/repos`)
   - GitHub authentication via `gh auth login` (OAuth device flow) or existing `gh` CLI auth detection
   - Optional: set display name / preferences
4. **Multi-directory scanning** -- scan multiple configured directories for `.git/` folders
5. **GitHub API integration** -- fetch all repos the user has access to (owned, org, collaborator)
6. **Per-repo display**: latest commit (local + remote), sync status (ahead/behind/matching/diverged), last worked on, dirty working tree indicator
7. **User metadata per repo**: editable notes, dev port(s), primary URL, category/tags
8. **Loading screen** on launch with progress ("Gathering latest data... 12/35 repos")
9. **Rescan button** for on-demand refresh without restarting the app
10. **Local data persistence** via SQLite in app data directory

---

## Infrastructure Override

The fixed infrastructure (Cloudflare Pages, Northflank, Better Auth, Postgres, Redis) does **not apply** to this project. This is a local desktop app with:
- No web hosting -- Tauri bundles its own webview
- No remote database -- SQLite stored locally
- No auth service -- GitHub auth handled by `gh` CLI (OAuth device flow), not a custom auth layer
- No backend server -- Rust code runs in-process via Tauri

The `plan-repo` skill should acknowledge the locked infrastructure but note it is not applicable here.

---

## First-Run Setup Wizard

On first launch (no existing config detected), the app presents a setup wizard:

### Step 1: Welcome
- "Welcome to RepoTracker" with brief description
- "Let's get you set up in under a minute"

### Step 2: Repo Directories
- "Where are your repos stored?"
- Native folder picker to add one or more directories
- Each added directory shows a preview count: "Found 35 repos in C:\Github\"
- Can add/remove directories. Minimum 1 required to proceed.
- Directories are validated (must exist, must contain at least one `.git/` subfolder -- warn if none found)

### Step 3: GitHub Authentication
- Check if `gh` CLI is installed and authenticated
  - **If authenticated**: "We detected GitHub CLI is logged in as `username`. Use this account?" with confirm/change options
  - **If gh installed but not authenticated**: Prompt to run `gh auth login` (OAuth device flow -- opens browser, user approves, done)
  - **If gh not installed**: Show install instructions + download link, or allow skipping GitHub integration (local-only mode)
- Skippable -- the app works in local-only mode without GitHub, just with reduced features (no remote commits, PRs, issues, CI status)

### Step 4: Done
- "You're all set! Scanning your repos now..."
- Transition to loading screen with progress

### Settings Screen (post-setup)
- All setup choices are editable later in a Settings panel
- Add/remove scan directories at any time
- Re-authenticate GitHub
- Change theme, view preferences, stale threshold

---

## 25 Feature Ideas

### Repo Health & Status
1. **Sync status badges** -- ahead/behind/diverged/synced with commit counts (e.g., "3 ahead, 1 behind")
2. **Stale repo detection** -- highlight repos with no commits in 30/60/90 days, configurable threshold
3. **Branch overview** -- show active branches per repo, highlight branches far behind main
4. **Dirty working tree indicator** -- flag repos with uncommitted changes (staged, unstaged, untracked)
5. **Merge conflict predictor** -- flag repos where pulling remote would likely conflict

### GitHub Integration
6. **Open PR count** -- badge per repo with quick-view of PR titles and authors
7. **Open issue count** -- badge with label filtering (bug, feature, etc.)
8. **GitHub Actions status** -- latest CI/CD run status (passing/failing/pending) per repo
9. **Dependabot/security alerts** -- surface count of open security advisories
10. **Recent contributors** -- show who else has been committing to shared repos

### Quick Actions
11. **Open in VS Code** -- one-click launch via `code <path>`
12. **Open in terminal** -- launch PowerShell or Git Bash at the repo path
13. **Open on GitHub** -- direct link to the repo's GitHub page
14. **Quick pull** -- one-click `git pull` for repos that are behind
15. **Copy clone URL** -- copy SSH or HTTPS URL to clipboard

### Organization & Search
16. **Category/tag system** -- user-defined tags with color coding (e.g., "work", "personal", "template", "archived")
17. **Full-text search** -- search across repo names, notes, tags, commit messages
18. **Sort and filter** -- sort by last activity, name, sync status, category; filter by tag/status/language
19. **Pinned repos** -- pin frequently-used repos to the top
20. **Archive view** -- hide inactive repos from main view without deleting metadata

### Data & Visibility
21. **Primary language badge** -- detect and display dominant language per repo (from GitHub API)
22. **README preview** -- expandable preview of each repo's README
23. **Dependency freshness check** -- flag repos with outdated major dependency versions
24. **Local port registry with conflict detection** -- show configured dev ports, detect if a port is already in use
25. **Export dashboard** -- export full repo list with metadata as CSV or JSON

### UX Enhancements (bonus)
26. **Keyboard navigation** -- vim-style keys (j/k navigate, Enter expand, / search)
27. **Compact vs detailed view toggle** -- dense table view vs card view
28. **Dark/light theme** -- system-aware with manual override
29. **System tray quick access** -- optional tray icon for quick repo lookup without full app launch

---

## High-Level Architecture

```
+---------------------------------------------------+
|                   Tauri Window                     |
|  +---------------------------------------------+  |
|  |           Frontend (Web UI)                  |  |
|  |   Framework: TBD by plan-repo                |  |
|  |   Styling: Tailwind CSS                      |  |
|  |   Bundler: Vite                              |  |
|  +---------------------------------------------+  |
|              Tauri invoke() / events               |
|  +---------------------------------------------+  |
|  |           Rust Backend (Tauri Core)          |  |
|  |  +----------+  +-----------+  +-----------+  |  |
|  |  | Git CLI  |  | GitHub    |  | SQLite    |  |  |
|  |  | Scanner  |  | API Client|  | (local)   |  |  |
|  |  +----------+  +-----------+  +-----------+  |  |
|  +---------------------------------------------+  |
+---------------------------------------------------+
```

### Backend (Rust / Tauri)
- **Git operations**: Spawn `git` CLI via `std::process::Command` -- user already has Git installed, handles auth/SSH/credentials transparently
- **GitHub API**: Spawn `gh api` commands -- already authenticated, no separate token management, returns JSON
- **SQLite**: `tauri-plugin-sql` for local persistence
- **Parallel scanning**: Tokio async for concurrent git/gh commands across repos

### Frontend (Webview)
- **Framework**: React or SolidJS (plan-repo decides)
- **Components**: shadcn/ui or similar (must work with plain Vite, no Next.js)
- **State**: Zustand or TanStack Query for scan result caching
- **Styling**: Tailwind CSS

### Data Storage
- SQLite in `%APPDATA%/RepoTracker/`
- Tables: Repository, ScanResult, UserMeta, Tag, RepoTag, ScanDirectory, AppConfig

---

## Core Data Model

### Repository
| Field | Type | Source |
|-------|------|--------|
| id | INTEGER PK | auto |
| name | TEXT | git/github |
| local_path | TEXT nullable | local scan |
| github_url | TEXT nullable | github API |
| clone_url | TEXT nullable | github API |
| default_branch | TEXT | git/github |
| primary_language | TEXT nullable | github API |
| description | TEXT nullable | github API |

### ScanResult
| Field | Type | Source |
|-------|------|--------|
| id | INTEGER PK | auto |
| repo_id | FK | repository |
| scanned_at | TEXT | auto |
| local_commit_hash | TEXT nullable | git log |
| local_commit_message | TEXT nullable | git log |
| local_commit_date | TEXT nullable | git log |
| remote_commit_hash | TEXT nullable | github/git |
| remote_commit_date | TEXT nullable | github/git |
| sync_status | TEXT | derived (ahead/behind/diverged/synced/local_only/remote_only) |
| ahead_count | INTEGER | git rev-list |
| behind_count | INTEGER | git rev-list |
| current_branch | TEXT nullable | git branch |
| has_uncommitted | BOOLEAN | git status |
| open_pr_count | INTEGER nullable | github API |
| open_issue_count | INTEGER nullable | github API |
| ci_status | TEXT nullable | github API |

### UserMeta
| Field | Type | Description |
|-------|------|-------------|
| repo_id | FK UNIQUE | one-to-one with repository |
| notes | TEXT | user-editable notes |
| dev_ports | TEXT | JSON array of port numbers |
| primary_url | TEXT nullable | production URL or access method |
| is_pinned | BOOLEAN | pinned to top |
| is_archived | BOOLEAN | hidden from main view |

### Tag + RepoTag (many-to-many)
| Field | Type |
|-------|------|
| Tag: id, name (UNIQUE), color (hex) | |
| RepoTag: repo_id FK, tag_id FK, composite PK | |

### ScanDirectory
| Field | Type | Description |
|-------|------|-------------|
| id | INTEGER PK | auto |
| path | TEXT UNIQUE | absolute path (e.g., `C:\Github\`) |
| label | TEXT nullable | user-friendly name (e.g., "Work repos") |
| enabled | BOOLEAN | can disable without removing |
| added_at | TEXT | when this directory was added |

### AppConfig (key-value)
Keys: `setup_complete` (bool), `gh_username` (detected), `theme`, `view_mode`, `stale_threshold_days`

---

## Scanning Flow

### First Launch (no config)
1. Show setup wizard (directory picker, GitHub auth)
2. Save config to SQLite
3. Transition to scanning flow below

### Subsequent Launches
1. Load config from SQLite -- check if setup is complete
2. Show loading screen with progress
3. **Parallel**: Scan all configured directories for `.git/` folders + Fetch GitHub repos via `gh api`
4. For each local repo (parallel): `git log -1`, `git status --porcelain`, `git rev-list` ahead/behind
5. Match local repos to GitHub repos by remote URL
6. Merge results: create/update Repository + ScanResult rows
7. Load UserMeta from SQLite (notes, tags, ports, URLs)
8. Render dashboard

### On-Demand Rescan
1. Show inline progress bar (not full loading screen)
2. Same parallel scan
3. Diff against previous results, update changed rows
4. Emit Tauri events for reactive UI updates

### Optimization
- Show cached data immediately on launch, scan in background, update UI as results arrive
- Selective single-repo rescan via right-click context menu
- 10-second timeout per git command to avoid hangs on slow remotes
- Error isolation: if one repo fails, continue scanning others, show warning badge

---

## Confirmed Decisions

- **Rust toolchain**: Required prerequisite (dev machine confirmed: rustup 1.28.2, rustc 1.94.0)
- **GitHub API auth**: `gh` CLI with OAuth device flow -- user-agnostic, no hardcoded tokens
- **Scan directories**: User-configurable, multiple directories supported, set during first-run wizard
- **GitHub API approach**: Spawn `gh api` commands from Rust (leverages `gh` CLI auth, no separate token management)
- **Distributable**: Windows installer via Tauri NSIS/WiX, user-agnostic design

## Decisions for plan-repo

The `plan-repo` skill needs to research and decide:

| Decision | Options | Notes |
|----------|---------|-------|
| Frontend framework | React vs SolidJS vs Svelte | Must work with Vite + Tauri, no SSR needed. User wants plan-repo to decide. |
| UI component library | shadcn/ui, Mantine, Radix | Must work without Next.js |
| State management | Zustand, Jotai, TanStack Query | For caching and reactivity |
| SQLite access | tauri-plugin-sql vs rusqlite | Plugin is simpler, direct gives more control |
| Package manager | pnpm vs bun | Both fast, disk-efficient |
| Linter/formatter | Biome vs ESLint+Prettier | Biome is single-tool, faster |
| Tauri version | 2.x stable | Required for latest plugin support |

---

## Development Phases

### Phase 1 -- Foundation
- Scaffold Tauri 2.x project with chosen frontend framework
- Set up SQLite with migrations for all tables (including ScanDirectory)
- First-run setup wizard: directory picker, GitHub auth detection, config persistence
- Implement local git scanning across multiple configured directories (Rust commands)
- Basic UI: setup wizard, loading screen, repo list with names and sync status
- Quick actions: Open in VS Code, Open in terminal

### Phase 2 -- Core
- GitHub API integration: fetch repos, PRs, issues, CI status
- Match local repos to GitHub repos by remote URL
- Full scan result display with all fields
- User metadata editing: notes, tags, ports, URLs
- Search, sort, and filter
- Rescan button with progress

### Phase 3 -- Polish
- Keyboard navigation
- Compact/detailed view toggle
- Dark/light theme
- Cached results on launch (show stale data while scanning)
- Export functionality
- Error handling edge cases (offline, missing repos, auth failures)

### Phase 4 -- Ship
- App icon and branding
- Windows installer (Tauri NSIS/WiX)
- README with screenshots
- Settings persistence and migration

---

## Known Gotchas (from LL-G)

- **Tauri requires system Rust**: `rustup` + stable toolchain must be installed. npm packages alone won't work.
- **Tauri migration timing**: Migrations run before seedData(). Seed after migration completes.
- **TypeScript `as` assertions**: Use type guards for data from `invoke()` calls. Rust-to-JS bridge can produce unexpected shapes.
- **Date parsing**: Git dates and GitHub API dates use different formats. Normalize to ISO 8601 on the Rust side, display with user's locale.
- **Git command timeouts**: `git fetch` on large repos can hang. Set 10-second timeout per command.
- **GitHub API pagination**: Repos endpoint paginates at 100. Must loop with `page` param for users with 100+ accessible repos.
- **gh CLI not guaranteed**: Other users may not have `gh` installed. The setup wizard must detect this and either guide installation or allow local-only mode gracefully.
- **gh auth scopes**: `gh auth login` default scopes may not include `read:org`. The setup wizard should request appropriate scopes or document requirements.

---

## Lessons Learned / Gotchas
(To be populated after implementation -- route discoveries to LL-G via `/add-lesson`)
