import { useEffect, useState } from "react";
import { getConfig, setConfig } from "@/hooks/useConfig";
import { DEFAULT_HANDOFF_DIR, sanitizeHandoffDir } from "@/lib/repo-handoff";

export function GeneralSettings() {
	const [staleThreshold, setStaleThreshold] = useState("30");
	const [skipSyncHours, setSkipSyncHours] = useState("3");
	const [scanHistoryLimit, setScanHistoryLimit] = useState("10");
	const [sshRemoteHost, setSshRemoteHost] = useState("pendragon");
	const [handoffDir, setHandoffDir] = useState(DEFAULT_HANDOFF_DIR);
	const [handoffDirError, setHandoffDirError] = useState<string | null>(null);

	useEffect(() => {
		getConfig("stale_threshold_days").then((v) => {
			if (v) setStaleThreshold(v);
		});
		getConfig("skip_sync_hours").then((v) => {
			if (v) setSkipSyncHours(v);
		});
		getConfig("scan_history_limit").then((v) => {
			if (v) setScanHistoryLimit(v);
		});
		getConfig("ssh_remote_host").then((v) => {
			if (v) setSshRemoteHost(v);
		});
		getConfig("handoff_dir").then((v) => {
			if (v) setHandoffDir(sanitizeHandoffDir(v) ?? DEFAULT_HANDOFF_DIR);
		});
	}, []);

	function saveStaleThreshold() {
		const num = Number.parseInt(staleThreshold, 10);
		if (num > 0) {
			setConfig("stale_threshold_days", String(num));
		}
	}

	function saveSkipSyncHours() {
		const num = Number.parseInt(skipSyncHours, 10);
		if (!Number.isNaN(num) && num >= 0) {
			const clamped = Math.min(num, 168);
			setSkipSyncHours(String(clamped));
			setConfig("skip_sync_hours", String(clamped));
		}
	}

	function saveHistoryLimit() {
		const num = Number.parseInt(scanHistoryLimit, 10);
		if (num > 0) {
			setConfig("scan_history_limit", String(num));
		}
	}

	function saveSshRemoteHost() {
		const trimmed = sshRemoteHost.trim();
		if (trimmed.length > 0) {
			setConfig("ssh_remote_host", trimmed);
		}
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
		setConfig("handoff_dir", clean);
	}

	return (
		<section>
			<h3 className="mb-1 text-lg font-semibold">General</h3>
			<p className="mb-4 text-sm text-muted-foreground">Application preferences.</p>

			<div className="space-y-4">
				<div>
					<label htmlFor="stale-threshold" className="mb-1 block text-sm font-medium">
						Stale threshold (days)
					</label>
					<p className="mb-2 text-xs text-muted-foreground">
						Repos with no commits for this many days are marked as stale.
					</p>
					<input
						id="stale-threshold"
						type="number"
						min={1}
						max={365}
						value={staleThreshold}
						onChange={(e) => setStaleThreshold(e.target.value)}
						onBlur={saveStaleThreshold}
						className="w-24 rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
					/>
				</div>

				<div>
					<label htmlFor="skip-sync-hours" className="mb-1 block text-sm font-medium">
						Skip launch sync if synced within (hours)
					</label>
					<p className="mb-2 text-xs text-muted-foreground">
						Open straight to the dashboard if repos were synced within this window (0 = always sync
						on launch).
					</p>
					<input
						id="skip-sync-hours"
						type="number"
						min={0}
						max={168}
						value={skipSyncHours}
						onChange={(e) => setSkipSyncHours(e.target.value)}
						onBlur={saveSkipSyncHours}
						className="w-24 rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
					/>
				</div>

				<div>
					<label htmlFor="history-limit" className="mb-1 block text-sm font-medium">
						Scan history limit
					</label>
					<p className="mb-2 text-xs text-muted-foreground">
						Number of scan snapshots to keep per repository.
					</p>
					<input
						id="history-limit"
						type="number"
						min={1}
						max={100}
						value={scanHistoryLimit}
						onChange={(e) => setScanHistoryLimit(e.target.value)}
						onBlur={saveHistoryLimit}
						className="w-24 rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
					/>
				</div>

				<div>
					<label htmlFor="ssh-remote-host" className="mb-1 block text-sm font-medium">
						Remote SSH Host (Phase 1 stopgap)
					</label>
					<p className="mb-2 text-xs text-muted-foreground">
						SSH host alias used to pull Pendragon snapshots via repotracker scan.
					</p>
					<input
						id="ssh-remote-host"
						type="text"
						value={sshRemoteHost}
						onChange={(e) => setSshRemoteHost(e.target.value)}
						onBlur={saveSshRemoteHost}
						placeholder="pendragon"
						className="w-56 rounded-lg border border-border bg-card px-3 py-2 font-mono text-sm text-foreground outline-none focus:border-primary"
					/>
				</div>

				<div>
					<label htmlFor="handoff-dir" className="mb-1 block text-sm font-medium">
						AI handoff folder
					</label>
					<p className="mb-2 text-xs text-muted-foreground">
						Relative folder inside each repository where AI resolution handoffs are saved (created
						automatically if missing).
					</p>
					<input
						id="handoff-dir"
						type="text"
						value={handoffDir}
						onChange={(e) => setHandoffDir(e.target.value)}
						onBlur={saveHandoffDir}
						placeholder={DEFAULT_HANDOFF_DIR}
						className="w-64 rounded-lg border border-border bg-card px-3 py-2 font-mono text-sm text-foreground outline-none focus:border-primary"
					/>
					{handoffDirError && <p className="mt-1 text-xs text-destructive">{handoffDirError}</p>}
				</div>
			</div>
		</section>
	);
}
