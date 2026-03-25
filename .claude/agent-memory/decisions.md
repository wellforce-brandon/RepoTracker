# Technical Decisions

Key technical decisions and their rationale. Agents should read this to understand why things are the way they are and update it when new decisions are made.

---

### 1. Drizzle sqlite-proxy bridge pattern (not direct plugin-sql)

**Decision:** Use Drizzle ORM with sqlite-proxy driver, bridging to tauri-plugin-sql via invoke().
**Why:** Full TypeScript type safety for queries without a sidecar Node process. ~50 lines of bridge code. No bundle size impact.
**Alternatives rejected:** Direct plugin-sql raw SQL (no type safety), better-sqlite3 sidecar (+60MB bundle), Prisma (archived for Tauri).

### 2. gh CLI for GitHub API (not direct HTTP)

**Decision:** Spawn `gh api` commands from Rust for all GitHub API calls.
**Why:** Leverages existing gh CLI auth (OAuth device flow). No token management in the app. User-agnostic -- any developer with gh installed can use it.
**Alternatives rejected:** Direct GitHub REST API with stored tokens (requires token management UI, security concerns for a desktop app).

### 3. Auto-update check on launch (before scanning)

**Decision:** Check GitHub Releases for updates BEFORE any repo scanning starts.
**Why:** User requirement -- ensures the app is current before doing work. Prevents stale app versions from producing incorrect scan results.
**Flow:** App launch -> check updates -> prompt if available -> then proceed to scan flow.

---

*Add new decisions as they are made during development.*
