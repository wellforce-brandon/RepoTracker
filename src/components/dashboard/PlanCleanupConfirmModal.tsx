import {
	IconAlertTriangle,
	IconArchive,
	IconArrowRight,
	IconCheck,
	IconTrash,
	IconX,
} from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { inspectLocalPlanCleanup } from "@/lib/tauri-cleanup";
import type { PlanCleanupGitState, PlanCleanupInspection, PlanStatus } from "@/types/cleanup";

export type PlanCleanupMode = "archive" | "delete";

export interface PendingPlanCleanupItem {
	repoPath: string;
	repoName: string;
	relPath: string;
	title: string;
	status: PlanStatus;
}

export interface PendingPlanCleanup {
	mode: PlanCleanupMode;
	items: PendingPlanCleanupItem[];
}

interface PlanCleanupConfirmModalProps {
	pending: PendingPlanCleanup | null;
	busy: boolean;
	error: string | null;
	onConfirm: () => void;
	onSwitchMode: (mode: PlanCleanupMode) => void;
	onCancel: () => void;
}

function itemKey(item: PendingPlanCleanupItem): string {
	return `${item.repoPath}::${item.relPath}`;
}

function gitStateMeta(state: PlanCleanupGitState): { label: string; className: string } {
	switch (state) {
		case "committed_clean":
			return {
				label: "In git (recoverable)",
				className: "border-[var(--success)]/35 bg-[var(--success)]/12 text-[var(--success)]",
			};
		case "committed_modified":
			return {
				label: "Uncommitted edits",
				className: "border-[var(--warning)]/40 bg-[var(--warning)]/12 text-[var(--warning)]",
			};
		case "staged_new":
			return {
				label: "Staged only (uncommitted)",
				className: "border-[var(--warning)]/40 bg-[var(--warning)]/12 text-[var(--warning)]",
			};
		case "untracked":
			return {
				label: "Untracked (permanent)",
				className: "border-[var(--danger)]/40 bg-[var(--danger)]/12 text-[var(--danger)]",
			};
		case "not_git":
			return {
				label: "Not in git (permanent)",
				className: "border-[var(--danger)]/40 bg-[var(--danger)]/12 text-[var(--danger)]",
			};
	}
}

