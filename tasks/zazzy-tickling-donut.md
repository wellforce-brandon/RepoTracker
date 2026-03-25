# Plan: RepoTracker -- plan-repo Output Generation

## Context

The user approved the tech stack recommendation for RepoTracker, a Tauri 2.x desktop dashboard for tracking GitHub repos and local git clones. This plan covers generating all plan-repo deliverables: README, design guardrails, tools reference, CLAUDE.md updates, memory updates, and the saved plan. The user also added three new requirements during approval.

## Approved Stack

| Layer | Choice | Version |
|-------|--------|---------|
| Desktop framework | Tauri | 2.x |
| Language | TypeScript + Rust | TS 5.x, Rust stable |
| Frontend framework | React | 19.x |
| Bundler | Vite | 6.x |
| UI library | shadcn/ui | latest |
| Styling | Tailwind CSS | v4 |
| Icons | Tabler Icons | 3.x |
| Data tables | TanStack Table | v8 |
| Database | SQLite via plugin-sql | -- |
| ORM | Drizzle (sqlite-proxy) | latest |
| Package manager | pnpm | 9.x |
| Linter/Formatter | Biome | 1.x |
| Test runner | Vitest | 3.x |

## Additional Requirements (from user during approval)

### 1. LLG and BP fully baked in
- CLAUDE.md must reference RULE 1 (LL-G) and RULE 3 (BP) explicitly for this project's tech stack (Tauri, React, TypeScript, Rust, SQLite)
- Memory should be updated to reflect the approved stack

### 2. Auto-update on launch
- Settings panel includes a "Check for updates" toggle
- On launch, BEFORE any repo scanning: check for updates via Tauri updater plugin
- If update found: prompt user "Update available (vX.Y.Z). Update now?" with Yes/Later
- If Yes: download + install + restart
- If Later: proceed to scanning normally
- Update check always runs before the scanning flow (not parallel)

### 3. CI/CD: Auto-build on push
- GitHub Actions workflow: on push to main, if app code changed (not just data/docs), build Windows installer and publish to GitHub Releases
- Path filter: trigger on changes to `src-tauri/`, `src/`, `package.json`, `tauri.conf.json` -- skip docs-only or data-only changes
- Uses `tauri-apps/tauri-action` for cross-platform build
- Publishes installer (.msi or .exe) as GitHub Release asset
- This ties into the auto-updater: the app checks GitHub Releases for newer versions

---

## Deliverables

### 1. Update README.md
- Replace bootstrap template README with RepoTracker-specific content
- Project name, description, tech stack table
- Architecture diagram (Tauri window with React frontend + Rust backend + SQLite)
- Prerequisites (Rust, Node.js, pnpm, gh CLI)
- Getting started (clone, install, dev, build)
- Planned project structure based on Tauri + React conventions
- Environment: no env vars needed (local app), but document gh CLI auth
- Development phases (from existing spec)
- Build & distribution section (Tauri build, NSIS installer, auto-updater via GitHub Releases)

### 2. Update package.json
- Change name from `claude-code-bootstrap` to `repo-tracker`
- Keep version at current (will bump on commit)
- Add description: "Desktop dashboard for tracking GitHub repos and local git clones"

### 3. Create .claude/references/design-guardrails.md
- shadcn/ui + Tailwind v4 component rules (max size, composition patterns)
- Dark mode: default dark, OS-aware with manual override
- Accessibility: WCAG AA, keyboard navigation (vim-style keys planned)
- Desktop-specific: window management, native dialog usage, system tray patterns
- Typography/spacing scale per shadcn/ui defaults
- Data-dense view rules: compact table rows, status badge conventions

### 4. Update .claude/references/tools.md
- Tauri CLI v2 commands (dev, build, icon, signer)
- pnpm commands
- Biome commands (check, format, lint)
- Vitest commands
- Drizzle Kit commands (generate, migrate, studio)
- Cargo/rustup commands (for Tauri backend)
- gh CLI commands (auth, api)
- Preserve existing MCP servers section

### 5. Update CLAUDE.md
- Replace generic bootstrap content with RepoTracker-specific rules
- Add approved stack summary table
- Note infrastructure override (no cloud infra, local desktop app)
- Add Tauri-specific conventions (invoke patterns, Rust command naming, IPC)
- Add React + shadcn/ui conventions
- Add Drizzle + SQLite conventions
- Keep RULE 1 (LL-G) and RULE 3 (BP) references with RepoTracker-specific tech list: Tauri, React, TypeScript, Rust, SQLite, Tailwind CSS
- Plan subfolder CLAUDE.md files (src/ for frontend, src-tauri/ for Rust) -- don't create until folders exist
- Keep all existing skill/agent/planning sections that are still relevant

