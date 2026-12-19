# Intent: Remote plans cannot be read or saved locally from RepoTracker

- **Status:** Draft
- **Originator:** Brandon
- **Captured:** 2026-12-19
- **Approved by:**

## Problem

RepoTracker aggregates Markdown plans across all enrolled machines, so a user sitting at one machine can see plans that only live on another machine. Today, when a user clicks a plan that is not cloned on the current machine, the inspector blocks viewing and opening it with the message: "Clone locally to view, open in default app, or review in T3 Code."

For example, while triaging plans on a Windows desktop, Brandon saw `Plan: Caravail v1` (`caravail`, `tasks/2026-12-08-caravail-app-plan.md`) listed from another host. He wanted to read the plan in RepoTracker's Markdown viewer or open it in his local Markdown editor without having to clone the entire repository onto the current machine first.

## Proposed outcome

When viewing a plan that does not exist in a local clone on the current machine:

1. The user can view the remote plan's Markdown content directly inside RepoTracker's built-in viewer (cached locally for viewing).
2. The user can click "Save Locally" to copy the Markdown file into a configurable local folder (for example, `C:\Users\B_StL\OneDrive\Documents\RepoTracker\Files`), after which they can open that local copy in their default Markdown app or refresh it later when the remote copy changes.
3. Both committed plans and uncommitted draft plans on remote machines can be retrieved without requiring manual file copying or cloning the full repository.
4. Locally cached or saved copies of remote plans are clearly labeled as read-only copies so the user never mistakes a local copy for a live file in a cloned repository.

## Affected users and systems

- **Users:** Brandon (single-operator multi-machine workflow across Windows and remote hosts), whenever reviewing or triaging plans across machines.
- **Systems:** RepoTracker desktop app (Plans view, Plan viewer, Settings), enrolled remote machines reporting plans, and the shared sync/coordination layer between machines (plus GitHub for committed plans where available).

## Constraints

- Must work with RepoTracker's existing local desktop installation and local filesystem access.
- Must respect existing per-machine privacy and remote-action controls (redacted repositories and machines that opt out of remote actions must not expose file contents).
- Saved files must land in a user-configurable local directory (such as a OneDrive Documents subfolder) without causing RepoTracker's repository scanner to treat that folder as a code repository.
- No manual per-machine setup scripts required for normal operation.

## Out of scope

- Editing a remote plan from another machine and writing changes back to the remote repository (status updates, tag writes, and merges remain local-clone actions).
- Launching a local T3 Code audit thread against a repository that is not cloned locally.
- Pulling non-Markdown files or arbitrary files outside discovered plan files.
- Automatic background mirroring of every remote plan on disk without user action.

## Open questions

- Should saved remote files in the configured folder stay grouped by machine and repository name (to prevent filename collisions), or use a flatter naming convention?
- When a plan exists on multiple remote hosts with different modification times, should RepoTracker always fetch from the newest online host automatically or let the user choose which host to pull from?
- Should cached view copies expire automatically after a set period (for example, 7 or 30 days), while explicitly saved copies in the user's `Files` folder persist until manually deleted?

## Lessons Learned / Gotchas

(Filled in after the work ships. Route anything generalizable to LL-G with `/add-lesson`.)
