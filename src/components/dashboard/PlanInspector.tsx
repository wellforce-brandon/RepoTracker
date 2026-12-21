import {
	IconArchive,
	IconChevronLeft,
	IconChevronRight,
	IconFolderOpen,
	IconGitMerge,
	IconMaximize,
	IconTag,
	IconTrash,
	IconX,
} from "@tabler/icons-react";
import { useState } from "react";
import { ActionSafetyBanner } from "@/components/ui/ActionSafetyBanner";
import { V2Modal } from "@/components/ui/V2Modal";
import { useExperienceMode } from "@/hooks/useExperienceMode";
import type { PlanReviewActions } from "@/hooks/usePlanReviewLaunch";
import type { RemotePlanFetchState } from "@/hooks/useRemotePlanFetch";
import { cn } from "@/lib/cn";
import { getPlanStatusCopy } from "@/lib/ui-copy";
import type { WritablePlanStatus } from "@/types/cleanup";
import type { GroupedPlanItem } from "@/types/plans";
import type { OverlapCluster } from "@/types/tags";
import type { PlanCleanupMode } from "./PlanCleanupConfirmModal";
import { PlanPhaseTree } from "./PlanPhaseTree";
import { PlanReviewActionBar } from "./PlanReviewActionBar";
import { PlanTagChips, statusPillClasses } from "./PlanTagChips";

interface PlanInspectorProps {
	group: GroupedPlanItem | null;
	localRepoPath: string | null;
	canOpenLocal: boolean;
	reviewActions: PlanReviewActions;
	remoteFetch?: RemotePlanFetchState;
	overlapCluster?: OverlapCluster | null;
	positionLabel?: string;
	onPrev?: () => void;
	onNext?: () => void;
	onClose: () => void;
	onOpenViewer: () => void;
	onSelectPlanRepo: (machineId: string, repoKey: string) => void;
	onRequestStatusUpdate: (group: GroupedPlanItem, status: WritablePlanStatus) => void;
	onRequestCleanup: (group: GroupedPlanItem, mode: PlanCleanupMode) => void;
	onRequestWriteTags: (group: GroupedPlanItem) => void;
	onClickTag: (tag: string) => void;
	onOpenOverlap: (cluster: OverlapCluster) => void;
}

