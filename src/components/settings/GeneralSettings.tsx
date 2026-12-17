import { useEffect, useState } from "react";
import { getConfig, setConfig } from "@/hooks/useConfig";

export function GeneralSettings() {
	const [staleThreshold, setStaleThreshold] = useState("30");
	const [scanHistoryLimit, setScanHistoryLimit] = useState("10");
	const [sshRemoteHost, setSshRemoteHost] = useState("pendragon");

	useEffect(() => {
		getConfig("stale_threshold_days").then((v) => {
			if (v) setStaleThreshold(v);
		});
		getConfig("scan_history_limit").then((v) => {
			if (v) setScanHistoryLimit(v);
		});
		getConfig("ssh_remote_host").then((v) => {
			if (v) setSshRemoteHost(v);
		});
	}, []);

	function saveStaleThreshold() {
		const num = Number.parseInt(staleThreshold, 10);
		if (num > 0) {
			setConfig("stale_threshold_days", String(num));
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
			</div>
		</section>
	);
}