### 6. Create .github/workflows/release.yml
- Trigger: push to main with path filter (src-tauri/**, src/**, package.json, tauri.conf.json)
- Job: build Windows installer using tauri-apps/tauri-action
- Publish to GitHub Releases with version tag from package.json
- Sign the update bundle for tauri-plugin-updater compatibility

### 7. Update memory
- Update project_purpose.md with approved stack
- Add a new memory entry for the stack decisions

### 8. Save complete plan to tasks/plan-repo.md
- All sections per the skill spec (requirements, stack, research findings, file structure, phases, etc.)

---

## File Changes

| File | Action | Description |
|------|--------|-------------|
| README.md | Rewrite | RepoTracker-specific README |
| package.json | Edit | Name, description |
| CLAUDE.md | Edit | Project-specific rules and stack |
| .claude/references/design-guardrails.md | Create | UI/UX rules for shadcn/ui + Tailwind v4 |
| .claude/references/tools.md | Edit | Tauri + React tooling |
| .github/workflows/release.yml | Create | Auto-build on push to main |
| tasks/plan-repo.md | Create | Complete saved plan |
| memory/project_purpose.md | Edit | Add approved stack |

## Existing Files to Preserve
- .claude/settings.json -- keep hooks, add new permissions if needed
- .claude/rules/* -- keep all three rules (bp-check, commit-changelog, llg-check)
- .claude/skills/* -- keep all 14 skills
- .claude/agents/* -- keep all 5 agents
- .claude/references/infrastructure.md -- keep but note override
- .claude/references/source-urls.md -- keep
- agents.md -- keep
- CHANGELOG.md -- will be updated per commit-changelog rule
- tasks/breezy-enchanting-naur.md -- keep (original spec)

## Planned Project Structure

```
repo-tracker/
├── .claude/                    # Claude Code config (existing, updated)
├── .github/
│   └── workflows/
│       └── release.yml         # Auto-build + publish to GitHub Releases
├── src/                        # React frontend
│   ├── components/
│   │   ├── ui/                 # shadcn/ui components
│   │   ├── layout/             # Shell, Sidebar, Header
│   │   ├── wizard/             # First-run setup wizard steps
│   │   ├── dashboard/          # Repo list, status badges, filters
│   │   └── settings/           # Settings panel, update checker
│   ├── hooks/                  # Custom React hooks
│   ├── lib/                    # Utilities, Tauri invoke wrappers, Drizzle proxy bridge
│   ├── db/                     # Drizzle schema, migrations
│   ├── styles/                 # Tailwind entry, global styles
│   ├── App.tsx
│   ├── main.tsx
│   └── index.html
├── src-tauri/                  # Rust backend
│   ├── src/
│   │   ├── main.rs             # Tauri entry
│   │   ├── commands/           # Tauri invoke commands (scan, git, github)
│   │   ├── db/                 # SQLite setup, migrations
│   │   └── lib.rs
│   ├── Cargo.toml
│   ├── tauri.conf.json         # Tauri config (window, plugins, permissions)
│   └── icons/
├── tasks/                      # Plan files
├── agents.md
├── CHANGELOG.md
├── CLAUDE.md
├── package.json
├── pnpm-lock.yaml
├── biome.json
├── tsconfig.json
├── vite.config.ts
├── tailwind.config.ts          # If needed for v4 (may be CSS-only)
└── README.md
```

## Update Flow (auto-updater architecture)

```
App Launch
    |
    v
Check for updates (Tauri updater plugin)
    |-- checks GitHub Releases for newer version
    |
    +-- Update found?
    |   Yes --> Prompt: "Update available (vX.Y.Z). Update now?"
    |           +-- Yes --> Download + install + restart
    |           +-- Later --> Continue to scanning
    |
    +-- No update / check failed --> Continue to scanning
    |
    v
First-run check (setup_complete in AppConfig?)
    |
    +-- No --> Show setup wizard
    |
    +-- Yes --> Load cached data, show dashboard, start background scan
```

## CI/CD Flow (GitHub Actions)

```
Push to main
    |
    v
Path filter: src-tauri/**, src/**, package.json, tauri.conf.json
    |
    +-- No matching files changed --> Skip
    |
    +-- Matching files changed --> Build job
        |
        v
    Setup: Rust, Node.js, pnpm
        |
        v
    tauri-apps/tauri-action (build Windows NSIS installer)
        |
        v
    Create GitHub Release with version tag
        |
        v
    Upload installer .exe as release asset
        |
        v
    Updater endpoint: app checks this release on next launch
```

## Verification

After generating all deliverables:
1. Confirm README.md has correct stack, architecture diagram, and getting started steps
2. Confirm CLAUDE.md references RULE 1 and RULE 3 with correct tech list
3. Confirm design-guardrails.md covers shadcn/ui + Tailwind v4 + dark mode + desktop patterns
4. Confirm tools.md has all CLI tools with install/usage commands
5. Confirm .github/workflows/release.yml has correct path filters and tauri-action usage
6. Confirm package.json has updated name and description
7. Confirm memory is updated with approved stack

## Lessons Learned / Gotchas
(To be populated after implementation -- route discoveries to LL-G via `/add-lesson`)
