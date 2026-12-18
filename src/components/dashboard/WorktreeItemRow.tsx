import { IconCheck, IconCopy, IconLock, IconTrash } from "@tabler/icons-react";
import { buildWorktreeCleanupCommand, type WorktreeBucket } from "@/types/cleanup";
import type { WorktreeState } from "@/types/snapshot";

interface WorktreeItemRowProps {
	wt: WorktreeState;
	bucket: WorktreeBucket;
	agentKind: string | null;
	canActLocally: boolean;
	deleteBranch: boolean;
	isConfirming: boolean;
	busy: boolean;
	anyBusy: boolean;
	copied: boolean;
	onStartConfirm: () => void;
	onCancelConfirm: () => void;
	onConfirmRemove: () => void;
	onCopyCmd: () => void;
}

export function WorktreeItemRow({
	wt,
	bucket,
	agentKind,
	canActLocally,
	deleteBranch,
	isConfirming,
	busy,
	anyBusy,
	copied,
	onStartConfirm,
	onCancelConfirm,
	onConfirmRemove,
	onCopyCmd,
}: WorktreeItemRowProps) {
	const dirty = wt.staged + wt.unstaged + wt.untracked + wt.conflicted;
	const isSafe = bucket === "safe_to_remove";

	return (
		<div className="rounded border border-border bg-card/60 px-2.5 py-1.5 text-xs">
			<div className="flex items-center justify-between gap-2">
				<span className="truncate font-mono font-medium">
					{wt.branch ?? (wt.head ? wt.head.slice(0, 8) : "(detached)")}
				</span>
				<div className="flex shrink-0 items-center gap-1">
					{agentKind && (
						<span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary">
							{agentKind}
						</span>
					)}
					{wt.is_main && (
						<span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
							main
						</span>
					)}
					{wt.locked && (
						<span className="inline-flex items-center gap-0.5 rounded bg-warning/20 px-1.5 py-0.5 text-[10px] text-warning">
							<IconLock size={10} />
							locked
						</span>
					)}
					{wt.prunable && (
						<span className="inline-flex items-center gap-0.5 rounded bg-destructive/20 px-1.5 py-0.5 text-[10px] text-destructive">
							<IconTrash size={10} />
							prunable
						</span>
					)}
					{wt.merged_into_default && (
						<span className="rounded bg-success/20 px-1.5 py-0.5 text-[10px] text-success">
							merged
						</span>
					)}
					{(wt.ahead_of_default ?? 0) > 0 && (
						<span className="rounded bg-warning/20 px-1.5 py-0.5 text-[10px] text-warning">
							+{wt.ahead_of_default}
						</span>
					)}
					{dirty > 0 && (
						<span className="rounded bg-warning/20 px-1.5 py-0.5 text-[10px] text-warning">
							{dirty} dirty
						</span>
					)}
				</div>
			</div>

			<div className="mt-0.5 flex items-center justify-between gap-2">
				<span className="truncate font-mono text-[11px] text-muted-foreground">{wt.path}</span>
				{isSafe && canActLocally && (
					<div className="flex shrink-0 items-center gap-1">
						{isConfirming ? (
							<>
								<button
									type="button"
									disabled={busy}
									onClick={onConfirmRemove}
									className="inline-flex items-center gap-0.5 rounded bg-destructive px-1.5 py-0.5 text-[10px] text-white"
								>
									<IconCheck size={10} />
									{busy ? "..." : "Confirm"}
								</button>
								<button
									type="button"
									onClick={onCancelConfirm}
									className="rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground"
								>
									Cancel
								</button>
							</>
						) : (
							<button
								type="button"
								disabled={anyBusy}
								onClick={onStartConfirm}
								className="inline-flex items-center gap-0.5 rounded border border-destructive/40 px-1.5 py-0.5 text-[10px] text-destructive hover:bg-destructive/10"
							>
								<IconTrash size={10} />
								{wt.prunable ? "Prune" : "Remove"}
							</button>
						)}
					</div>
				)}
				{isSafe && !canActLocally && (
					<button
						type="button"
						onClick={onCopyCmd}
						className="inline-flex shrink-0 items-center gap-0.5 rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground"
						title={buildWorktreeCleanupCommand(wt, deleteBranch)}
					>
						{copied ? <IconCheck size={10} /> : <IconCopy size={10} />}
						{copied ? "Copied" : "Copy cmd"}
					</button>
				)}
			</div>
		</div>
	);
}
