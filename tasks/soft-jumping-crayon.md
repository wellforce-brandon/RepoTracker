# Fix: GitHub Repo List -- Local Match Awareness via Remote URL

## Context

In StepGitHub, GitHub repos are listed but the user can't tell which ones are already cloned locally. Name matching is unreliable because local folders can be renamed (e.g., local "wellforce-design-system" is actually "BoardPandas/design-system" on GitHub). The reliable match is by **git remote URL** -- `git remote get-url origin` is fast (local-only, no network) and survives folder renames.

**Decision:** Matched GitHub repos are grayed out with a "Local" badge and locked checked. Only GitHub-only repos have active checkboxes.

---

## Implementation

### Step 1: New Rust command `list_repos_with_remotes`

**File:** `src-tauri/src/commands/scan.rs`

Returns repo names AND their origin remote URLs:

```rust
#[derive(serde::Serialize)]
pub struct RepoEntry {
    name: String,
    remote_url: Option<String>,
}

#[tauri::command]
pub async fn list_repos_with_remotes(path: String) -> Result<Vec<RepoEntry>, String> {
    // For each .git subdirectory:
    // 1. Get folder name
    // 2. Run `git remote get-url origin` (fast, local-only)
    // 3. Return name + remote_url (None if no remote)
}
```

Register in `src-tauri/src/lib.rs`.

### Step 2: TypeScript types and wrapper

**File:** `src/lib/tauri.ts`

```typescript
export interface RepoEntryInfo {
    name: string;
    remote_url: string | null;
}

export function listReposWithRemotes(path: string): Promise<RepoEntryInfo[]> {
    return invoke<RepoEntryInfo[]>("list_repos_with_remotes", { path });
}
```

### Step 3: Update StepDirectories to use new command

**File:** `src/components/wizard/StepDirectories.tsx`

Change `DirInfo.repos` from `string[]` to `RepoEntryInfo[]`. Call `listReposWithRemotes` instead of `listReposInDirectory`. Display repo names in checklist as before.

Add a new callback prop `setLocalRepos` that passes up the full list of selected (non-excluded) local repos with their remote URLs.

### Step 4: Update WizardShell to pass local repo data

**File:** `src/components/wizard/WizardShell.tsx`

Add state:
```typescript
const [localRepos, setLocalRepos] = useState<RepoEntryInfo[]>([]);
```

Pass `setLocalRepos` to StepDirectories, pass `localRepos` to StepGitHub.

### Step 5: Update StepGitHub to match by normalized URL

**File:** `src/components/wizard/StepGitHub.tsx`

Reuse the `normalizeGitUrl` function (currently in `useRepos.ts` -- extract to `src/lib/git-utils.ts`).

After fetching GitHub repos, match each against local repos by comparing:
- `normalizeGitUrl(localRepo.remote_url)` vs `normalizeGitUrl(githubRepo.clone_url)`
- Also check against `normalizeGitUrl(githubRepo.ssh_url)`

For matched repos:
- Locked checkbox (checked, disabled), gray text
- "Local" badge with local folder name shown
- Sorted to top of list

For GitHub-only repos:
- Normal active checkboxes
- Sorted alphabetically below matched section

Show counts: "3 matched to local repos" + "28 of 39 GitHub-only selected"

### Step 6: Extract normalizeGitUrl to shared utility

**File:** `src/lib/git-utils.ts` (new)

Move `normalizeGitUrl` from `useRepos.ts` to a shared location. Import in both `useRepos.ts` and `StepGitHub.tsx`.

---

## Files Changed

| File | Action |
|------|--------|
| `src-tauri/src/commands/scan.rs` | Add `list_repos_with_remotes` command |
| `src-tauri/src/lib.rs` | Register new command |
| `src/lib/tauri.ts` | Add `RepoEntryInfo` type + wrapper |
| `src/lib/git-utils.ts` | **New** -- shared `normalizeGitUrl` |
| `src/components/wizard/StepDirectories.tsx` | Use `listReposWithRemotes`, report local repos up |
| `src/components/wizard/WizardShell.tsx` | Add `localRepos` state, wire to StepGitHub |
| `src/components/wizard/StepGitHub.tsx` | Match by URL, lock matched repos, show badge |
| `src/hooks/useRepos.ts` | Import `normalizeGitUrl` from shared util |

---

## Verification

1. `cargo check` + `npx tsc --noEmit` compiles
2. Wizard: add C:\Github, expand to see repos (names shown)
3. GitHub step: fetch repos, locally-cloned repos show locked with "Local" badge + local folder name
4. Renamed local folders still match correctly (matched by remote URL, not name)
5. GitHub-only repos have active checkboxes
6. Excluded repos don't appear on dashboard after scan