export function PlanCleanupConfirmModal({
	pending,
	busy,
	error,
	onConfirm,
	onSwitchMode,
	onCancel,
}: PlanCleanupConfirmModalProps) {
	const [inspections, setInspections] = useState<Record<string, PlanCleanupInspection>>({});
	const [inspecting, setInspecting] = useState(false);
	const [inspectError, setInspectError] = useState<string | null>(null);
	const [ackedKey, setAckedKey] = useState<string | null>(null);

	const pendingItems = pending?.items ?? null;

	useEffect(() => {
		if (!pendingItems || pendingItems.length === 0) {
			setInspections({});
			setInspecting(false);
			setInspectError(null);
			return;
		}
		let cancelled = false;
		setInspecting(true);
		setInspectError(null);
		void Promise.all(
			pendingItems.map(async (item) => {
				const res = await inspectLocalPlanCleanup(item.repoPath, item.relPath);
				return [itemKey(item), res] as const;
			}),
		)
			.then((entries) => {
				if (cancelled) return;
				const next: Record<string, PlanCleanupInspection> = {};
				for (const [k, v] of entries) next[k] = v;
				setInspections(next);
			})
			.catch((err) => {
				if (cancelled) return;
				setInspectError(err instanceof Error ? err.message : String(err));
			})
			.finally(() => {
				if (!cancelled) setInspecting(false);
			});

		return () => {
			cancelled = true;
		};
	}, [pendingItems]);

	if (!pending || pending.items.length === 0) return null;

	const ackKey = `${pending.mode}:${pending.items.map(itemKey).join("|")}`;
	const ackPermanent = ackedKey === ackKey;

	const isDelete = pending.mode === "delete";
	const single = pending.items.length === 1 ? pending.items[0] : null;
	const inspectionList = pending.items.map((item) => inspections[itemKey(item)]);
	const allInspected = !inspecting && inspectionList.every((v) => v !== undefined);
	const unrecoverableCount = inspectionList.filter((v) => v && !v.recoverable_from_git).length;
	const alreadyArchivedCount = inspectionList.filter((v) => v?.already_archived).length;
	const needsPermanentAck = isDelete && (unrecoverableCount > 0 || Boolean(inspectError));
	const confirmDisabled =
		busy ||
		inspecting ||
		(isDelete && needsPermanentAck && !ackPermanent) ||
		(!isDelete && (alreadyArchivedCount > 0 || !allInspected));

	return (
		<div
			data-rt-modal="true"
			className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--scrim)] p-4 backdrop-blur-xs"
		>
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby="plan-cleanup-confirm-title"
				className="w-full max-w-xl rounded-2xl border border-[var(--line-2)] bg-[var(--float)] p-5 shadow-[var(--depth-float)]"
			>
				<div className="flex items-start justify-between gap-3">
					<div className="flex items-center gap-2">
						{isDelete ? (
							<IconTrash size={18} className="shrink-0 text-[var(--danger)]" />
						) : (
							<IconArchive size={18} className="shrink-0 text-[var(--accent-ink)]" />
						)}
						<h3 id="plan-cleanup-confirm-title" className="text-sm font-semibold text-foreground">
							{isDelete
								? single
									? "Delete local plan file?"
									: `Delete ${pending.items.length} local plan files?`
								: single
									? "Archive local plan file?"
									: `Archive ${pending.items.length} local plan files?`}
						</h3>
					</div>
					<button
						type="button"
						disabled={busy}
						onClick={onCancel}
						className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
					>
						<IconX size={16} />
					</button>
				</div>

				<p className="mt-2 text-xs text-muted-foreground">
					{isDelete
						? "Removes the Markdown file from your local working tree and rescans. Committed clean files can be restored with git checkout; untracked or modified content will be permanently removed."
						: "Moves each plan into an archive/ subfolder inside the repository and rescans. RepoTracker automatically skips archive/ folders while keeping the file in your repo."}
				</p>

				<div className="mt-3 max-h-60 space-y-1.5 overflow-auto rounded-lg border border-border bg-muted/40 p-2.5">
					{pending.items.map((item) => {
						const info = inspections[itemKey(item)];
						const badge = info ? gitStateMeta(info.git_state) : null;
						return (
							<div
								key={itemKey(item)}
								className="flex flex-col gap-1 rounded border border-border/60 bg-background/50 px-2.5 py-2 text-xs"
							>
								<div className="flex items-center justify-between gap-2">
									<div className="min-w-0">
										<div className="truncate font-medium text-foreground">
											{item.repoName} / {item.title}
										</div>
										<div className="truncate font-mono text-[11px] text-muted-foreground">
											{item.relPath}
										</div>
									</div>
									{badge ? (
										<span
											className={cn(
												"shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium",
												badge.className,
											)}
										>
											{badge.label}
										</span>
									) : (
										<span className="shrink-0 font-mono text-[10px] text-muted-foreground">
											{inspecting ? "Checking git..." : "Unchecked"}
										</span>
									)}
								</div>
								{!isDelete && info && (
									<div className="flex items-center gap-1 font-mono text-[10.5px] text-muted-foreground">
										<IconArrowRight size={11} className="shrink-0 text-[var(--accent-ink)]" />
										<span className="truncate">
											{info.already_archived
												? "Already inside an archive/ folder"
												: info.archive_target_path}
										</span>
									</div>
								)}
							</div>
						);
					})}
				</div>

				{inspectError && (
					<div className="mt-3 rounded-lg border border-warning/40 bg-warning/10 p-2.5 text-xs text-warning">
						Could not verify git state: {inspectError}
					</div>
				)}

				{needsPermanentAck && (
					<label className="mt-3 flex cursor-pointer items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
						<input
							type="checkbox"
							checked={ackPermanent}
							onChange={(e) => setAckedKey(e.target.checked ? ackKey : null)}
							className="mt-0.5 shrink-0 accent-[var(--danger)]"
						/>
						<span>
							<IconAlertTriangle size={13} className="mr-1 inline align-text-bottom" />
							{unrecoverableCount > 0
								? `${unrecoverableCount} selected file${unrecoverableCount === 1 ? " is" : "s are"} untracked or have uncommitted edits. I understand deleting ${unrecoverableCount === 1 ? "it" : "them"} cannot be undone via git.`
								: "Git recovery state could not be verified. I understand deleting these files may be permanent."}
						</span>
					</label>
				)}

				{error && (
					<div className="mt-3 rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
						{error}
					</div>
				)}

				<div className="mt-4 flex flex-wrap items-center justify-between gap-2">
					<div>
						{isDelete && alreadyArchivedCount === 0 && (
							<button
								type="button"
								disabled={busy}
								onClick={() => onSwitchMode("archive")}
								className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
							>
								<IconArchive size={13} />
								Archive instead
							</button>
						)}
					</div>
					<div className="flex items-center gap-2">
						<button
							type="button"
							disabled={busy}
							onClick={onCancel}
							className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
						>
							Cancel
						</button>
						<button
							type="button"
							disabled={confirmDisabled}
							onClick={onConfirm}
							className={cn(
								"inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50",
								isDelete
									? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
									: "bg-primary text-primary-foreground hover:bg-primary/90",
							)}
						>
							{isDelete ? <IconTrash size={14} /> : <IconCheck size={14} />}
							{busy
								? isDelete
									? "Deleting..."
									: "Archiving..."
								: isDelete
									? single
										? "Delete file"
										: `Delete ${pending.items.length} files`
									: single
										? "Archive file"
										: `Archive ${pending.items.length} files`}
						</button>
					</div>
				</div>
			</div>
		</div>
	);
}
