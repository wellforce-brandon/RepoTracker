# Manage Connected Machines & Pairing

Use this workflow when Brandon wants to inspect connected hosts, enroll a new Windows or Linux machine into RepoTracker, revoke a compromised token, remove a decommissioned host, or tune server attention thresholds.

## Onboarding a New Machine
1. Call `list_machines` to inspect existing machine IDs and avoid slug collisions.
2. Call `create_pairing_code` with optional `suggested_machine_id`, `suggested_display_name`, and `expires_minutes` (default 60).
3. Give Brandon the generated `RT-XXXX-XXXX-XXXX` code and exact instructions:
   - **Desktop app**: Open Onboarding Wizard (or **Settings -> Worker Sync -> Pair with Pairing Code**) and paste the Worker URL + code.
   - **Headless CLI**: Run `repotracker pair https://repotracker.repotracker-worker.workers.dev <CODE>` followed by `repotracker scan --push`.
4. After Brandon confirms the new machine paired, verify it appears in `list_machines`.

## Auditing & Revoking Access
- Call `list_pairing_codes` to see pending, used, and expired codes (`code_id` and masked `code_hint` only).
- Call `revoke_pairing_code` with `code_id` to cancel an unused code.
- Call `revoke_machine_tokens` with `machine_id` to immediately revoke D1-issued bearer tokens. If `has_static_env_token` is `true`, remind Brandon that the host also has a static hash in Wrangler secret `MACHINE_TOKENS_JSON`.
- Call `update_machine` to rename `display_name` or adjust `scan_interval_secs`.
- Always ask for explicit user confirmation before calling `remove_machine` with `confirm: true` (it deletes stored snapshots and attention items for that host).

## Tuning Attention Rules
- Call `get_attention_config` to inspect active day/commit thresholds.
- Call `update_attention_config` to adjust thresholds and recompute server attention items immediately.
