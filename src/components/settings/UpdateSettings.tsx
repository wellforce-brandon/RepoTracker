import { IconCheck, IconDownload, IconRefresh, IconSparkles } from "@tabler/icons-react";
import { useEffect, useId, useState } from "react";
import type { UseUpdaterResult } from "@/hooks/useUpdater";
import { cn } from "@/lib/cn";
import { formatByteCount, formatDelayRemaining } from "@/lib/updater-format";
import { formatCacheAge } from "@/types/worker";

interface UpdateSettingsProps {
	updater: UseUpdaterResult;
}

export function UpdateSettings({ updater }: UpdateSettingsProps) {
	const enforceId = useId();
	const {
		currentVersion,
		status,
		availableUpdate,
		downloadProgress,
		lastCheckedAt,
		error,
		enforceAutoUpdate,
		pendingRestart,
		restartDelayedUntil,
		setEnforceAutoUpdate,
		checkForUpdates,
		installUpdate,
		confirmRestartNow,
	} = updater;

	const [nowMs, setNowMs] = useState(() => Date.now());

	useEffect(() => {
		if (restartDelayedUntil === null) return;
		setNowMs(Date.now());
		const id = window.setInterval(() => setNowMs(Date.now()), 1000);
		return () => window.clearInterval(id);
	}, [restartDelayedUntil]);

	const isBusy = status === "checking" || status === "downloading" || status === "installing";
	const hasPendingRestart = pendingRestart !== null;

	return (
		<section className="space-y-4">
			<p className="text-xs text-[var(--text-2)]">
				Check GitHub Releases for signed in-place updates.
			</p>

			<div className="rt-sunken space-y-4 p-4">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<div className="space-y-1">
						<div className="flex flex-wrap items-center gap-2">
							<span className="text-sm font-medium text-[var(--text)]">
								Installed version:{" "}
								<code className="rounded border border-[var(--line)] bg-[var(--panel)] px-1.5 py-0.5 font-mono text-xs">
									{currentVersion ? `v${currentVersion}` : "..."}
								</code>
							</span>

							{status === "up_to_date" && (
								<span className="inline-flex items-center gap-1 rounded-full border border-[var(--success)]/35 bg-[var(--success)]/12 px-2 py-0.5 text-xs font-medium text-[var(--success)]">
									<IconCheck size={12} />
									Up to date
								</span>
							)}

							{status === "available" && availableUpdate && (
								<span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-dim)] bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-medium text-[var(--accent-ink)]">
									<IconSparkles size={12} />v{availableUpdate.version} available
								</span>
							)}

							{status === "ready_to_restart" && pendingRestart && (
								<span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-dim)] bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-medium text-[var(--accent-ink)]">
									<IconSparkles size={12} />v{pendingRestart.version} ready to restart
								</span>
							)}

							{enforceAutoUpdate && (
								<span className="inline-flex items-center gap-1 rounded-full border border-[var(--info)]/35 bg-[var(--info)]/12 px-2 py-0.5 font-mono text-[10.5px] font-medium text-[var(--info)]">
									Auto-update active
								</span>
							)}
						</div>

						{lastCheckedAt !== null && (
							<p className="text-xs text-[var(--text-3)]">
								Last checked {formatCacheAge(lastCheckedAt)}
							</p>
						)}
					</div>

					<div className="flex items-center gap-2">
						<button
							type="button"
							disabled={isBusy || hasPendingRestart}
							onClick={() => {
								void checkForUpdates(false);
							}}
							className="rt-key"
						>
							<IconRefresh size={14} className={status === "checking" ? "animate-spin" : ""} />
							{status === "checking" ? "Checking..." : "Check for Updates"}
						</button>

						{status === "ready_to_restart" && pendingRestart ? (
							<button
								type="button"
								disabled={isBusy}
								onClick={() => {
									void confirmRestartNow();
								}}
								className="rt-key-primary"
							>
								<IconRefresh size={14} />
								Restart & Install Now
							</button>
						) : (
							status === "available" &&
							availableUpdate && (
								<button
									type="button"
									disabled={isBusy}
									onClick={() => {
										void installUpdate("manual");
									}}
									className="rt-key-primary"
								>
									<IconDownload size={14} />
									Update Now
								</button>
							)
						)}
					</div>
				</div>

				{status === "ready_to_restart" && pendingRestart && (
					<div className="rounded-lg border border-[var(--accent-dim)] bg-[var(--accent-soft)] p-3 text-xs text-[var(--accent-ink)]">
						{restartDelayedUntil !== null
							? `Update v${pendingRestart.version} is staged. Restart reminder will return in ${formatDelayRemaining(restartDelayedUntil, nowMs)}.`
							: `Update v${pendingRestart.version} is downloaded and staged. Restart when ready to finish installing.`}
					</div>
				)}

				<label
					htmlFor={enforceId}
					className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3 text-xs"
				>
					<input
						id={enforceId}
						type="checkbox"
						checked={enforceAutoUpdate}
						onChange={(e) => {
							void setEnforceAutoUpdate(e.target.checked);
						}}
						className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
					/>
					<span className="space-y-0.5">
						<span className="block font-semibold text-[var(--text)]">Enforce Auto-Update</span>
						<span className="block text-[11px] text-[var(--text-3)]">
							Automatically download signed releases and show a 10-second restart countdown to
							install and relaunch RepoTracker (checks on launch and every 15 minutes).
						</span>
					</span>
				</label>

				{status === "available" && availableUpdate?.body && (
					<div className="rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3">
						<div className="mb-1 text-xs font-medium text-[var(--text-3)]">
							Release Notes (v{availableUpdate.version})
						</div>
						<pre className="max-h-32 overflow-y-auto whitespace-pre-wrap font-sans text-xs text-[var(--text)]">
							{availableUpdate.body}
						</pre>
					</div>
				)}

				{(status === "downloading" || status === "installing") && downloadProgress && (
					<div className="space-y-1.5">
						<div className="flex items-center justify-between text-xs text-[var(--text-2)]">
							<span>
								{status === "installing"
									? "Installing update and restarting..."
									: "Downloading signed installer..."}
							</span>
							<span className="font-mono">
								{formatByteCount(downloadProgress.downloaded)}
								{downloadProgress.total !== null
									? ` / ${formatByteCount(downloadProgress.total)}`
									: ""}
								{downloadProgress.percent !== null ? ` (${downloadProgress.percent}%)` : ""}
							</span>
						</div>
						<div className="rt-sunken h-2 overflow-hidden rounded-full">
							<div
								className={cn(
									"h-full bg-[var(--accent)] transition-all",
									downloadProgress.percent === null && "animate-pulse",
								)}
								style={{ width: `${downloadProgress.percent ?? 100}%` }}
							/>
						</div>
					</div>
				)}

				{error && <p className="text-xs text-[var(--danger)]">{error}</p>}
			</div>
		</section>
	);
}
