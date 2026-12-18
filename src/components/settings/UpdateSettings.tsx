import { IconCheck, IconDownload, IconRefresh, IconSparkles } from "@tabler/icons-react";
import type { UseUpdaterResult } from "@/hooks/useUpdater";
import { cn } from "@/lib/cn";
import { formatByteCount } from "@/lib/updater-format";
import { formatCacheAge } from "@/types/worker";

interface UpdateSettingsProps {
	updater: UseUpdaterResult;
}

export function UpdateSettings({ updater }: UpdateSettingsProps) {
	const {
		currentVersion,
		status,
		availableUpdate,
		downloadProgress,
		lastCheckedAt,
		error,
		checkForUpdates,
		installUpdate,
	} = updater;

	const isBusy = status === "checking" || status === "downloading" || status === "installing";

	return (
		<section>
			<h3 className="mb-1 text-lg font-semibold">Application Updates</h3>
			<p className="mb-4 text-sm text-muted-foreground">
				Check GitHub Releases for signed in-place updates.
			</p>

			<div className="space-y-4 rounded-lg border border-border bg-card p-4">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<div className="space-y-1">
						<div className="flex items-center gap-2">
							<span className="text-sm font-medium">
								Installed version:{" "}
								<code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
									{currentVersion ? `v${currentVersion}` : "..."}
								</code>
							</span>

							{status === "up_to_date" && (
								<span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 text-xs font-medium text-success">
									<IconCheck size={12} />
									Up to date
								</span>
							)}

							{status === "available" && availableUpdate && (
								<span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">
									<IconSparkles size={12} />v{availableUpdate.version} available
								</span>
							)}
						</div>

						{lastCheckedAt !== null && (
							<p className="text-xs text-muted-foreground">
								Last checked {formatCacheAge(lastCheckedAt)}
							</p>
						)}
					</div>

					<div className="flex items-center gap-2">
						<button
							type="button"
							disabled={isBusy}
							onClick={() => {
								void checkForUpdates(false);
							}}
							className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
						>
							<IconRefresh size={14} className={status === "checking" ? "animate-spin" : ""} />
							{status === "checking" ? "Checking..." : "Check for Updates"}
						</button>

						{status === "available" && availableUpdate && (
							<button
								type="button"
								disabled={isBusy}
								onClick={() => {
									void installUpdate();
								}}
								className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
							>
								<IconDownload size={14} />
								Update Now
							</button>
						)}
					</div>
				</div>

				{status === "available" && availableUpdate?.body && (
					<div className="rounded-md border border-border bg-background/60 p-3">
						<div className="mb-1 text-xs font-medium text-muted-foreground">
							Release Notes (v{availableUpdate.version})
						</div>
						<pre className="max-h-32 overflow-y-auto whitespace-pre-wrap font-sans text-xs text-foreground">
							{availableUpdate.body}
						</pre>
					</div>
				)}

				{(status === "downloading" || status === "installing") && downloadProgress && (
					<div className="space-y-1.5">
						<div className="flex items-center justify-between text-xs text-muted-foreground">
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
						<div className="h-2 overflow-hidden rounded-full bg-muted">
							<div
								className={cn(
									"h-full bg-primary transition-all",
									downloadProgress.percent === null && "animate-pulse",
								)}
								style={{ width: `${downloadProgress.percent ?? 100}%` }}
							/>
						</div>
					</div>
				)}

				{error && <p className="text-xs text-destructive">{error}</p>}
			</div>
		</section>
	);
}
