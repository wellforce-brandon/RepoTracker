import { IconAlertTriangle, IconArchive, IconCheck, IconGitPullRequest } from "@tabler/icons-react";
import type { PullSafetyReport } from "@/types/pull-safety";

interface PullSafetyActionsProps {
	report: PullSafetyReport;
	canActLocally: boolean;
	busyAction: "recheck" | "ff" | "stash" | null;
	confirmMode: "ff" | "stash" | null;
	onSetConfirmMode: (mode: "ff" | "stash" | null) => void;
	onConfirmPull: (mode: "ff" | "stash") => void;
}

export function PullSafetyActions({
	report,
	canActLocally,
	busyAction,
	confirmMode,
	onSetConfirmMode,
	onConfirmPull,
}: PullSafetyActionsProps) {
	const disabledVerdict =
		report.verdict === "blocked_collision" ||
		report.verdict === "blocked_conflict" ||
		report.verdict === "diverged_unpushed" ||
		report.verdict === "not_on_default_branch";

	return (
		<>
			{disabledVerdict && (
				<div className="flex items-start gap-2 rounded border border-warning/30 bg-warning/10 px-2.5 py-2 text-[11px] text-warning">
					<IconAlertTriangle size={14} className="mt-0.5 shrink-0" />
					<span>
						Automatic pull is disabled to protect local work. Review the listed files or branch
						state in git before pulling.
					</span>
				</div>
			)}

			{canActLocally &&
				report.verdict === "safe_fast_forward" &&
				report.safe_to_ff &&
				(confirmMode === "ff" ? (
					<div className="space-y-2 rounded border border-success/40 bg-success/10 p-2.5 text-xs">
						<div className="text-foreground">
							Fast-forward to <code className="font-mono">{report.target_ref ?? "origin"}</code>?
							Only strict <code className="font-mono">--ff-only</code> will run; non-overlapping
							local files remain untouched.
						</div>
						<div className="flex items-center gap-2">
							<button
								type="button"
								disabled={busyAction !== null}
								onClick={() => onConfirmPull("ff")}
								className="inline-flex items-center gap-1 rounded bg-success px-2.5 py-1 text-xs font-medium text-white hover:bg-success/90 disabled:opacity-50"
							>
								<IconCheck size={13} />
								{busyAction === "ff" ? "Pulling..." : "Confirm Fast-Forward"}
							</button>
							<button
								type="button"
								disabled={busyAction !== null}
								onClick={() => onSetConfirmMode(null)}
								className="rounded border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground"
							>
								Cancel
							</button>
						</div>
					</div>
				) : (
					<button
						type="button"
						disabled={busyAction !== null}
						onClick={() => onSetConfirmMode("ff")}
						className="inline-flex items-center gap-1.5 rounded bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
					>
						<IconGitPullRequest size={14} />
						Fast-Forward to {report.target_ref ?? "origin"}
					</button>
				))}

			{canActLocally &&
				report.verdict === "needs_stash_non_overlapping" &&
				(confirmMode === "stash" ? (
					<div className="space-y-2 rounded border border-warning/40 bg-warning/10 p-2.5 text-xs">
						<div className="text-foreground">
							Save {report.local_staged_files.length} staged, {report.local_modified_files.length}{" "}
							modified, and {report.local_untracked_files.length} untracked file(s) to{" "}
							<code className="font-mono">git stash list</code> before fast-forwarding? Your stash
							will NOT be dropped or auto-popped.
						</div>
						<div className="flex items-center gap-2">
							<button
								type="button"
								disabled={busyAction !== null}
								onClick={() => onConfirmPull("stash")}
								className="inline-flex items-center gap-1 rounded bg-warning px-2.5 py-1 text-xs font-medium text-black hover:bg-warning/90 disabled:opacity-50"
							>
								<IconArchive size={13} />
								{busyAction === "stash" ? "Stashing & Pulling..." : "Confirm Stash & Pull"}
							</button>
							<button
								type="button"
								disabled={busyAction !== null}
								onClick={() => onSetConfirmMode(null)}
								className="rounded border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground"
							>
								Cancel
							</button>
						</div>
					</div>
				) : (
					<button
						type="button"
						disabled={busyAction !== null}
						onClick={() => onSetConfirmMode("stash")}
						className="inline-flex items-center gap-1.5 rounded border border-warning/50 bg-warning/15 px-3 py-1.5 text-xs font-medium text-warning hover:bg-warning/25 disabled:opacity-50"
					>
						<IconArchive size={14} />
						Safety Stash & Fast-Forward
					</button>
				))}
		</>
	);
}
