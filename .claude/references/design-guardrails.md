# Design Guardrails -- RepoTracker

UI/UX rules for the RepoTracker desktop dashboard. Built with shadcn/ui + Tailwind CSS v4 + Tabler Icons inside a Tauri webview.

## Component Rules

- Max component file size: 300 lines. Split into composition if larger.
- One component per file. Named exports only (no default exports).
- Props interface named `<ComponentName>Props`. Destructure props in function signature.
- Use shadcn/ui primitives (Button, Dialog, Input, Select, etc.) -- do not build custom versions of components that shadcn provides.
- Compose complex UI from shadcn primitives rather than creating monolithic components.
- Data fetching and Tauri invoke calls live in hooks, not in components.

## Styling Rules

- Tailwind CSS v4 with CSS-first configuration.
- Use shadcn/ui's CSS variable system for theming: `--background`, `--foreground`, `--primary`, `--muted`, etc.
- Responsive breakpoints are not needed (fixed desktop window), but support resizable window widths.
- Minimum supported window size: 900x600.
- Use `cn()` utility (from shadcn/ui) for conditional class merging.
- No inline styles. No CSS-in-JS. No styled-components.

## Dark Mode

- **Default: dark.** Developer tools should default dark.
- OS-aware with manual override: respect `appWindow.theme()` on launch, allow user to override in Settings.
- Use Tailwind's `dark:` variant with class-based toggling.
- All custom components must support both themes -- test both before shipping.
- Store preference in AppConfig SQLite table. Fall back to OS preference if not set.

## Accessibility

- WCAG AA minimum for all interactive elements.
- All interactive elements must be keyboard-accessible.
- Focus indicators visible in both light and dark themes.
- Use shadcn/ui's built-in Radix accessibility (ARIA roles, keyboard handling) -- don't override.
- Planned: vim-style keyboard navigation (j/k, Enter, /) -- implement as a layer on top of standard keyboard access, not as a replacement.

## Desktop-Specific Patterns

- Use Tauri's native dialog API (`@tauri-apps/plugin-dialog`) for folder pickers, confirmations, and alerts.
- Window title should reflect current state: "RepoTracker" or "RepoTracker -- Scanning..."
- System tray icon (optional, Phase 3+): minimal menu with "Open RepoTracker" and "Quit".
- No browser-style navigation (no back/forward, no URL bar). Use sidebar navigation.
- Loading states: use skeleton components from shadcn/ui, not spinners. Show progress counts ("12/35 repos scanned").

## Data-Dense View Rules

- Repo list uses TanStack Table with column resizing enabled.
- Default view: compact table rows (~36px height) with essential columns visible.
- Detailed view: card layout with expanded metadata (toggle between views).
- Status badges: small colored dots or pills, not large icons. Colors:
  - Synced: green
  - Ahead: blue
  - Behind: amber/yellow
  - Diverged: red
  - Local only: gray
  - Dirty working tree: orange dot overlay
- Truncate long text (repo paths, commit messages) with tooltip on hover.
- Sort indicators in column headers (ascending/descending arrows).

## Typography

- Use shadcn/ui's default font stack (Inter or system fonts).
- Monospace font for: commit hashes, branch names, file paths, port numbers.
- Font sizes: follow shadcn/ui's scale (`text-xs` through `text-xl`). Do not use arbitrary sizes.

## Spacing

- Follow shadcn/ui's spacing scale (Tailwind's default: 4px base unit).
- Consistent padding: `p-4` for panels, `p-2` for compact elements, `p-6` for modals/dialogs.
- Gap between list items: `gap-1` for compact, `gap-3` for card view.

## Color System

- Use shadcn/ui's semantic color tokens exclusively: `primary`, `secondary`, `muted`, `accent`, `destructive`.
- Status colors (sync status, CI, severity) use a custom palette layered on top of shadcn:
  - Success/synced: `hsl(142, 71%, 45%)` (green-600)
  - Warning/behind: `hsl(38, 92%, 50%)` (amber-500)
  - Error/diverged: `hsl(0, 84%, 60%)` (red-500)
  - Info/ahead: `hsl(217, 91%, 60%)` (blue-500)
  - Neutral/local-only: `hsl(0, 0%, 45%)` (gray-500)
- Define status colors as CSS custom properties in the theme so they adapt to dark/light mode.

## Icons

- Use Tabler Icons (`@tabler/icons-react`) for all icons.
- Size: 16px for inline/table icons, 20px for buttons and navigation, 24px for page headers.
- Stroke width: 1.5 (Tabler default) for consistency.
- Do not mix icon libraries -- Tabler only.

## Forms and Inputs

- Use shadcn/ui form components (Input, Select, Textarea, Switch, Checkbox).
- Validation: inline error messages below the field, red border on invalid.
- Settings panel: use sections with headers, not a single long form.
- Setup wizard: one step per screen, clear progress indicator (step dots or progress bar).

## Performance

- Virtualize the repo list if >100 items (use TanStack Virtual or similar).
- Lazy load heavy components (README preview, dependency check results).
- Debounce search input (300ms).
- Skeleton loading for initial data fetch -- never show a blank screen.
