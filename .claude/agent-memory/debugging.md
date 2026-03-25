# Gotchas & Learning Lessons

Reference this file before starting work. Add entries when you discover non-obvious behavior, surprising failures, or patterns that wasted time. Don't make the same mistakes twice.

## Format

### [Number]. [Short descriptive title]

**Context:** When/where this occurs.
**Problem:** What goes wrong.
**Solution:** What to do instead.
**Why:** Brief explanation of root cause.

---

## Known Gotchas (from LL-G)

These are HIGH-severity gotchas for this project's tech stack.
See LL-G for full details: https://github.com/wellforce-brandon/LL-G

### 1. TypeScript `as` assertions bypass the type checker entirely

**Context:** Casting Tauri `invoke()` return values.
**Problem:** `as` tells TypeScript to trust you unconditionally. If the shape is wrong at runtime, no error until it blows up.
**Solution:** Use type guards or runtime validation (e.g., Zod) for data crossing the Tauri IPC boundary.
**Why:** Rust-to-JS bridge can produce unexpected shapes. Type guards catch mismatches early.

### 2. Pin Drizzle ORM to ^0.45.x

**Context:** Installing or updating Drizzle ORM.
**Problem:** v1.0.0-beta introduces breaking migration folder structure changes that silently corrupt existing migration history.
**Solution:** Pin `drizzle-orm` to `^0.45` in package.json. Do not upgrade without testing migrations.
**Why:** The beta migration format is incompatible with the stable one.

### 3. SQL parameter index off-by-one in dynamic UPDATE builders

**Context:** Building dynamic SET clauses in SQL queries.
**Problem:** Dynamic SET clauses shift WHERE parameter indices, causing silent zero-row matches and data loss.
**Solution:** Compute parameter offset as `setFields.length + 1` for WHERE clause parameters.
**Why:** SQL parameter indices ($1, $2...) are positional, not named.

### 4. tauri-plugin-sql uses $1/$2 parameter syntax, not ?

**Context:** Writing SQL queries for tauri-plugin-sql.
**Problem:** Using `?` placeholders fails silently or throws cryptic errors.
**Solution:** Always use `$1`, `$2`, etc. for parameter binding.
**Why:** The plugin uses sqlx (Rust) which uses numbered parameters.

### 5. plugin-sql lastInsertId is number | undefined

**Context:** Inserting rows and reading the auto-increment ID.
**Problem:** `execute().lastInsertId` typed as `number | undefined` -- direct use in typed wrappers causes type errors.
**Solution:** Always check `if (result.lastInsertId !== undefined)` before using.
**Why:** Some SQL statements (UPDATE, DELETE) don't produce a lastInsertId.

### 6. Migrations run before seed data

**Context:** Writing migration UPDATE statements.
**Problem:** Migrations run before seedData(), so UPDATEs matching seeded rows hit 0 rows and commit successfully with no error.
**Solution:** Use post-seed fixup functions instead of migration-time UPDATEs.
**Why:** Tauri plugin-sql runs migrations at app startup before any application code.

### 7. Date-only strings parse as UTC, off-by-one in local timezone

**Context:** Displaying dates from git commits or user input.
**Problem:** "2026-01-15" parses as UTC midnight. In US timezones, `toLocaleDateString()` shows January 14.
**Solution:** Always include time component in date strings, or parse with explicit timezone handling.
**Why:** JavaScript Date constructor treats date-only strings as UTC per spec.

### 8. Tailwind arbitrary values: no spaces inside brackets

**Context:** Writing Tailwind classes with custom values.
**Problem:** `w-[42 px]` silently fails. No error, just no styling applied.
**Solution:** `w-[42px]` -- no spaces inside brackets. Dynamic class concatenation also breaks Tailwind's static analysis.
**Why:** Tailwind's JIT compiler does exact string matching on class names.

### 9. Tailwind cn() required for conditional/merged classes

**Context:** Merging Tailwind classes conditionally.
**Problem:** String concatenation (`className + " " + conditionalClass`) can silently remove conflicting utilities.
**Solution:** Use `cn()` (clsx + twMerge) for all conditional or merged Tailwind classes.
**Why:** twMerge resolves Tailwind class conflicts intelligently; string concatenation does not.

---

*Keep entries concise and actionable. Remove entries that no longer apply.*
