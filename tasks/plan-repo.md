# RepoTracker -- plan-repo Output

Saved: 2026-03-25

## 1. Project Requirements

- **What:** Desktop dashboard for tracking GitHub repos and local git clones
- **Users:** Developers managing multiple repos (distributable with Windows installer)
- **Scale:** Personal/team desktop tool
- **UI:** Data-dense dashboard with repo list, sync status badges, notes, tags, search/filter, settings panel, first-run wizard
- **Data:** SQLite local storage for repo metadata, notes, categories, settings
- **Real-time:** On-demand scan only (no live file watching)
- **Integrations:** GitHub API via `gh` CLI. No other services at launch.
- **Constraints:** None hard. Tauri 2.x chosen after research. Greenfield repo.

## 2. Infrastructure

**OVERRIDE:** The fixed cloud infrastructure (Cloudflare Pages, Northflank, Better Auth, Postgres, Redis) does NOT apply. This is a local desktop app with:
- Tauri webview (no web hosting)
- SQLite (no remote database)
- gh CLI auth (no auth service)
- Rust in-process backend (no server)

## 3. Approved Stack

| Layer | Choice | Version | Why |
|-------|--------|---------|-----|
| Desktop framework | Tauri | 2.x | ~3MB binary, first-party plugins (sql, updater, tray, shell, dialog), auto-updater via GitHub Releases |
| Language | TypeScript + Rust | TS 5.x, Rust stable | Tauri architecture: TS frontend, Rust backend |
| Frontend framework | React | 19.x | Deepest dashboard component ecosystem (shadcn/ui, TanStack Table), largest Tauri community |
| Bundler | Vite | 6.x | Ships with Tauri template, fast HMR |
| UI library | shadcn/ui | latest | Copy-paste components, proven in Tauri apps, full design control |
| Styling | Tailwind CSS | v4 | Required by shadcn/ui, CSS-first config, fast |
| Icons | Tabler Icons | 3.x | 5,900+ icons, 24x24 grid, data-dense friendly |
| Data tables | TanStack Table | v8 | Headless, type-safe, sorting/filtering/pagination/resizing |
| Database | SQLite | via tauri-plugin-sql | First-party Tauri plugin, backed by sqlx |
| ORM | Drizzle ORM | latest (sqlite-proxy) | Type-safe queries, schema-as-code, migration generation via drizzle-kit |
| Package manager | pnpm | 9.x | Dominant in Tauri templates, disk-efficient, Windows-stable |
| Linter/Formatter | Biome | 1.x | Single tool, 50ms vs ESLint+Prettier's 2-3s |
| Test runner | Vitest | 3.x | Tauri mockIPC support, Vite-native |

### Runner-ups (documented for context)
- **Desktop:** Wails v2 (Go, no auto-updater), Electron (too heavy for tray app)
- **Frontend:** Svelte 5 (leaner but thinner component library for dashboards)
- **ORM:** Kysely (strong typing but Drizzle wins on migration tooling + Better Auth adapter)
- **Linter:** ESLint+Prettier (slower, two tools instead of one)

## 4. Research Findings Summary

- Tauri 2.x: ~3MB binary vs Electron's ~350MB. First-party plugins for SQLite, tray, updater, dialog, shell. WebView2 dependency is non-issue for developer audience.
- React: Deepest dashboard component ecosystem. shadcn/ui + TanStack Table + React Hook Form covers all UI needs without custom primitives.
- Drizzle sqlite-proxy: ~50 lines of bridge code connecting Drizzle's query builder to tauri-plugin-sql invoke. Full type safety, no sidecar process, no bundle size hit.
- Biome: Production-ready for new TS projects. Missing type-aware rules (expected late 2026) but not needed for this project's scope.
- pnpm: Universally supported in Tauri ecosystem. Bun has Windows edge cases in CI.

## 5. Planned File Structure

