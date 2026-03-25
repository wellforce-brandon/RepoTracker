---
paths:
  - "src/components/**"
  - "src/hooks/**"
  - "src/lib/**"
  - "src/App.tsx"
  - "src/main.tsx"
  - "src/styles/**"
---

# Frontend Conventions

- See `.claude/references/design-guardrails.md` for full UI/UX rules.
- Components: max 300 lines, one per file, named exports only, props interface named `<Name>Props`.
- Use shadcn/ui primitives from `src/components/ui/`. Do not build custom versions.
- Icons: Tabler Icons only (`@tabler/icons-react`). Size 16/20/24px, stroke 1.5.
- Styling: Tailwind CSS v4 utility classes. Use `cn()` for conditional merging. No inline styles.
- Hooks: all Tauri `invoke()` calls and data fetching go in custom hooks under `src/hooks/`.
- State: React context for global state (theme, config), local state for component-specific.
- Dark mode: default dark, class-based toggle via Tailwind `dark:` variant.
- Data tables: TanStack Table v8 for all tabular data. Virtualize at 100+ rows.
