import {
	IconCheck,
	IconCode,
	IconCopy,
	IconExternalLink,
	IconFileText,
	IconLoader2,
	IconRefresh,
	IconTerminal2,
} from "@tabler/icons-react";
import { useState } from "react";
import { MarkdownView } from "@/components/ui/MarkdownView";
import { V2Modal } from "@/components/ui/V2Modal";
import { usePlanFileContent } from "@/hooks/usePlanFileContent";
import type { PlanReviewActions } from "@/hooks/usePlanReviewLaunch";
import type { RemotePlanFetchState } from "@/hooks/useRemotePlanFetch";
import { cn } from "@/lib/cn";
import { openT3Link } from "@/lib/tauri-t3";
import type { WritablePlanStatus } from "@/types/cleanup";
import type { GroupedPlanItem } from "@/types/plans";
import { statusPillClasses } from "./PlanTagChips";
import { RemotePlanViewerBanner } from "./RemotePlanViewerBanner";

interface PlanViewerModalProps {
	open: boolean;
	group: GroupedPlanItem | null;
	planRootPath: string | null;
	canWriteLocal: boolean;
	reviewActions: PlanReviewActions;
	remoteFetch?: RemotePlanFetchState;
	onClose: () => void;
	onRequestStatusUpdate: (group: GroupedPlanItem, status: WritablePlanStatus) => void;
}

export function PlanViewerModal({
	open,
	group,
	planRootPath,
	canWriteLocal,
	reviewActions,
	remoteFetch,
	onClose,
	onRequestStatusUpdate,
}: PlanViewerModalProps) {
	const [viewMode, setViewMode] = useState<"rendered" | "raw">("rendered");
	const [copiedPath, setCopiedPath] = useState(false);
	const isRemoteMode = !planRootPath;
	const { file, loading, error, reload } = usePlanFileContent(
		open && !isRemoteMode,
		planRootPath,
		group?.path ?? null,
	);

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
									onClick={() => onRequestStatusUpdate(group, "done")}
									className="rt-key min-h-[28px] px-2.5 text-xs"
								>
									Mark Done
								</button>
								<button
									type="button"
									onClick={() => onRequestStatusUpdate(group, "superseded")}
									className="rt-key min-h-[28px] px-2.5 text-xs"
								>
									Superseded
								</button>
								<button
									type="button"
									onClick={() => onRequestStatusUpdate(group, "parked")}
									className="rt-key min-h-[28px] px-2.5 text-xs"
								>
									Park
								</button>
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
				<div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
					<div className="rt-sunken inline-flex items-center gap-0.5 p-0.5">
						<button
							type="button"
							onClick={() => setViewMode("rendered")}
							className={cn(
								"inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition-colors",
								viewMode === "rendered"
									? "border border-[var(--accent-dim)] bg-[var(--raised)] text-[var(--accent-ink)]"
									: "border border-transparent text-[var(--text-3)] hover:text-[var(--text)]",
							)}
						>
							<IconFileText size={13} />
							Rendered
						</button>
						<button
							type="button"
							onClick={() => setViewMode("raw")}
							className={cn(
								"inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition-colors",
								viewMode === "raw"
									? "border border-[var(--accent-dim)] bg-[var(--raised)] text-[var(--accent-ink)]"
									: "border border-transparent text-[var(--text-3)] hover:text-[var(--text)]",
							)}
						>
							<IconCode size={13} />
							Raw
						</button>
					</div>

					<div className="flex flex-wrap items-center gap-1.5">
						{!isRemoteMode && (
							<button
								type="button"
								onClick={() => void reload()}
								disabled={loading}
								title="Reload plan from disk"
								className="rt-key min-h-[28px] px-2 text-xs"
							>
								<IconRefresh size={13} className={loading ? "animate-spin" : ""} />
							</button>
						)}
						<button
							type="button"
							onClick={handleCopyPath}
							title={isRemoteMode ? "Copy plan path" : "Copy full file path"}
							className="rt-key min-h-[28px] px-2.5 text-xs"
						>
							{copiedPath ? <IconCheck size={13} /> : <IconCopy size={13} />}
							{copiedPath ? "Copied" : "Copy Path"}
						</button>
						{!isRemoteMode && (
							<>
								<button
									type="button"
									disabled={!planRootPath || reviewActions.openingApp}
									onClick={() => void reviewActions.openInDefaultApp()}
									className="rt-key min-h-[28px] px-2.5 text-xs"
								>
									{reviewActions.openingApp ? (
										<IconLoader2 size={13} className="animate-spin" />
									) : (
										<IconExternalLink size={13} />
									)}
									Open in App
								</button>
								<button
									type="button"
									disabled={!planRootPath || reviewActions.launchingT3}
									onClick={() => void reviewActions.reviewInT3()}
									className="rt-key-primary min-h-[28px] px-2.5 text-xs"
								>
									{reviewActions.launchingT3 ? (
										<IconLoader2 size={13} className="animate-spin" />
									) : (
										<IconTerminal2 size={13} />
									)}
									{reviewActions.launchingT3 ? "Launching..." : "Review in T3 Code"}
								</button>
							</>
						)}
					</div>
				</div>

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
						{viewMode === "raw" ? (
							<pre className="overflow-x-auto whitespace-pre-wrap rounded-lg border border-[var(--line)] bg-[var(--well)] p-3.5 font-mono text-xs leading-relaxed text-[var(--text)]">
								{effectiveContent}
							</pre>
						) : (
							<div className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-5 py-4">
								<MarkdownView content={effectiveContent} />
							</div>
						)}
					</>
				) : null}
			</div>
		</V2Modal>
	);
}