```
repo-tracker/
├── .claude/                    # Claude Code config
│   ├── agents/                 # architect, reviewer, security, performance, explorer
│   ├── references/             # infrastructure, source-urls, tools, design-guardrails
│   ├── rules/                  # bp-check, commit-changelog, llg-check
│   ├── scripts/                # pre/post-commit hooks
│   ├── skills/                 # 14 skills
│   └── settings.json
├── .github/workflows/
│   └── release.yml             # Auto-build on push, publish to GitHub Releases
├── src/                        # React frontend
│   ├── components/ui/          # shadcn/ui components
│   ├── components/layout/      # Shell, Sidebar, Header
│   ├── components/wizard/      # First-run setup wizard
│   ├── components/dashboard/   # Repo list, status badges, filters
│   ├── components/settings/    # Settings panel, update checker
│   ├── hooks/                  # Custom hooks (useRepos, useScan, useConfig)
│   ├── lib/                    # Tauri invoke wrappers, Drizzle bridge, utilities
│   ├── db/                     # Drizzle schema, migrations
│   ├── styles/                 # Tailwind entry
│   ├── App.tsx
│   └── main.tsx
├── src-tauri/                  # Rust backend
│   ├── src/main.rs
│   ├── src/commands/           # scan, git, github, config
│   ├── src/db/                 # SQLite setup, migrations
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   └── icons/
├── tasks/                      # Plan files
├── biome.json
├── tsconfig.json
├── vite.config.ts
├── package.json
├── CLAUDE.md
├── CHANGELOG.md
└── README.md
```

## 6. Planned CLAUDE.md Hierarchy

- **Root CLAUDE.md** -- project-wide rules, stack summary, RULE 1 (LL-G) and RULE 3 (BP) with tech list: TypeScript, Tailwind CSS, Rust, React, SQLite, Tauri
- **src/CLAUDE.md** -- React conventions, shadcn/ui component rules, Tailwind patterns, Drizzle bridge usage. Create when src/ exists.
- **src-tauri/CLAUDE.md** -- Rust conventions, Tauri command patterns, SQLite migration patterns, shell command scoping. Create when src-tauri/ exists.

## 7. Design Guardrails Summary

- Dark mode default, OS-aware with manual override
- shadcn/ui primitives only, max 300 lines per component
- TanStack Table for all data tables, virtualized at 100+ rows
- Tabler Icons only (16/20/24px sizes, 1.5 stroke)
- Status badge colors: green (synced), blue (ahead), amber (behind), red (diverged), gray (local-only)
- Skeleton loading, never blank screens
- WCAG AA minimum, keyboard-accessible, vim-style navigation planned

## 8. Phase-Based Development Plan

### Phase 1: Foundation
- Scaffold Tauri 2.x + React + Vite project
- SQLite schema and migrations (repos, scan results, user metadata, tags, config)
- Auto-updater integration (check GitHub Releases on launch, prompt before scanning)
- First-run setup wizard (directory picker, gh auth detection)
- Local git scanning across configured directories
- Basic dashboard: repo list with sync status

### Phase 2: Core
- GitHub API integration (repos, PRs, issues, CI status via gh api)
- Match local repos to GitHub repos by remote URL
- Full scan result display
- User metadata editing (notes, tags, ports, URLs)
- Search, sort, filter, pin, archive
- On-demand rescan with progress

### Phase 3: Polish
- Keyboard navigation (vim-style)
- Compact/detailed view toggle
- Dark/light theme switching
- Cached results on launch
- Export (CSV/JSON)
- Error handling edge cases

### Phase 4: Ship
- App icon and branding
- Windows NSIS installer
- GitHub Actions CI/CD (release.yml)
- README with screenshots
- Settings persistence and migration

## 9. Environment Variables

No env vars needed for development. The app is fully local.

For CI/CD (GitHub Actions secrets):
- `TAURI_SIGNING_PRIVATE_KEY` -- key for signing update bundles
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` -- password for the signing key

## 10. Tools Required

| Tool | Install | Purpose |
|------|---------|---------|
| Rust (rustup) | https://rustup.rs | Tauri backend compilation |
| Node.js 20+ | https://nodejs.org | Frontend tooling runtime |
| pnpm | `npm i -g pnpm` | Package management |
| Tauri CLI v2 | `pnpm add -D @tauri-apps/cli@next` | Dev/build/icon commands |
| Biome | `pnpm add -D @biomejs/biome` | Lint + format |
| Vitest | `pnpm add -D vitest` | Testing |
| Drizzle Kit | `pnpm add -D drizzle-kit` | Migration generation |
| gh CLI | https://cli.github.com | GitHub API (optional) |

## 11. Lessons Learned / Gotchas

(To be populated after implementation -- route discoveries to LL-G via `/add-lesson`)

Known gotchas from research phase:
- Tauri plugin-sql uses `$1`/`$2` parameter binding syntax, not `?`
- Drizzle sqlite-proxy empty record returns need a workaround in the bridge function
- WebView2 NSIS installer shows confusing "Windows Edge Update" UAC dialog if WebView2 not present (non-issue for developer audience)
- Tauri cold compile times are 4+ minutes. Use `cargo check` for fast iteration.
- `shell:allow-execute` permissions must be scoped to specific commands (git, gh) in capabilities
- gh CLI default auth scopes may not include `read:org` -- document in setup wizard
