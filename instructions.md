# RepoTracker -- Claude Code Instructions

## What This Repository Is

RepoTracker is a Tauri 2.x desktop dashboard for tracking GitHub repos and local git clones. The `.claude/` folder contains Claude Code configuration: skills, agents, rules, references, hooks, and settings.

## Folder Structure

```
.claude/
  agents/                  # Custom agent definitions
    architect.md           # Phase-based planning and system design
    reviewer.md            # Code review agent
    security.md            # Security analysis agent
    performance.md         # Performance analysis agent
    explorer.md            # Codebase exploration and research agent
  agent-memory/            # Version-controlled team knowledge
    debugging.md           # Known gotchas and lessons learned
    patterns.md            # Discovered code patterns
    decisions.md           # Key technical decisions and rationale
    README.md              # Conventions for this directory
  rules/                   # Conditional instructions (paths: frontmatter)
    bp-check.md            # RULE 3: Check BP before config work
    commit-changelog.md    # Pre-commit changelog + version bump
    llg-check.md           # RULE 1: Check LL-G before writing code
    tests.md               # Testing conventions (Vitest + mockIPC)
    frontend.md            # React + shadcn/ui + Tailwind rules
    database.md            # Drizzle + SQLite + migration rules
  skills/                  # 14 executable skills
    plan-repo/             # Research and recommend tech stack
    init-repo/             # Build/rebuild .claude/ config
    update-practices/      # Fetch latest best practices
    spec-developer/        # Interview-driven feature specs
    code-review/           # Full codebase review
    security-scan/         # OWASP-style security audit
    performance-review/    # Performance analysis
    dependency-audit/      # Dependency checking
    test-scaffold/         # Test generation
    doc-sync/              # Documentation sync
    mermaid-diagram/       # Diagram generation
    add-lesson/            # Add to LL-G knowledge base
    add-practice/          # Add to BP knowledge base
    apply-practice/        # Apply BP practice to repo
  references/
    infrastructure.md      # Fixed hosting stack (overridden for this desktop app)
    source-urls.md         # URL registry for fetching best practices
    tools.md               # CLI tools reference (Tauri, pnpm, Biome, etc.)
    design-guardrails.md   # UI/UX rules (shadcn/ui, Tailwind v4, dark mode)
  scripts/                 # Hook scripts
  settings.json            # Project-level settings (version-controlled)
  settings.local.json.example  # Template for personal overrides
  bp-audit.md              # Best practices audit results
.github/
  workflows/
    release.yml            # Auto-build on push, publish to GitHub Releases
CLAUDE.md                  # Master project rules
agents.md                  # Agent registry
tasks/                     # Saved plans and specs
```

---

## Core Workflow

### 1. Plan -> Init -> Build -> Update

```
plan repo  ->  initialize repo  ->  build features  ->  update practices
```

- **plan-repo** researches stack options, generates README, design guardrails, tools reference.
- **init-repo** reads the plan and configures .claude/ with best practices.
- **spec-developer** plans individual features (saved to tasks/).
- **update-practices** keeps the config current.

### 2. Plan in One Session, Execute in Another

Plan in one session, start a fresh session to execute. Keeps context clean.

### 3. Phase-Based Planning

| Phase | Focus | Exit Criteria |
|-------|-------|---------------|
| Foundation | Project setup, core architecture, tooling | Builds, tests run |
| Core | Primary features, data models | All primary flows work |
| Polish | Error handling, edge cases, accessibility | No critical bugs |
| Ship | Deployment, branding, documentation | Production-ready |

---

## Skills Reference

| Skill | Trigger | Purpose |
|-------|---------|---------|
| plan-repo | "plan repo" | Research and recommend best tech stack |
| init-repo | "initialize repo" | Build or rebuild .claude/ folder |
| update-practices | "update practices" | Fetch latest best practices |
| spec-developer | "spec developer" | Interview-driven feature spec |
| code-review | "code review" | Full codebase review with severity levels |
| security-scan | "security scan" | OWASP-style security audit |
| performance-review | "performance review" | Performance analysis |
| dependency-audit | "dependency audit" | Check dependencies |
| test-scaffold | "scaffold tests" | Generate test files for untested modules |
| doc-sync | "sync docs" | Align documentation with current code |
| mermaid-diagram | "mermaid diagram" | Generate architecture diagrams |
| add-lesson | "/add-lesson" | Add gotcha to LL-G knowledge base |
| add-practice | "/add-practice" | Add practice to BP knowledge base |
| apply-practice | "/apply-practice" | Apply BP practice to this repo |

