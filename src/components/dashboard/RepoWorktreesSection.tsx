import { IconGitFork, IconLock, IconSearch, IconTrash } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import type { WorktreeState } from "@/types/snapshot";

interface RepoWorktreesSectionProps {
	worktrees: WorktreeState[];
}

const DEFAULT_VISIBLE = 10;

export function RepoWorktreesSection({ worktrees }: RepoWorktreesSectionProps) {
	const [query, setQuery] = useState("");
	const [showAll, setShowAll] = useState(false);

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q) return worktrees;
		return worktrees.filter(
			(wt) => wt.path.toLowerCase().includes(q) || (wt.branch?.toLowerCase().includes(q) ?? false),
		);
	}, [worktrees, query]);

	if (worktrees.length === 0) return null;

	const visible = showAll ? filtered : filtered.slice(0, DEFAULT_VISIBLE);
	const remaining = filtered.length - visible.length;

	return (
		<div>
			<div className="mb-2 flex items-center justify-between">
				<span className="flex items-center gap-1.5 text-xs font-medium uppercase text-muted-foreground">
					<IconGitFork size={14} />
					Worktrees ({worktrees.length})
				</span>
			</div>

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
				{visible.map((wt) => {
					const dirty = wt.staged + wt.unstaged + wt.untracked + wt.conflicted;
					return (
						<div
							key={wt.path}
							className="rounded border border-border bg-card/60 px-2.5 py-1.5 text-xs"
						>
							<div className="flex items-center justify-between gap-2">
								<span className="truncate font-mono font-medium">
									{wt.branch ?? (wt.head ? wt.head.slice(0, 8) : "(detached)")}
								</span>
								<div className="flex shrink-0 items-center gap-1">
									{wt.is_main && (
										<span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
											main
										</span>
									)}
									{wt.locked && (
										<span
											className="inline-flex items-center gap-0.5 rounded bg-warning/20 px-1.5 py-0.5 text-[10px] text-warning"
											title="Locked worktree"
										>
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
										<span className="rounded bg-primary/20 px-1.5 py-0.5 text-[10px] text-primary">
											merged
										</span>
									)}
									{dirty > 0 && (
										<span className="rounded bg-warning/20 px-1.5 py-0.5 text-[10px] text-warning">
											{dirty} dirty
										</span>
									)}
									{wt.status_skipped && (
										<span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
											skipped
										</span>
									)}
								</div>
							</div>
							<div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
								{wt.path}
							</div>
						</div>
					);
				})}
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
