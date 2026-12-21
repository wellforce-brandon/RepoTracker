import {
	IconCheck,
	IconGitPullRequest,
	IconLoader2,
	IconShieldCheck,
	IconX,
} from "@tabler/icons-react";
import { ActionSafetyBanner } from "@/components/ui/ActionSafetyBanner";
import { useExperienceMode } from "@/hooks/useExperienceMode";
import type { BatchPullProgressPayload, BatchSafePullSummary } from "@/types/pull-safety";

interface RemoteMachineCount {
	machineId: string;
	displayName: string;
	count: number;
}

interface PullReviewBatchBarProps {
	totalSafeCount: number;
	localSelectedCount: number;
	remoteSelectedCount: number;
	remoteMachineBreakdown: RemoteMachineCount[];
	selectedNames: string[];
	confirmOpen: boolean;
	batchRunning: boolean;
	progress: BatchPullProgressPayload | null;
	summary: BatchSafePullSummary | null;
	batchError: string | null;
	onSelectAll: () => void;
	onClearSelection: () => void;
	onOpenConfirm: () => void;
	onCancelConfirm: () => void;
	onConfirmBatch: () => void;
	onDismissSummary: () => void;
}

export function PullReviewBatchBar({
	totalSafeCount,
	localSelectedCount,
	remoteSelectedCount,
	remoteMachineBreakdown,
	selectedNames,
	confirmOpen,
	batchRunning,
	progress,
	summary,
	batchError,
	onSelectAll,
	onClearSelection,
	onOpenConfirm,
	onCancelConfirm,
	onConfirmBatch,
	onDismissSummary,
}: PullReviewBatchBarProps) {
	const { isEveryday } = useExperienceMode();
	const selectedTotal = localSelectedCount + remoteSelectedCount;
	const remoteSummaryText = remoteMachineBreakdown
		.map((m) => `${m.displayName} (${m.count})`)
		.join(", ");
	const pct = progress
		? Math.min(
				100,
				Math.round(
					((progress.index + (progress.phase === "done" ? 1 : 0.4)) / Math.max(1, progress.total)) *
						100,
				),
			)
		: 0;

	return (
		<>
			{totalSafeCount > 0 && (
				<div className="space-y-1.5">
					<ActionSafetyBanner
						tone={remoteSelectedCount > 0 && localSelectedCount === 0 ? "runs_remote" : "safe_pull"}
						compact
						badgeLabel={
							remoteSelectedCount > 0 && localSelectedCount === 0
								? "Runs on remote computers"
								: "Safe · Downloads updates only"
						}
						description={
							isEveryday
								? "Only clean projects are updated. Folders with unsaved edits or conflicts are skipped automatically."
								: "Runs strict --ff-only on selected clean repos; dirty, colliding, and diverged repos are never modified."
						}
					/>
					<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-success/30 bg-success/10 px-3.5 py-2 text-xs">
						<div className="flex flex-wrap items-center gap-2 text-foreground">
							<IconShieldCheck size={15} className="text-success" />
							<span>
								{selectedTotal} of {totalSafeCount} safe {isEveryday ? "project(s)" : "repo(s)"}{" "}
								selected
								{localSelectedCount > 0 && remoteSelectedCount > 0
									? ` (${localSelectedCount} local, ${remoteSelectedCount} remote)`
									: remoteSelectedCount > 0
										? ` (remote: ${remoteSummaryText})`
										: ""}
							</span>
							<button type="button" onClick={onSelectAll} className="text-primary hover:underline">
								Select all
							</button>
							<button
								type="button"
								onClick={onClearSelection}
								className="text-muted-foreground hover:text-foreground hover:underline"
							>
								Clear
							</button>
						</div>
						<button
							type="button"
							disabled={selectedTotal === 0 || batchRunning}
							onClick={onOpenConfirm}
							className="inline-flex items-center gap-1.5 rounded-lg bg-success px-3 py-1.5 text-xs font-medium text-white hover:bg-success/90 disabled:opacity-50"
						>
							{batchRunning ? (
								<IconLoader2 size={14} className="animate-spin" />
							) : (
								<IconGitPullRequest size={14} />
							)}
							{isEveryday
								? `Update Safe Projects (${selectedTotal})`
								: `Fast-Forward Safe Repos (${selectedTotal})`}
						</button>
					</div>
				</div>
			)}

			{confirmOpen && (
				<div className="space-y-2 rounded-lg border border-success/40 bg-card p-3 text-xs">
					<div className="font-medium text-foreground">
						{isEveryday
							? localSelectedCount > 0 && remoteSelectedCount > 0
								? `Download updates for ${localSelectedCount} project(s) on this PC and queue updates for ${remoteSummaryText}?`
								: remoteSelectedCount > 0
									? `Queue safe updates on ${remoteSummaryText}?`
									: `Download updates for ${localSelectedCount} clean project(s) on this PC?`
							: localSelectedCount > 0 && remoteSelectedCount > 0
								? `Run strict --ff-only on ${localSelectedCount} local repo(s) and queue remote safe fast-forward for ${remoteSummaryText}?`
								: remoteSelectedCount > 0
									? `Queue remote safe fast-forward (--ff-only) for ${remoteSummaryText}?`
									: `Run strict --ff-only on ${localSelectedCount} clean local repo(s)?`}{" "}
						{isEveryday
							? "Projects with unsaved edits or conflicts will not be touched."
							: "Dirty, colliding, and diverged repos will not be touched."}
					</div>
					<div className="font-mono text-[11px] text-muted-foreground">
						{selectedNames.slice(0, 8).join(", ")}
						{selectedNames.length > 8 ? ` and ${selectedNames.length - 8} more` : ""}
					</div>
					<div className="flex items-center gap-2">
						<button
							type="button"
							onClick={onConfirmBatch}
							className="inline-flex items-center gap-1 rounded bg-success px-3 py-1 text-xs font-medium text-white hover:bg-success/90"
						>
							<IconCheck size={13} />
							{isEveryday ? "Confirm Safe Updates" : "Confirm Batch Fast-Forward"}
						</button>
						<button
							type="button"
							onClick={onCancelConfirm}
							className="rounded border border-border px-3 py-1 text-xs text-muted-foreground hover:text-foreground"
						>
							Cancel
						</button>
					</div>
				</div>
			)}

			{batchRunning && progress && (
				<div className="space-y-1.5 rounded-lg border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-xs">
					<div className="flex items-center justify-between text-primary">
						<span className="inline-flex items-center gap-1.5 font-medium">
							<IconLoader2 size={13} className="animate-spin" />
							{progress.phase === "done" ? "Updated" : "Checking & pulling"} {progress.name}
						</span>
						<span className="font-mono">
							{progress.index + 1} / {progress.total}
						</span>
					</div>
					<div className="h-1.5 w-full overflow-hidden rounded-full bg-primary/20">
						<div
							className="h-full bg-primary transition-all duration-300"
							style={{ width: `${pct}%` }}
						/>
					</div>
				</div>
			)}

			{summary && (
				<div className="space-y-1.5 rounded-lg border border-border bg-card px-3.5 py-2.5 text-xs">
					<div className="flex items-center justify-between">
						<span className="font-medium text-foreground">
							Batch result: {summary.pulled_count} pulled, {summary.skipped_count} skipped,{" "}
							{summary.error_count} error(s)
						</span>
						<button
							type="button"
							aria-label="Dismiss batch summary"
							onClick={onDismissSummary}
							className="text-muted-foreground hover:text-foreground"
						>
							<IconX size={14} />
						</button>
					</div>
					<ul className="max-h-28 space-y-0.5 overflow-auto font-mono text-[11px]">
						{summary.results.map((r) => (
							<li key={r.path} className="truncate text-muted-foreground">
								[{r.status}] {r.name}: {r.message}
							</li>
						))}
					</ul>
				</div>
			)}

			{batchError && (
				<div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
					{batchError}
				</div>
			)}
		</>
	);
}
