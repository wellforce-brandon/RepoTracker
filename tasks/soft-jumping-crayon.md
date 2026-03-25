# Fix ScanProgress Flashing UI + RAM Spike

## Context

Two issues discovered during first real launch:

1. **Flashing UI:** The ScanProgress screen flickers because `currentRepo` and error count conditionally render, causing layout shift on every state update.
2. **RAM spike:** App drove RAM from 45% to 95%. With 32 local repos, `scan_single_local_repo` runs `git fetch` sequentially on every one. Each git process allocates memory for pack negotiation, and they accumulate before GC can reclaim.

---

## Fix 1: ScanProgress layout stability

**File:** `src/components/dashboard/ScanProgress.tsx`

- Always render `currentRepo` and error elements with fixed dimensions
- Use `invisible`/`opacity-0` when empty instead of conditional mount/unmount
- Add `truncate` with fixed width to prevent width jitter from varying repo names

---

## Fix 2: RAM -- batch git fetch in groups of 5

**File:** `src-tauri/src/commands/scan.rs`

Instead of running `git fetch` sequentially for each repo (32 processes one after another), or all at once:

1. First pass: discover all repos (check `.git` exists) -- no network, fast
2. Second pass: process repos in batches of 5 using `futures::stream::iter` + `buffer_unordered(5)` or manual chunking with `tokio::spawn` + `join_all`
3. Each batch: 5 repos run `scan_single_local_repo` (which includes fetch) concurrently
4. Once a batch finishes, next batch starts -- peak memory capped at ~5 git processes

This keeps fetch enabled on every scan (including first launch) while preventing memory spikes.

**Implementation approach (manual chunking, no new dependency):**
```rust
// Collect all repo paths first
let repo_paths: Vec<PathBuf> = /* discover .git dirs */;

// Process in chunks of 5
for chunk in repo_paths.chunks(5) {
    let handles: Vec<_> = chunk.iter().map(|path| {
        let p = path.clone();
        let app = app.clone();
        tokio::spawn(async move {
            scan_single_local_repo(&p, true).await
        })
    }).collect();

    for handle in handles {
        match handle.await {
            Ok(Ok(info)) => repos.push(info),
            Ok(Err(e)) => { /* emit error */ },
            Err(e) => { /* join error */ },
        }
    }
}
```

Remove the `fetch` parameter from `scan_directories` since fetch will always happen (just batched now).

---

## Verification

1. `pnpm tauri dev` -- ScanProgress screen should not flicker
2. Initial scan should complete quickly without RAM spike (no network fetches)
3. Rescan button should still do full fetch
