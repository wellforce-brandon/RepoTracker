import { IconCheck, IconClock, IconGitMerge, IconX } from "@tabler/icons-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { updateLocalPlanStatus } from "@/lib/tauri-cleanup";
import { mergeLocalPlanItems, workerResolveOverlap } from "@/lib/tauri-tags";
import type { OverlapCluster, OverlapPlanMember } from "@/types/tags";

interface OverlapClusterDrawerProps {
	cluster: OverlapCluster | null;
	resolveLocalRepoPath: (repoKey: string, repoName: string) => string | null;
	onClose: () => void;
	onResolved: () => Promise<void>;
}

export function OverlapClusterDrawer({
	cluster,
	resolveLocalRepoPath,
	onClose,
	onResolved,
}: OverlapClusterDrawerProps) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [confirmMerge, setConfirmMerge] = useState(false);

	if (!cluster) return null;

	const newest = cluster.members[0] ?? null;
	const older = cluster.members[1] ?? null;
	const firstPair = cluster.pairs[0] ?? null;
	const sameRepoLocalPath =
		newest && older && newest.repo_key === older.repo_key
			? resolveLocalRepoPath(older.repo_key, older.repo_name)
			: null;
	const olderLocalPath = older ? resolveLocalRepoPath(older.repo_key, older.repo_name) : null;

	const unmatchedOpenItems =
		older && newest
			? older.open_task_items.filter(
					(item) =>
						!newest.open_task_items.some(
							(t) => t.trim().toLowerCase() === item.trim().toLowerCase(),
						),
				)
			: [];

	async function runPairAction(action: "not_duplicate" | "snooze") {
		if (!firstPair) return;
		setBusy(true);
		setError(null);
		try {
			await workerResolveOverlap({
				planAKey: firstPair.plan_a_key,
				planBKey: firstPair.plan_b_key,
				action,
				snoozeDays: action === "snooze" ? 30 : undefined,
			});
			await onResolved();
			onClose();
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
		}
	}

	async function handleMarkSuperseded(target: OverlapPlanMember) {
		if (!firstPair || !olderLocalPath) return;
		setBusy(true);
		setError(null);
		try {
			await updateLocalPlanStatus(olderLocalPath, target.path, "superseded");
			await workerResolveOverlap({
				planAKey: firstPair.plan_a_key,
				planBKey: firstPair.plan_b_key,
				action: "mark_superseded",
			});
			await onResolved();
			onClose();
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
		}
	}

	async function handleConfirmMerge() {
		if (!firstPair || !sameRepoLocalPath || !older || !newest) return;
		setBusy(true);
		setError(null);
		try {
			await mergeLocalPlanItems({
				repoPath: sameRepoLocalPath,
				sourceRelPath: older.path,
				targetRelPath: newest.path,
				items: unmatchedOpenItems,
				markSourceSuperseded: true,
			});
			await workerResolveOverlap({
				planAKey: firstPair.plan_a_key,
				planBKey: firstPair.plan_b_key,
				action: "mark_superseded",
			});
			setConfirmMerge(false);
			await onResolved();
			onClose();
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
		}
	}

	return (
		<div data-rt-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-4">
			<button
				type="button"
				aria-label="Close overlap modal"
				className="fixed inset-0"
				style={{ background: "var(--scrim)" }}
				onClick={onClose}
			/>
			<div
				className="relative z-10 flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--line-2)] p-5"
				style={{ background: "var(--float)", boxShadow: "var(--depth-float)" }}
			>
				<div className="flex items-start justify-between gap-2 border-b border-border pb-3">
					<div className="flex items-center gap-2">
						<IconGitMerge size={18} className="text-warning" />
						<div>
							<h2 className="text-sm font-semibold text-foreground">
								{cluster.badge} ({Math.round(cluster.max_similarity * 100)}%)
							</h2>
							<p className="text-[11px] text-muted-foreground">
								{cluster.members.length} overlapping plans with phases aligned side by side.
							</p>
						</div>
					</div>
					<button
						type="button"
						onClick={onClose}
						className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
					>
						<IconX size={18} />
					</button>
				</div>

				<div className="flex-1 space-y-4 overflow-auto py-4 text-xs">
					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
						{cluster.members.map((m, idx) => (
							<div
								key={m.plan_key}
								className={cn(
									"space-y-2 rounded-lg border p-3",
									idx === 0 ? "border-primary/40 bg-primary/5" : "border-border bg-card",
								)}
							>
								<div className="flex items-center justify-between gap-1">
									<span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
										{idx === 0 ? "Newest" : "Older"}
									</span>
									<span className="font-mono text-[10px] text-muted-foreground">
										{m.open_tasks} open · {m.done_tasks} done
									</span>
								</div>
								<div className="font-semibold text-foreground">{m.title ?? m.path}</div>
								<div className="truncate font-mono text-[10px] text-muted-foreground">
									{m.repo_name} / {m.path}
								</div>
								{m.phases.length > 0 && (
									<div className="border-t border-border/60 pt-2">
										<div className="mb-1 text-[10px] font-medium uppercase text-muted-foreground">
											Phases
										</div>
										<ul className="space-y-1 text-[11px] text-muted-foreground">
											{m.phases.map((ph) => (
												<li key={ph.id} className="truncate">
													<span className="font-medium text-foreground">{ph.label}:</span>{" "}
													{ph.title}
												</li>
											))}
										</ul>
									</div>
								)}
							</div>
						))}
					</div>

					{firstPair?.reason && (
						<div className="rounded-lg border border-border bg-muted/30 p-2.5 text-muted-foreground">
							<span className="font-medium text-foreground">Review note:</span> {firstPair.reason}
						</div>
					)}

					{confirmMerge && older && newest && (
						<div className="space-y-2 rounded-lg border border-warning/40 bg-warning/10 p-3">
							<div className="font-semibold text-warning">
								Confirm merge: {older.path} into {newest.path}
							</div>
							<p className="text-muted-foreground">
								Appends {unmatchedOpenItems.length} unmatched open item(s) to{" "}
								<code className="font-mono">{newest.path}</code> and sets{" "}
								<code className="font-mono">status: superseded</code> on{" "}
								<code className="font-mono">{older.path}</code>.
							</p>
							{unmatchedOpenItems.length > 0 && (
								<ul className="max-h-32 space-y-0.5 overflow-auto rounded bg-background/70 p-2 font-mono text-[11px]">
									{unmatchedOpenItems.map((it) => (
										<li key={it}>- [ ] {it}</li>
									))}
								</ul>
							)}
							<div className="flex justify-end gap-2">
								<button
									type="button"
									disabled={busy}
									onClick={() => setConfirmMerge(false)}
									className="rounded border border-border bg-card px-2.5 py-1 text-xs"
								>
									Cancel
								</button>
								<button
									type="button"
									disabled={busy}
									onClick={() => void handleConfirmMerge()}
									className="inline-flex items-center gap-1 rounded bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground"
								>
									<IconCheck size={13} />
									Confirm merge
								</button>
							</div>
						</div>
					)}

					{error && (
						<div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-destructive">
							{error}
						</div>
					)}
				</div>

				<div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
					<div className="flex items-center gap-1.5">
						<button
							type="button"
							disabled={busy || !firstPair}
							onClick={() => void runPairAction("not_duplicate")}
							className="rounded-lg border border-border bg-card px-2.5 py-1.5 hover:bg-muted disabled:opacity-50"
						>
							Not a duplicate
						</button>
						<button
							type="button"
							disabled={busy || !firstPair}
							onClick={() => void runPairAction("snooze")}
							className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 hover:bg-muted disabled:opacity-50"
						>
							<IconClock size={13} />
							Snooze 30d
						</button>
					</div>

					<div className="flex items-center gap-1.5">
						{older && olderLocalPath && (
							<button
								type="button"
								disabled={busy}
								onClick={() => void handleMarkSuperseded(older)}
								className="rounded-lg border border-destructive/40 bg-destructive/15 px-2.5 py-1.5 font-medium text-destructive hover:bg-destructive/25 disabled:opacity-50"
							>
								Mark superseded
							</button>
						)}
						{sameRepoLocalPath && older && newest && (
							<button
								type="button"
								disabled={busy}
								onClick={() => setConfirmMerge(true)}
								className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
							>
								<IconGitMerge size={13} />
								Merge into newest
							</button>
						)}
					</div>
				</div>
			</div>
		</div>
	);
}
