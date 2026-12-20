import { IconArchive, IconCopy, IconExternalLink, IconTrash } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { MarkdownView } from "@/components/ui/MarkdownView";
import { V2Modal } from "@/components/ui/V2Modal";
import { getConfig, setConfig } from "@/hooks/useConfig";
import { usePlanFileContent } from "@/hooks/usePlanFileContent";
import type { PlanReviewActions } from "@/hooks/usePlanReviewLaunch";
import type { RemotePlanFetchState } from "@/hooks/useRemotePlanFetch";
import { cn } from "@/lib/cn";
import {
	type PlanBoardGrouping,
	type PlanViewerMode,
	type PlanVisualLayout,
	parsePlanBoardGrouping,
	parsePlanViewerMode,
	parsePlanVisualLayout,
} from "@/lib/plan-visual-model";
import { openT3Link } from "@/lib/tauri-t3";
import type { WritablePlanStatus } from "@/types/cleanup";
import type { GroupedPlanItem } from "@/types/plans";
import type { PlanCleanupMode } from "./PlanCleanupConfirmModal";
import { statusPillClasses } from "./PlanTagChips";
import { PlanViewerToolbar } from "./PlanViewerToolbar";
import { PlanVisualView } from "./PlanVisualView";
import { RemotePlanViewerBanner } from "./RemotePlanViewerBanner";

interface PlanViewerModalProps {
	open: boolean;
	group: GroupedPlanItem | null;
	planRootPath: string | null;
	canWriteLocal: boolean;
	reviewActions: PlanReviewActions;
	remoteFetch?: RemotePlanFetchState;
	initialViewMode?: PlanViewerMode;
	onClose: () => void;
	onRequestStatusUpdate: (group: GroupedPlanItem, status: WritablePlanStatus) => void;
	onRequestCleanup?: (group: GroupedPlanItem, mode: PlanCleanupMode) => void;
}