---

## Agents Reference

All agents registered in [agents.md](agents.md).

| Agent | Model | Purpose |
|-------|-------|---------|
| architect | opus | Phase-based planning, tech stack decisions, file structure |
| reviewer | sonnet | Code review for correctness and maintainability |
| security | opus | Vulnerability detection and security analysis |
| performance | sonnet | Bottleneck identification and optimization |
| explorer | sonnet | Codebase exploration, research, context gathering |

---

## Path-Scoped Rules

Files in `.claude/rules/*.md` have YAML frontmatter with a `paths:` array. Rules only load when working with matching file patterns.

| Rule | Scope | Purpose |
|------|-------|---------|
| bp-check.md | .claude/**, CLAUDE.md, Dockerfile*, .github/** | Check BP before config work |
| commit-changelog.md | (all commits) | Update CHANGELOG.md + bump version |
| llg-check.md | (all code files) | Check LL-G before writing code |
| tests.md | **/*.test.*, **/*.spec.* | Vitest conventions, mockIPC |
| frontend.md | src/components/**, src/hooks/** | React + shadcn/ui rules |
| database.md | src/db/**, **/migrations/** | Drizzle + SQLite rules |

---

## Agent Memory

`.claude/agent-memory/` is a version-controlled team knowledge base.

- **debugging.md** -- Known gotchas. Read before work, add new discoveries.
- **patterns.md** -- Discovered code patterns specific to this project.
- **decisions.md** -- Technical decisions and rationale.

Agents read memory before starting work and update it when they learn something new.

---

## Hooks

Configured in `.claude/settings.json`:

| Event | Matcher | Action |
|-------|---------|--------|
| PreToolUse | `Bash(git commit*)` | Changelog reminder + staged verification |
| PreToolUse | `EnterPlanMode` | LL-G + BP knowledge base check |
| PostToolUse | `Bash(git commit*)` | KB contribution prompt |
| PostToolUse | `Edit\|Write` | Auto-format with Biome |
| Stop | (all) | Bell sound |
| Notification | (all) | Bell sound |

### Hook Types

- **command** -- shell command, exit 0 = allow, 2 = block
- **http** -- POST to URL (requires allowedHttpHookUrls)
- **prompt** -- single-turn LLM yes/no gate
- **agent** -- multi-turn subagent with tools

---

## Settings

### settings.json (shared, version-controlled)

- Permissions: read-only tools allowed, credential paths denied, destructive commands blocked
- Hooks: pre-commit, auto-format, KB checks, notifications
- Plans directory: `tasks/`

### settings.local.json (personal, git-ignored)

Create from `.claude/settings.local.json.example` for personal overrides:
```json
{
  "disableAllHooks": false,
  "alwaysThinkingEnabled": true
}
```

---

## Context Management

- Keep CLAUDE.md under 200 lines.
- Use `/compact` proactively around 50% context.
- Start fresh conversations for unrelated topics.
- Plan in one session, execute in another.
- Document failed attempts in `.claude/agent-memory/debugging.md`.
- Use `/handoff` to create summaries before ending sessions.

---

## Adding New Skills

1. Create `.claude/skills/<name>/SKILL.md` with YAML frontmatter.
2. Add optional: `disable_model_invocation`, `model`, `context: fork`.
3. Write step-by-step instructions in markdown body.
4. Update skill table in CLAUDE.md and this file.

## Adding New Agents

1. Create `.claude/agents/<name>.md` with YAML frontmatter.
2. Optional fields: `isolation: worktree`, `background: true`, `skills: [...]`, `maxTurns: N`, `memory: project`.
3. Register in [agents.md](agents.md) and update CLAUDE.md.

## Adding New Rules

1. Create `.claude/rules/<name>.md` with `paths:` frontmatter.
2. List glob patterns for when the rule should load.
3. Write conventions in the markdown body.

---

## Troubleshooting

- **Skill not triggering:** Check `user-invocable: true` in SKILL.md frontmatter.
- **Agent not found:** Ensure file is in `.claude/agents/` and registered in agents.md.
- **Hook not running:** Verify event name and matcher in settings.json.
- **Stale practices:** Run "update practices" to fetch current recommendations.
- **Context overload:** Use `/compact`, break into smaller tasks, or start fresh session.
