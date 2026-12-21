import { IconWand } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { getConfig, setConfig } from "@/hooks/useConfig";
import { useExperienceMode } from "@/hooks/useExperienceMode";
import { DEFAULT_HANDOFF_DIR, sanitizeHandoffDir } from "@/lib/repo-handoff";
import { syncScannerSetupConfig } from "@/lib/tauri";
import { SavedFilesSettingsCard } from "./SavedFilesSettingsCard";

interface GeneralSettingsProps {
	onRerunWizard?: () => void;
}

export function GeneralSettings({ onRerunWizard }: GeneralSettingsProps) {
	const { isEveryday } = useExperienceMode();
	const [staleThreshold, setStaleThreshold] = useState("30");
	const [skipSyncHours, setSkipSyncHours] = useState("3");
	const [scanHistoryLimit, setScanHistoryLimit] = useState("10");
	const [sshRemoteHost, setSshRemoteHost] = useState("");
	const [personalOwners, setPersonalOwners] = useState("");
	const [handoffDir, setHandoffDir] = useState(DEFAULT_HANDOFF_DIR);
	const [handoffDirError, setHandoffDirError] = useState<string | null>(null);
	const [savedNote, setSavedNote] = useState<string | null>(null);

	useEffect(() => {
		void getConfig("stale_threshold_days").then((v) => {
			if (v) setStaleThreshold(v);
		});
		void getConfig("skip_sync_hours").then((v) => {
			if (v) setSkipSyncHours(v);
		});
		void getConfig("scan_history_limit").then((v) => {
			if (v) setScanHistoryLimit(v);
		});
		void getConfig("ssh_remote_host").then((v) => {
			setSshRemoteHost(v?.trim() ?? "");
		});
		void Promise.all([getConfig("personal_owners"), getConfig("gh_username")]).then(
			([owners, ghUser]) => {
				if (owners?.trim()) {
					setPersonalOwners(owners.trim());
				} else if (ghUser?.trim()) {
					setPersonalOwners(ghUser.trim());
				}
			},
		);
		void getConfig("handoff_dir").then((v) => {
			if (v) setHandoffDir(sanitizeHandoffDir(v) ?? DEFAULT_HANDOFF_DIR);
		});
	}, []);

	function flashSaved() {
		setSavedNote("Saved automatically");
		window.setTimeout(() => setSavedNote(null), 1500);
	}

	function saveStaleThreshold() {
		const num = Number.parseInt(staleThreshold, 10);
		if (num > 0) {
			void setConfig("stale_threshold_days", String(num));
			flashSaved();
		}
	}

	function saveSkipSyncHours() {
		const num = Number.parseInt(skipSyncHours, 10);
		if (!Number.isNaN(num) && num >= 0) {
			const clamped = Math.min(num, 168);
			setSkipSyncHours(String(clamped));
			void setConfig("skip_sync_hours", String(clamped));
			flashSaved();
		}
	}

	function saveHistoryLimit() {
		const num = Number.parseInt(scanHistoryLimit, 10);
		if (num > 0) {
			void setConfig("scan_history_limit", String(num));
			flashSaved();
		}
	}

	function saveSshRemoteHost() {
		const trimmed = sshRemoteHost.trim();
		setSshRemoteHost(trimmed);
		void setConfig("ssh_remote_host", trimmed);
		flashSaved();
	}

	function savePersonalOwners() {
		const list = personalOwners
			.split(",")
			.map((s) => s.trim().toLowerCase())
			.filter((s) => s.length > 0);
		const normalized = list.join(", ");
		setPersonalOwners(normalized);
		void setConfig("personal_owners", normalized);
		if (list.length > 0) {
			void syncScannerSetupConfig({ personalOwners: list }).catch(() => {
				// Best-effort sync to CLI config.json
			});
		}
		flashSaved();
	}

	function saveHandoffDir() {
		const clean = sanitizeHandoffDir(handoffDir);
		if (!clean) {
			setHandoffDirError(
				"Enter a relative folder inside each repo (no '..', drive letters, or '.git').",
			);
			return;
		}
		setHandoffDirError(null);
		setHandoffDir(clean);
		void setConfig("handoff_dir", clean);
		flashSaved();
	}

	const advancedOptionFields = (
		<>
			<div className={isEveryday ? "space-y-1.5" : "rt-sunken space-y-1.5 p-3"}>
				<label htmlFor="ssh-remote-host" className="block text-xs font-semibold text-[var(--text)]">
					Remote SSH host alias
				</label>
				<input
					id="ssh-remote-host"
					type="text"
					value={sshRemoteHost}
					onChange={(e) => setSshRemoteHost(e.target.value)}
					onBlur={saveSshRemoteHost}
					placeholder="my-linux-host (optional)"
					className="rt-input w-full px-2.5 font-mono"
				/>
				<p className="text-[11px] text-[var(--text-3)]">
					Optional SSH host alias shown when Worker sync is off. Leave blank to hide.
				</p>
			</div>
			<div className={isEveryday ? "space-y-1.5" : "rt-sunken space-y-1.5 p-3"}>
				<label htmlFor="handoff-dir" className="block text-xs font-semibold text-[var(--text)]">
					AI handoff folder
				</label>
				<input
					id="handoff-dir"
					type="text"
					value={handoffDir}
					onChange={(e) => setHandoffDir(e.target.value)}
					onBlur={saveHandoffDir}
					placeholder={DEFAULT_HANDOFF_DIR}
					className="rt-input w-full px-2.5 font-mono"
				/>
				<p className="text-[11px] text-[var(--text-3)]">
					Relative folder inside each repo where AI resolution handoffs are saved.
				</p>
				{handoffDirError && <p className="text-[11px] text-[var(--danger)]">{handoffDirError}</p>}
			</div>
		</>
	);

	return (
		<section className="space-y-4">
			<div className="flex items-center justify-between">
				<p className="text-xs text-[var(--text-2)]">Changes persist on blur.</p>
				{savedNote && (
					<span className="rounded-full border border-[var(--success)]/35 bg-[var(--success)]/12 px-2 py-0.5 font-mono text-[10px] text-[var(--success)]">
						{savedNote}
					</span>
				)}
			</div>

			<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
				<div className="rt-sunken space-y-1.5 p-3">
					<label
						htmlFor="stale-threshold"
						className="block text-xs font-semibold text-[var(--text)]"
					>
						Stale threshold (days)
					</label>
					<input
						id="stale-threshold"
						type="number"
						min={1}
						max={365}
						value={staleThreshold}
						onChange={(e) => setStaleThreshold(e.target.value)}
						onBlur={saveStaleThreshold}
						className="rt-input w-28 px-2.5"
					/>
					<p className="text-[11px] text-[var(--text-3)]">
						Repos idle longer than this mark stale.
					</p>
				</div>

				<div className="rt-sunken space-y-1.5 p-3">
					<label
						htmlFor="skip-sync-hours"
						className="block text-xs font-semibold text-[var(--text)]"
					>
						Skip launch sync (hours)
					</label>
					<input
						id="skip-sync-hours"
						type="number"
						min={0}
						max={168}
						value={skipSyncHours}
						onChange={(e) => setSkipSyncHours(e.target.value)}
						onBlur={saveSkipSyncHours}
						className="rt-input w-28 px-2.5"
					/>
					<p className="text-[11px] text-[var(--text-3)]">0 always runs a full launch sync.</p>
				</div>

				<div className="rt-sunken space-y-1.5 p-3">
					<label htmlFor="history-limit" className="block text-xs font-semibold text-[var(--text)]">
						Scan history limit
					</label>
					<input
						id="history-limit"
						type="number"
						min={1}
						max={100}
						value={scanHistoryLimit}
						onChange={(e) => setScanHistoryLimit(e.target.value)}
						onBlur={saveHistoryLimit}
						className="rt-input w-28 px-2.5"
					/>
					<p className="text-[11px] text-[var(--text-3)]">Snapshots retained per project.</p>
				</div>

				<div className="rt-sunken space-y-1.5 p-3">
					<label
						htmlFor="personal-owners"
						className="block text-xs font-semibold text-[var(--text)]"
					>
						Personal GitHub owner(s)
					</label>
					<input
						id="personal-owners"
						type="text"
						value={personalOwners}
						onChange={(e) => setPersonalOwners(e.target.value)}
						onBlur={savePersonalOwners}
						placeholder="your-github-username"
						className="rt-input w-full px-2.5 font-mono"
					/>
					<p className="text-[11px] text-[var(--text-3)]">
						Comma-separated GitHub usernames treated as personal projects.
					</p>
				</div>

				<SavedFilesSettingsCard onSaved={flashSaved} />

				{isEveryday ? (
					<details className="rt-sunken p-3 sm:col-span-2">
						<summary className="cursor-pointer select-none text-xs font-semibold text-[var(--text)]">
							Advanced options (SSH fallback & AI handoff folder)
						</summary>
						<div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">{advancedOptionFields}</div>
					</details>
				) : (
					advancedOptionFields
				)}

				{onRerunWizard && (
					<div className="rt-sunken flex items-center justify-between gap-3 p-3 sm:col-span-2">
						<div>
							<div className="text-xs font-semibold text-[var(--text)]">
								First-Time Setup Wizard
							</div>
							<p className="text-[11px] text-[var(--text-3)]">
								Re-run the guided walkthrough to add directories, connect GitHub, or pair a Worker.
							</p>
						</div>
						<button
							type="button"
							onClick={onRerunWizard}
							className="rt-key inline-flex shrink-0 items-center gap-1.5"
						>
							<IconWand size={14} />
							Run Setup Wizard
						</button>
					</div>
				)}
			</div>
		</section>
	);
}
