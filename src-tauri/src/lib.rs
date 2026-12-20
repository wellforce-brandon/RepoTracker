mod commands;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(commands::self_update::PendingDesktopUpdateState::default())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            commands::worker_jobs::spawn_local_agent_loop(app.handle().clone());
            tauri::async_runtime::spawn(async {
                let _ = tokio::task::spawn_blocking(|| {
                    if let Ok(cache_dir) =
                        repotracker_core::remote_plan_files::default_remote_plan_cache_dir()
                    {
                        let _ = repotracker_core::remote_plan_files::prune_stale_cache_entries(
                            &cache_dir,
                            repotracker_core::remote_plan_files::DEFAULT_CACHE_MAX_AGE_SECS,
                            repotracker_core::remote_plan_files::now_unix_secs(),
                        );
                    }
                })
                .await;
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::scan::scan_directories_sequential,
            commands::scan::scan_single_repo,
            commands::scan::list_repos_with_remotes,
            commands::snapshot::scan_local_snapshot,
            commands::snapshot::pull_ssh_snapshot,
            commands::worker::worker_get_config,
            commands::worker::worker_save_config,
            commands::worker::sync_scanner_setup_config,
            commands::worker::worker_toggle_repo_redaction,
            commands::worker::worker_toggle_repo_auto_fetch,
            commands::worker::worker_set_token,
            commands::worker::worker_clear_token,
            commands::worker::worker_fetch_machines,
            commands::worker::worker_fetch_repos,
            commands::worker::worker_fetch_attention,
            commands::worker::worker_fetch_history,
            commands::worker_admin::worker_create_pairing_code,
            commands::worker_admin::worker_list_pairing_codes,
            commands::worker_admin::worker_revoke_pairing_code,
            commands::worker_admin::worker_redeem_pairing_code,
            commands::worker_admin::worker_update_machine,
            commands::worker_admin::worker_list_mcp_tokens,
            commands::worker_admin::worker_create_mcp_token,
            commands::worker_admin::worker_revoke_mcp_token,
            commands::worker_admin::worker_revoke_machine_tokens,
            commands::worker_admin::worker_remove_machine,
            commands::worker_jobs::worker_create_remote_job,
            commands::worker_jobs::worker_list_remote_jobs,
            commands::worker_jobs::worker_get_remote_job,
            commands::worker_jobs::worker_cancel_remote_job,
            commands::worker_pins::worker_list_pinned_repos,
            commands::worker_pins::worker_pin_repos,
            commands::worker_pins::worker_unpin_repos,
            commands::worker_snooze::worker_fetch_attention_changes,
            commands::worker_snooze::worker_snooze_attention,
            commands::worker_snooze::worker_unsnooze_attention,
            commands::worker_snooze::worker_fetch_plans,
            commands::cleanup::inspect_stash_cmd,
            commands::cleanup::drop_stash_cmd,
            commands::cleanup::remove_safe_worktree_cmd,
            commands::cleanup::batch_remove_safe_worktrees_cmd,
            commands::cleanup::delete_merged_branch_cmd,
            commands::plans::update_plan_status_cmd,
            commands::plans::inspect_plan_cleanup_cmd,
            commands::plans::archive_plan_file_cmd,
            commands::plans::delete_plan_file_cmd,
            commands::plans::read_plan_file_cmd,
            commands::plans::open_plan_file_cmd,
            commands::plans::get_default_saved_files_dir_cmd,
            commands::plans::check_saved_files_dir_warning_cmd,
            commands::plans::save_remote_plan_copy_cmd,
            commands::plans::read_remote_plan_copy_cmd,
            commands::plans::open_saved_plan_file_cmd,
            commands::plans::reveal_saved_plan_folder_cmd,
            commands::prep::prep_scan_repo_cmd,
            commands::prep::prep_build_handoff_cmd,
            commands::prep::prep_launch_t3_cmd,
            commands::prep::prep_set_local_only_cmd,
            commands::prep::worker_fetch_prep_status,
            commands::prep::worker_update_prep_state,
            commands::tags::write_plan_tags_cmd,
            commands::tags::merge_plan_items_cmd,
            commands::tags::worker_fetch_tags,
            commands::tags::worker_fetch_tag_proposals,
            commands::tags::worker_resolve_tag_proposal,
            commands::tags::worker_set_plan_tags,
            commands::tags::worker_fetch_overlaps,
            commands::tags::worker_resolve_overlap,
            commands::github::fetch_github_repos,
            commands::github::fetch_github_plan_file_cmd,
            commands::github::check_gh_status,
            commands::github::check_environment_status,
            commands::pull_safety::review_repo_pull_safety_cmd,
            commands::pull_safety::safe_fast_forward_repo_cmd,
            commands::pull_safety::safe_stash_and_fast_forward_repo_cmd,
            commands::pull_safety::batch_safe_fast_forward_repos_cmd,
            commands::pull_safety::save_repo_handoff_file_cmd,
            commands::t3_launcher::detect_t3_launcher_cmd,
            commands::t3_launcher::launch_t3_handoff_cmd,
            commands::self_update::updater_get_pending_restart,
            commands::self_update::updater_confirm_restart,
            commands::self_update::updater_delay_restart,
            commands::self_update::updater_postpone_restart,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_app, event| {
            if let tauri::RunEvent::ExitRequested { .. } = event {
                std::process::exit(0);
            }
        });
}