export function PlanInspector({
	group,
	localRepoPath,
	canOpenLocal,
	reviewActions,
	remoteFetch,
	overlapCluster,
	positionLabel,
	onPrev,
	onNext,
	onClose,
	onOpenViewer,
	onSelectPlanRepo,
	onRequestStatusUpdate,
	onRequestCleanup,
	onRequestWriteTags,
	onClickTag,
	onOpenOverlap,
}: PlanInspectorProps) {
	const { mode, isEveryday } = useExperienceMode();
	const [phasesModalOpen, setPhasesModalOpen] = useState(false);

	if (!group) {
		return (
			<div className="flex h-full flex-col items-center justify-center gap-2 text-center text-xs text-[var(--text-3)]">
				<p className="rt-display text-2xl text-[var(--text-2)]">Plan Details</p>
				<p>
					{isEveryday
						? "Select a plan to view its checklist progress, topics, and status actions."
						: "Select a plan row to inspect phases, overlaps, tags, and frontmatter status actions."}
				</p>
			</div>
		);
	}

	const canWriteLocal = Boolean(localRepoPath && !group.sourceWorktree);
	const statusCopy = getPlanStatusCopy(
		group.status,
		group.statusSource,
		group.statusConfidence,
		mode,
	);
	const totalTasks = group.openTasks + group.doneTasks;
	const hasPhases = group.evaluatedPhases.length > 0;

	return (
		<div className="flex h-full min-h-0 flex-col gap-2.5 overflow-hidden">
			<div className="flex shrink-0 items-center justify-between gap-2">
				<div className="flex items-center gap-1">
					<button
						type="button"
						aria-label="Previous plan"
						disabled={!onPrev}
						onClick={onPrev}
						className="rt-key min-h-[26px] px-1.5"
					>
						<IconChevronLeft size={14} />
					</button>
					<button
						type="button"
						aria-label="Next plan"
						disabled={!onNext}
						onClick={onNext}
						className="rt-key min-h-[26px] px-1.5"
					>
						<IconChevronRight size={14} />
					</button>
				</div>
				{positionLabel && (
					<span className="font-mono text-[11px] text-[var(--text-3)]">{positionLabel}</span>
				)}
				<button
					type="button"
					aria-label="Close inspector"
					onClick={onClose}
					className="rt-key min-h-[26px] px-1.5"
				>
					<IconX size={14} />
				</button>
			</div>

			<div className="shrink-0">
				<h2 className="rt-display line-clamp-2 text-[24px] leading-tight text-[var(--text)]">
					{group.title ?? "(title redacted)"}
				</h2>
				<div className="mt-0.5 truncate font-mono text-[10.5px] text-[var(--text-3)]">
					{group.repoName} · {group.path}
				</div>
			</div>

			<div className="rt-sunken shrink-0 space-y-1.5 p-2.5">
				<div className="flex flex-wrap items-center justify-between gap-1.5">
					<span
						title={statusCopy.tooltip}
						className={cn(
							"rounded border px-1.5 py-0.5 text-[10px] font-medium",
							statusPillClasses(group.status),
						)}
					>
						{isEveryday
							? `${statusCopy.label} · ${statusCopy.detail}`
							: `${statusCopy.label} (${statusCopy.detail})`}
					</span>
					<span className="font-mono text-[11px] text-[var(--text-2)]">
						{group.doneTasks}/{totalTasks} tasks
					</span>
				</div>
				<PlanTagChips
					group={group}
					canWriteLocal={canWriteLocal}
					overlapCluster={overlapCluster}
					onClickTag={onClickTag}
					onRequestWriteTags={onRequestWriteTags}
					onOpenOverlap={onOpenOverlap}
				/>
			</div>

			{overlapCluster && (
				<button
					type="button"
					onClick={() => onOpenOverlap(overlapCluster)}
					className="flex shrink-0 items-center justify-between rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/12 px-3 py-2 text-left text-xs text-[var(--text)] hover:border-[var(--warning)]"
				>
					<span className="flex items-center gap-1.5 font-semibold text-[var(--warning)]">
						<IconGitMerge size={14} />
						{overlapCluster.badge} ({Math.round(overlapCluster.max_similarity * 100)}%)
					</span>
					<span className="font-mono text-[10.5px]">Resolve</span>
				</button>
			)}

			<div className="flex min-h-0 flex-1 flex-col overflow-hidden">
				<div className="mb-1 flex shrink-0 items-center justify-between">
					<span className="font-mono text-[10px] font-semibold uppercase text-[var(--text-3)]">
						Phases ({group.evaluatedPhases.length})
					</span>
					{hasPhases && (
						<button
							type="button"
							onClick={() => setPhasesModalOpen(true)}
							className="rt-key min-h-[22px] px-1.5 text-[10px]"
						>
							<IconMaximize size={11} />
							All
						</button>
					)}
				</div>
				{hasPhases ? (
					<div className="min-h-0 flex-1 overflow-hidden">
						<PlanPhaseTree phases={group.evaluatedPhases.slice(0, 3)} />
					</div>
				) : (
					<div className="rt-sunken p-3 text-center text-xs text-[var(--text-3)]">
						No phase sections parsed yet.
					</div>
				)}
			</div>

			<div className="shrink-0 space-y-1.5 border-t border-[var(--line)] pt-2">
				<PlanReviewActionBar
					canOpenLocal={canOpenLocal}
					reviewActions={reviewActions}
					remoteFetch={remoteFetch}
					onOpenViewer={onOpenViewer}
				/>

				{canWriteLocal && (
					<>
						<ActionSafetyBanner
							tone="edits_local"
							compact
							description="Status, tag, and cleanup buttons edit this local Markdown file on disk."
						/>
						<div className="grid grid-cols-2 gap-1.5">
							{(
								[
									["done", "Mark Done", "Mark finished in the file header (keeps file)"],
									[
										"superseded",
										isEveryday ? "Replaced" : "Superseded",
										"Mark replaced (keeps file)",
									],
									["parked", isEveryday ? "Pause" : "Park", "Pause for later (keeps file)"],
									["dropped", "Drop", "Mark abandoned (keeps file)"],
								] as const
							).map(([statusKey, label, title]) => (
								<button
									key={statusKey}
									type="button"
									title={title}
									onClick={() => onRequestStatusUpdate(group, statusKey)}
									className="rt-key min-h-[28px] text-xs"
								>
									{label}
								</button>
							))}
						</div>
						<div className="grid grid-cols-3 gap-1.5">
							<button
								type="button"
								title="Write topic tags into this Markdown file"
								onClick={() => onRequestWriteTags(group)}
								className="rt-key min-h-[28px] text-xs"
							>
								<IconTag size={12} />
								{isEveryday ? "Write Tags" : "Tags"}
							</button>
							<button
								type="button"
								title="Move plan file into an archive/ subfolder (keeps file in repo, hides from RepoTracker)"
								onClick={() => onRequestCleanup(group, "archive")}
								className="rt-key min-h-[28px] text-xs"
							>
								<IconArchive size={12} />
								Archive
							</button>
							<button
								type="button"
								title="Delete the local plan file from disk (checks git recovery state first)"
								onClick={() => onRequestCleanup(group, "delete")}
								className="rt-key min-h-[28px] border-[var(--danger)]/40 text-xs text-[var(--danger)] hover:bg-[var(--danger)]/10"
							>
								<IconTrash size={12} />
								Delete
							</button>
						</div>
					</>
				)}
				<button
					type="button"
					onClick={() => onSelectPlanRepo(group.primaryMachineId, group.repoKey)}
					className="rt-key min-h-[30px] w-full justify-center text-xs"
				>
					<IconFolderOpen size={13} />
					{isEveryday ? "Open Project" : "Open Repo"}
				</button>
			</div>

			<V2Modal
				open={phasesModalOpen}
				title={group.title ?? group.path}
				subtitle={`${group.evaluatedPhases.length} phases across ${group.repoName}`}
				maxWidthClass="max-w-2xl"
				onClose={() => setPhasesModalOpen(false)}
			>
				<PlanPhaseTree phases={group.evaluatedPhases} />
			</V2Modal>
		</div>
	);
}
