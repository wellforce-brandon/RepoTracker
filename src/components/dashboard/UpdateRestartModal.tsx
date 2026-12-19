import { IconAlertTriangle, IconLoader2, IconRefresh } from "@tabler/icons-react";
import { V2Modal } from "@/components/ui/V2Modal";
import type { PendingRestartInfo } from "@/hooks/useUpdater";
import { cn } from "@/lib/cn";
import { describeRestartSource, RESTART_DELAY_OPTIONS } from "@/lib/updater-format";

interface UpdateRestartModalProps {
	open: boolean;
	pendingRestart: PendingRestartInfo | null;
	secondsLeft: number;
	isInstalling: boolean;
	onRestartNow: () => void;
	onDelay: (delaySecs: number) => void;
	onPostpone: () => void;
}

export function UpdateRestartModal({
	open,
	pendingRestart,
	secondsLeft,
	isInstalling,
	onRestartNow,
	onDelay,
	onPostpone,
}: UpdateRestartModalProps) {
	if (!open || !pendingRestart) return null;

	const clampedSeconds = Math.max(0, Math.min(pendingRestart.countdownSecs, secondsLeft));
	const progressPct =
		pendingRestart.countdownSecs > 0
			? Math.max(0, Math.min(100, (clampedSeconds / pendingRestart.countdownSecs) * 100))
			: 0;
	const urgent = clampedSeconds <= 3;
	const versionLabel = pendingRestart.previousVersion
		? `v${pendingRestart.previousVersion} to v${pendingRestart.version}`
		: `v${pendingRestart.version}`;

	return (
		<V2Modal
			open={open}
			title="Restart to Finish Update"
			subtitle={`RepoTracker ${versionLabel} is downloaded and ready to install`}
			maxWidthClass="max-w-md"
			dismissOnBackdrop={false}
			disableClose={isInstalling}
			onClose={onPostpone}
			footer={
				<div className="flex w-full flex-wrap items-center justify-between gap-2">
					<div className="flex flex-wrap items-center gap-1.5">
						<button type="button" disabled={isInstalling} onClick={onPostpone} className="rt-key">
							Later
						</button>
						{RESTART_DELAY_OPTIONS.map((option) => (
							<button
								key={option.seconds}
								type="button"
								disabled={isInstalling}
								onClick={() => onDelay(option.seconds)}
								className="rt-key"
							>
								{option.label}
							</button>
						))}
					</div>
					<button
						type="button"
						disabled={isInstalling}
						onClick={onRestartNow}
						className="rt-key-primary"
					>
						{isInstalling ? (
							<IconLoader2 size={14} className="animate-spin" />
						) : (
							<IconRefresh size={14} />
						)}
						{isInstalling ? "Installing..." : "Restart Now"}
					</button>
				</div>
			}
		>
			<div className="space-y-3">
				<div className="flex flex-wrap items-center gap-2">
					<span className="inline-flex items-center rounded-full border border-[var(--accent-dim)] bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--accent-ink)]">
						{describeRestartSource(pendingRestart.source)}
					</span>
					<span className="font-mono text-[11px] text-[var(--text-3)]">{versionLabel}</span>
				</div>

				<div className="rt-sunken space-y-2.5 p-3.5">
					<div className="flex items-start gap-2.5">
						{isInstalling ? (
							<IconLoader2
								size={18}
								className="mt-0.5 shrink-0 animate-spin text-[var(--accent)]"
							/>
						) : (
							<IconAlertTriangle
								size={18}
								className={cn(
									"mt-0.5 shrink-0",
									urgent ? "text-[var(--warning)]" : "text-[var(--accent)]",
								)}
							/>
						)}
						<div className="space-y-1 text-xs">
							<p className="font-medium text-[var(--text)]">
								{isInstalling
									? "Installing update and restarting RepoTracker..."
									: `RepoTracker will restart automatically in ${clampedSeconds}s.`}
							</p>
							<p className="text-[11px] text-[var(--text-2)]">
								Delaying or choosing Later keeps the signed update staged so you can restart from
								the top bar or Settings whenever you are ready.
							</p>
						</div>
					</div>

					<div className="h-1.5 overflow-hidden rounded-full bg-[var(--panel)]">
						<div
							className={cn(
								"h-full transition-all duration-300",
								urgent ? "bg-[var(--warning)]" : "bg-[var(--accent)]",
								isInstalling && "animate-pulse",
							)}
							style={{ width: `${isInstalling ? 100 : progressPct}%` }}
						/>
					</div>
				</div>

				{pendingRestart.releaseNotes && (
					<div className="rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3">
						<div className="mb-1 text-[11px] font-medium text-[var(--text-3)]">
							Release Notes (v{pendingRestart.version})
						</div>
						<pre className="max-h-28 overflow-y-auto whitespace-pre-wrap font-sans text-xs text-[var(--text)]">
							{pendingRestart.releaseNotes}
						</pre>
					</div>
				)}
			</div>
		</V2Modal>
	);
}
