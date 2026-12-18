import { IconGitFork, IconSearch, IconTrash } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { batchRemoveSafeWorktrees, removeSafeWorktree } from "@/lib/tauri-cleanup";
import {
	buildWorktreeCleanupCommand,
	classifyWorktreeBucket,
	detectWorktreeAgentKind,
	type WorktreeBucket,
} from "@/types/cleanup";
import type { WorktreeState } from "@/types/snapshot";
import { WorktreeItemRow } from "./WorktreeItemRow";

interface RepoWorktreesSectionProps {
	worktrees: WorktreeState[];
	localPath?: string | null;
	isRemote?: boolean;
	onReload?: () => Promise<void> | void;
}

const DEFAULT_VISIBLE = 10;
type BucketFilter = "all" | "safe_to_remove" | "unique_commits" | "dirty";

export function RepoWorktreesSection({
	worktrees,
	localPath,
	isRemote = false,
	onReload,
}: RepoWorktreesSectionProps) {
	const [query, setQuery] = useState("");
	const [bucketFilter, setBucketFilter] = useState<BucketFilter>("all");
	const [showAll, setShowAll] = useState(false);
	const [deleteBranch, setDeleteBranch] = useState(true);
	const [confirmPath, setConfirmPath] = useState<string | null>(null);
	const [confirmBatch, setConfirmBatch] = useState(false);
	const [busyPath, setBusyPath] = useState<string | null>(null);
	const [copiedPath, setCopiedPath] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const enriched = useMemo(
		() =>
			worktrees.map((wt) => ({
				wt,
				bucket: classifyWorktreeBucket(wt) as WorktreeBucket,
				agentKind:
					wt.agent_kind ?? (wt.is_main ? null : detectWorktreeAgentKind(wt.branch, wt.path)),
			})),
		[worktrees],
	);

	const counts = useMemo(() => {
		let safe = 0;
		let unique = 0;
		let dirty = 0;
		for (const item of enriched) {
			if (item.bucket === "safe_to_remove") safe += 1;
			else if (item.bucket === "unique_commits") unique += 1;
			else if (item.bucket === "dirty") dirty += 1;
		}
		return { safe, unique, dirty };
	}, [enriched]);

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase();
		return enriched.filter(({ wt, bucket }) => {
			if (bucketFilter !== "all" && bucket !== bucketFilter) return false;
			if (!q) return true;
			return wt.path.toLowerCase().includes(q) || (wt.branch?.toLowerCase().includes(q) ?? false);
		});
	}, [enriched, query, bucketFilter]);

	if (worktrees.length === 0) return null;

	const canActLocally = !isRemote && Boolean(localPath);
	const safePaths = enriched
		.filter((item) => item.bucket === "safe_to_remove")
		.map((item) => item.wt.path);
	const visible = showAll ? filtered : filtered.slice(0, DEFAULT_VISIBLE);
	const remaining = filtered.length - visible.length;

	async function handleRemoveOne(wtPath: string) {
		if (!localPath) return;
		setBusyPath(wtPath);
		setError(null);
		setNotice(null);
		try {
			const res = await removeSafeWorktree(localPath, wtPath, deleteBranch);
			setConfirmPath(null);
			setNotice(
				res.branch_deleted
					? `Removed worktree and deleted merged branch ${res.branch_deleted}`
					: (res.branch_delete_note ?? "Removed safe worktree"),
			);
			await onReload?.();
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusyPath(null);
		}
	}

	async function handleBatchRemoveSafe() {
		if (!localPath || safePaths.length === 0) return;
		setBusyPath("__batch__");
		setError(null);
		setNotice(null);
		try {
			const res = await batchRemoveSafeWorktrees(localPath, safePaths, deleteBranch);
			setConfirmBatch(false);
			setNotice(
				`Removed ${res.removed_count} safe worktree(s)` +
					(res.skipped_count > 0 ? `, skipped ${res.skipped_count}` : "") +
					(res.error_count > 0 ? `, errors ${res.error_count}` : ""),
			);
			await onReload?.();
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusyPath(null);
		}
	}

	function handleCopyCmd(wt: WorktreeState) {
		void navigator.clipboard.writeText(buildWorktreeCleanupCommand(wt, deleteBranch));
		setCopiedPath(wt.path);
		setTimeout(() => setCopiedPath(null), 2000);
	}

	return (
		<div>
			<div className="mb-2 flex items-center justify-between gap-2">
				<span className="flex items-center gap-1.5 text-xs font-medium uppercase text-muted-foreground">
					<IconGitFork size={14} />
					Worktrees ({worktrees.length})
				</span>
				{counts.safe > 0 && (
					<label className="flex cursor-pointer items-center gap-1 text-[10px] text-muted-foreground">
						<input
							type="checkbox"
							checked={deleteBranch}
							onChange={(e) => setDeleteBranch(e.target.checked)}
							className="h-3 w-3 rounded border-border"
						/>
						Delete merged branch
					</label>
				)}
			</div>

			{worktrees.length > 1 && (
				<div className="mb-2 flex flex-wrap items-center gap-1">
					{(
						[
							["all", `All (${worktrees.length})`],
							["safe_to_remove", `Safe (${counts.safe})`],
							["unique_commits", `Unique (${counts.unique})`],
							["dirty", `Dirty (${counts.dirty})`],
						] as Array<[BucketFilter, string]>
					).map(([key, label]) => (
						<button
							key={key}
							type="button"
							onClick={() => setBucketFilter(key)}
							className={cn(
								"rounded px-2 py-0.5 text-[10px] font-medium transition-colors",
								bucketFilter === key
									? "bg-primary/20 text-primary"
									: "bg-muted text-muted-foreground hover:text-foreground",
							)}
						>
							{label}
						</button>
					))}

					{canActLocally && safePaths.length > 0 && (
						<div className="ml-auto flex items-center gap-1">
							{confirmBatch ? (
								<>
									<button
										type="button"
										disabled={busyPath !== null}
										onClick={() => {
											void handleBatchRemoveSafe();
										}}
										className="rounded bg-destructive px-2 py-0.5 text-[10px] font-medium text-white hover:bg-destructive/90 disabled:opacity-50"
									>
										{busyPath === "__batch__" ? "Removing..." : `Confirm (${safePaths.length})`}
									</button>
									<button
										type="button"
										disabled={busyPath !== null}
										onClick={() => setConfirmBatch(false)}
										className="rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground"
									>
										Cancel
									</button>
								</>
							) : (
								<button
									type="button"
									disabled={busyPath !== null}
									onClick={() => setConfirmBatch(true)}
									className="inline-flex items-center gap-1 rounded border border-destructive/40 px-2 py-0.5 text-[10px] text-destructive hover:bg-destructive/10"
								>
									<IconTrash size={11} />
									Remove safe ({safePaths.length})
								</button>
							)}
						</div>
					)}
				</div>
			)}

			{notice && (
				<div className="mb-2 rounded border border-success/40 bg-success/10 px-2.5 py-1.5 text-[11px] text-success">
					{notice}
				</div>
			)}
			{error && (
				<div className="mb-2 rounded border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-[11px] text-destructive">
					{error}
				</div>
			)}

			{worktrees.length > 5 && (
				<div className="relative mb-2">
					<IconSearch
						size={14}
						className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
					/>
					<input
						type="text"
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						placeholder="Filter worktrees..."
						className="w-full rounded border border-border bg-card py-1 pl-8 pr-2 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-primary"
					/>
				</div>
			)}

			<div className="space-y-1.5">
				{visible.map(({ wt, bucket, agentKind }) => (
					<WorktreeItemRow
						key={wt.path}
						wt={wt}
						bucket={bucket}
						agentKind={agentKind}
						canActLocally={canActLocally}
						deleteBranch={deleteBranch}
						isConfirming={confirmPath === wt.path}
						busy={busyPath === wt.path}
						anyBusy={busyPath !== null}
						copied={copiedPath === wt.path}
						onStartConfirm={() => setConfirmPath(wt.path)}
						onCancelConfirm={() => setConfirmPath(null)}
						onConfirmRemove={() => {
							void handleRemoveOne(wt.path);
						}}
						onCopyCmd={() => handleCopyCmd(wt)}
					/>
				))}
			</div>

			{filtered.length > DEFAULT_VISIBLE && (
				<button
					type="button"
					onClick={() => setShowAll((prev) => !prev)}
					className="mt-2 text-xs text-primary hover:underline"
				>
					{showAll ? "Show fewer worktrees" : `Show ${remaining} more worktrees`}
				</button>
			)}
		</div>
	);
}
