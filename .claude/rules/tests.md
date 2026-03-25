---
paths:
  - "**/test/**"
  - "**/*.test.*"
  - "**/*.spec.*"
  - "**/__tests__/**"
---

# Testing Conventions

- Test runner: Vitest (not Jest).
- Use `mockIPC()` from `@tauri-apps/api/mocks` to stub Tauri invoke calls in unit tests.
- Test file naming: `<module>.test.ts` or `<module>.test.tsx` co-located with source.
- Prefer integration-style tests that exercise real component behavior over mocking internals.
- Do not mock SQLite in tests -- use an in-memory Drizzle instance with the same schema.
- Each test should be independent -- no shared mutable state between tests.
- Use `describe` blocks to group related tests. Use clear test names: "should [expected behavior] when [condition]".
