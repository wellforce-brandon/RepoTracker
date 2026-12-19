import { IconChevronRight, IconServer } from "@tabler/icons-react";
import type { RepoRow } from "@/hooks/useRepos";
import type { QueueRemoteT3HandoffArgs } from "@/hooks/useT3HandoffLaunch";
import { cn } from "@/lib/cn";
import type { PullReviewItem } from "@/types/pull-review";
import { getVerdictMeta, type VerdictTone } from "@/types/pull-safety";
import { PullHandoffBar } from "./PullHandoffBar";

interface PullReviewRowProps {
	item: PullReviewItem;
	showMachine: boolean;
	canQueueRemote: boolean;
	selected: boolean;
	disabled: boolean;
	onToggleSelect: (key: string) => void;
	onInspect: (repo: RepoRow, machineId: string) => void;
	onQueueRemoteT3Handoff?: (args: QueueRemoteT3HandoffArgs) => Promise<unknown>;
}

export function pullReviewSelectionKey(item: PullReviewItem): string {
	return `${item.machineId}:${item.isLocal ? (item.repo.localPath ?? "") : (item.repo.repoKey ?? "")}`;
}

const BADGE_CLS: Record<VerdictTone, string> = {
	success: "bg-success/20 text-success",
	warning: "bg-warning/20 text-warning",
	destructive: "bg-destructive/20 text-destructive",
	muted: "bg-muted text-muted-foreground",
};

export function PullReviewRow({
	item,
	showMachine,
	canQueueRemote,
	selected,
	disabled,
	onToggleSelect,
	onInspect,
	onQueueRemoteT3Handoff,
}: PullReviewRowProps) {
	const meta = getVerdictMeta(item.verdict);
	const report = item.repo.pullSafety;
	const canCheck =
		item.bucket === "safe_fast_forward" &&
		(item.isLocal ? Boolean(item.repo.localPath) : canQueueRemote && Boolean(item.repo.repoKey));
	const selKey = pullReviewSelectionKey(item);

	const collidingCount =
		(report?.overlapping_local_files.length ?? 0) + (report?.merge_tree_conflicts.length ?? 0);
	const trackedDirtyCount =
		(report?.local_staged_files.length ?? 0) + (report?.local_modified_files.length ?? 0);
	const untrackedCount = report?.local_untracked_files.length ?? 0;

	return (
		<div className="flex items-start gap-3 px-4 py-2.5 transition-colors hover:bg-muted/40">
			<div className="flex h-5 w-5 shrink-0 items-center justify-center pt-0.5">
				{canCheck ? (
					<input
						type="checkbox"
						aria-label={`Select ${item.repo.name} for fast-forward`}
						checked={selected}
						disabled={disabled}
						onChange={() => onToggleSelect(selKey)}
						className="h-3.5 w-3.5 rounded border-border accent-primary"
					/>
				) : (
					<span className="h-1.5 w-1.5 rounded-full bg-border" />
				)}
			</div>

			<button
				type="button"
				onClick={() => onInspect(item.repo, item.machineId)}
				className="flex min-w-0 flex-1 items-start justify-between gap-3 text-left"
			>
				<div className="min-w-0 flex-1 space-y-1">
					<div className="flex flex-wrap items-center gap-2">
						<span className="truncate font-mono text-xs font-semibold text-foreground">
							{item.repo.name}
						</span>
						{showMachine && (
							<span className="inline-flex items-center gap-1 rounded-full border border-primary/35 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-accent-foreground">
								<IconServer size={10} className="text-primary" />
								{item.machineName}
							</span>
						)}
						<span
							className={cn(
								"whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-medium",
								BADGE_CLS[meta.tone],
							)}
						>
							{meta.label}
						</span>
						<span className="rounded bg-warning/15 px-1.5 py-0.5 font-mono text-[10px] text-warning">
							-{item.behindCount} behind
						</span>
						{item.aheadCount > 0 && (
							<span className="rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] text-primary">
								+{item.aheadCount} ahead
							</span>
						)}
						{collidingCount > 0 && (
							<span className="rounded bg-destructive/20 px-1.5 py-0.5 font-mono text-[10px] text-destructive">
								{collidingCount} colliding
							</span>
						)}
						{trackedDirtyCount > 0 && (
							<span className="rounded bg-warning/20 px-1.5 py-0.5 font-mono text-[10px] text-warning">
								{trackedDirtyCount} modified
							</span>
						)}
						{untrackedCount > 0 && (
							<span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
								{untrackedCount} untracked
							</span>
						)}
					</div>
					<p className="truncate text-xs text-muted-foreground">{item.reason}</p>
				</div>

				<IconChevronRight size={15} className="mt-0.5 shrink-0 text-muted-foreground" />
			</button>
			{item.bucket !== "safe_fast_forward" && (
				<PullHandoffBar
					compact
					repo={item.repo}
					machineId={item.machineId}
					machineName={item.machineName}
					machineOs={item.machineOs}
					onQueueRemoteT3Handoff={onQueueRemoteT3Handoff}
				/>
			)}
		</div>
	);
}