export function PlanViewerModal({
	open,
	group,
	planRootPath,
	canWriteLocal,
	reviewActions,
	remoteFetch,
	initialViewMode,
	onClose,
	onRequestStatusUpdate,
	onRequestCleanup,
}: PlanViewerModalProps) {
	const [viewMode, setViewMode] = useState<PlanViewerMode>(initialViewMode ?? "rendered");
	const [visualLayout, setVisualLayout] = useState<PlanVisualLayout>("timeline");
	const [boardGrouping, setBoardGrouping] = useState<PlanBoardGrouping>("phase");
	const [highlightAnchorId, setHighlightAnchorId] = useState<string | null>(null);
	const [copiedPath, setCopiedPath] = useState(false);

	const isRemoteMode = !planRootPath;
	const { file, loading, error, reload } = usePlanFileContent(
		open && !isRemoteMode,
		planRootPath,
		group?.path ?? null,
	);

	useEffect(() => {
		if (!open || initialViewMode) return;
		let cancelled = false;
		void Promise.all([
			getConfig("plan_viewer_mode").catch(() => null),
			getConfig("plan_visual_layout").catch(() => null),
			getConfig("plan_board_grouping").catch(() => null),
		]).then(([modeVal, layoutVal, groupVal]) => {
			if (cancelled) return;
			setViewMode(parsePlanViewerMode(modeVal));
			setVisualLayout(parsePlanVisualLayout(layoutVal));
			setBoardGrouping(parsePlanBoardGrouping(groupVal));
		});
		return () => {
			cancelled = true;
		};
	}, [open, initialViewMode]);

	useEffect(() => {
		if (!open) setHighlightAnchorId(null);
	}, [open]);

	useEffect(() => {
		if (!highlightAnchorId) return;
		const timer = window.setTimeout(() => setHighlightAnchorId(null), 2500);
		return () => window.clearTimeout(timer);
	}, [highlightAnchorId]);

	if (!group) return null;

	const remoteCopy = isRemoteMode ? (remoteFetch?.viewerCopy ?? null) : null;
	const effectiveLoading = isRemoteMode ? Boolean(remoteFetch?.busy) : loading;
	const effectiveError = isRemoteMode ? (remoteFetch?.error ?? null) : error;
	const effectiveContent = isRemoteMode ? (remoteCopy?.content ?? null) : (file?.content ?? null);
	const effectiveTruncated = isRemoteMode
		? Boolean(remoteCopy?.meta.truncated)
		: Boolean(file?.truncated);
	const totalTasks = group.openTasks + group.doneTasks;
	const subtitle = `${group.repoName} · ${group.path}${totalTasks > 0 ? ` · ${group.doneTasks}/${totalTasks} tasks` : ""}`;

	function handleChangeViewMode(next: PlanViewerMode) {
		setViewMode(next);
		void setConfig("plan_viewer_mode", next).catch(() => {});
	}

	function handleChangeVisualLayout(next: PlanVisualLayout) {
		setVisualLayout(next);
		void setConfig("plan_visual_layout", next).catch(() => {});
	}

	function handleChangeBoardGrouping(next: PlanBoardGrouping) {
		setBoardGrouping(next);
		void setConfig("plan_board_grouping", next).catch(() => {});
	}

	function handleJumpToHeading(anchorId: string) {
		if (!anchorId) return;
		setViewMode("rendered");
		setHighlightAnchorId(anchorId);
	}

	function handleCopyPath() {
		const target = isRemoteMode
			? (remoteFetch?.savedCopy?.meta.saved_path ?? group?.path)
			: (file?.full_path ?? group?.path);
		if (!target) return;
		void navigator.clipboard.writeText(target);
		setCopiedPath(true);
		window.setTimeout(() => setCopiedPath(false), 1800);
	}

	return (
		<V2Modal
			open={open}
			title={group.title ?? group.path}
			subtitle={subtitle}
			maxWidthClass="max-w-4xl"
			onClose={onClose}
			footer={
				<div className="flex w-full flex-wrap items-center justify-between gap-2">
					<div className="flex flex-wrap items-center gap-1.5">
						<span
							className={cn(
								"rounded border px-1.5 py-0.5 text-[10px] font-medium",
								statusPillClasses(group.status),
							)}
						>
							{group.status}
						</span>
						{canWriteLocal && (
							<>
								<button
									type="button"
									title="Set status: done in YAML frontmatter (work finished, keeps file)"
									onClick={() => onRequestStatusUpdate(group, "done")}
									className="rt-key min-h-[28px] px-2.5 text-xs"
								>
									Mark Done
								</button>
								<button
									type="button"
									title="Set status: superseded in YAML frontmatter (replaced by a newer plan, keeps file)"
									onClick={() => onRequestStatusUpdate(group, "superseded")}
									className="rt-key min-h-[28px] px-2.5 text-xs"
								>
									Superseded
								</button>
								<button
									type="button"
									title="Set status: parked in YAML frontmatter (paused for later, keeps file)"
									onClick={() => onRequestStatusUpdate(group, "parked")}
									className="rt-key min-h-[28px] px-2.5 text-xs"
								>
									Park
								</button>
								<button
									type="button"
									title="Set status: dropped in YAML frontmatter (abandoned, keeps file)"
									onClick={() => onRequestStatusUpdate(group, "dropped")}
									className="rt-key min-h-[28px] px-2.5 text-xs"
								>
									Drop
								</button>
								{onRequestCleanup && (
									<>
										<span className="mx-0.5 h-4 w-px bg-[var(--line-2)]" aria-hidden="true" />
										<button
											type="button"
											title="Move plan file into an archive/ subfolder (keeps file in repo, hides from RepoTracker)"
											onClick={() => onRequestCleanup(group, "archive")}
											className="rt-key min-h-[28px] px-2.5 text-xs"
										>
											<IconArchive size={13} />
											Archive
										</button>
										<button
											type="button"
											title="Delete the local plan file from disk (checks git recovery state first)"
											onClick={() => onRequestCleanup(group, "delete")}
											className="rt-key min-h-[28px] border-[var(--danger)]/40 px-2.5 text-xs text-[var(--danger)] hover:bg-[var(--danger)]/10"
										>
											<IconTrash size={13} />
											Delete
										</button>
									</>
								)}
							</>
						)}
					</div>
					<button type="button" onClick={onClose} className="rt-key min-h-[28px] px-3 text-xs">
						Close
					</button>
				</div>
			}
		>
			<div className="space-y-3">
				<PlanViewerToolbar
					viewMode={viewMode}
					isRemoteMode={isRemoteMode}
					planRootPath={planRootPath}
					loading={loading}
					copiedPath={copiedPath}
					reviewActions={reviewActions}
					onChangeViewMode={handleChangeViewMode}
					onReload={() => void reload()}
					onCopyPath={handleCopyPath}
				/>

				{isRemoteMode && remoteFetch && <RemotePlanViewerBanner remoteFetch={remoteFetch} />}

				{!isRemoteMode && (reviewActions.notice || reviewActions.error) && (
					<div
						className={cn(
							"flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-xs",
							reviewActions.error
								? "border-[var(--danger)]/40 bg-[var(--danger)]/10 text-[var(--danger)]"
								: "border-[var(--success)]/40 bg-[var(--success)]/10 text-[var(--success)]",
						)}
					>
						<span>{reviewActions.error ?? reviewActions.notice}</span>
						<div className="flex items-center gap-2">
							{reviewActions.threadLink && (
								<button
									type="button"
									onClick={() => void openT3Link(reviewActions.threadLink ?? "")}
									className="inline-flex items-center gap-1 font-medium text-[var(--accent-ink)] hover:underline"
								>
									<IconExternalLink size={12} />
									Open thread
								</button>
							)}
							{reviewActions.error && (
								<button
									type="button"
									onClick={() => void reviewActions.copyReviewPrompt()}
									className="inline-flex items-center gap-1 font-medium text-[var(--text)] hover:underline"
								>
									<IconCopy size={12} />
									{reviewActions.copiedPrompt ? "Copied prompt" : "Copy prompt"}
								</button>
							)}
						</div>
					</div>
				)}

				{effectiveLoading && effectiveContent === null ? (
					<div className="space-y-2 py-6">
						<div className="h-5 w-1/3 animate-pulse rounded bg-[var(--well)]" />
						<div className="h-4 w-5/6 animate-pulse rounded bg-[var(--well)]" />
						<div className="h-4 w-2/3 animate-pulse rounded bg-[var(--well)]" />
					</div>
				) : effectiveError && effectiveContent === null ? (
					<div className="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger)]/10 p-3 text-xs text-[var(--danger)]">
						{effectiveError}
					</div>
				) : effectiveContent !== null ? (
					<>
						{effectiveTruncated && (
							<div className="rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/10 px-3 py-1.5 text-xs text-[var(--warning)]">
								{isRemoteMode
									? "Partial remote preview: this file exceeded the remote preview size cap."
									: 'Showing first 512 KB of this file. Use "Open in App" to inspect the full document.'}
							</div>
						)}
						{viewMode === "visual" ? (
							<PlanVisualView
								content={effectiveContent}
								evaluatedPhases={group.evaluatedPhases}
								layout={visualLayout}
								boardGrouping={boardGrouping}
								onChangeLayout={handleChangeVisualLayout}
								onChangeBoardGrouping={handleChangeBoardGrouping}
								onJumpToHeading={handleJumpToHeading}
								onSwitchToRendered={() => handleChangeViewMode("rendered")}
							/>
						) : viewMode === "raw" ? (
							<pre className="overflow-x-auto whitespace-pre-wrap rounded-lg border border-[var(--line)] bg-[var(--well)] p-3.5 font-mono text-xs leading-relaxed text-[var(--text)]">
								{effectiveContent}
							</pre>
						) : (
							<div className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-5 py-4">
								<MarkdownView content={effectiveContent} highlightAnchorId={highlightAnchorId} />
							</div>
						)}
					</>
				) : null}
			</div>
		</V2Modal>
	);
}
