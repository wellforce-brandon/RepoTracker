import { IconGitBranch, IconSearch } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import type { RepoRow } from "@/hooks/useRepos";
import { cn } from "@/lib/cn";
import {
	buildCompareGroups,
	type CompareDiffReason,
	type MachineReposInput,
} from "@/types/compare";
import { StatusBadge } from "./StatusBadge";

interface CompareViewProps {
	machines: MachineReposInput[];
	loading: boolean;
	onSelectRepo: (repo: RepoRow, machineId: string) => void;
}

const REASON_LABELS: Record<CompareDiffReason, string> = {
	branch: "branch differs",
	commit: "commit differs",
	unpushed: "unpushed",
	dirty: "dirty",
	stashes: "stashes",
	missing: "missing on machine",
};

export function CompareView({ machines, loading, onSelectRepo }: CompareViewProps) {
	const [query, setQuery] = useState("");
	const [onlyDiff, setOnlyDiff] = useState(true);

	const groups = useMemo(() => buildCompareGroups(machines), [machines]);
	const diffCount = useMemo(() => groups.filter((g) => g.differs).length, [groups]);

	const visible = useMemo(() => {
		const needle = query.trim().toLowerCase();
		return groups.filter((g) => {
			if (onlyDiff && !g.differs) return false;
			if (!needle) return true;
			return (
				g.name.toLowerCase().includes(needle) ||
				g.repoKey.toLowerCase().includes(needle) ||
				g.entries.some((e) => (e.repo.currentBranch ?? "").toLowerCase().includes(needle))
			);
		});
	}, [groups, onlyDiff, query]);

	return (
		<div className="flex h-full flex-col gap-4 overflow-hidden">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="relative min-w-60 flex-1 max-w-sm">
					<IconSearch
						size={15}
						className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
					/>
					<input
						type="text"
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						placeholder="Filter repo or branch..."
						className="w-full rounded-lg border border-border bg-card py-1.5 pr-3 pl-8 text-sm text-foreground outline-none focus:border-primary"
					/>
				</div>

				<div className="flex items-center gap-3">
					<div className="inline-flex rounded-lg border border-border bg-card p-0.5 text-xs">
						<button
							type="button"
							onClick={() => setOnlyDiff(true)}
							className={cn(
								"rounded-md px-2.5 py-1 font-medium transition-colors",
								onlyDiff
									? "bg-primary text-primary-foreground"
									: "text-muted-foreground hover:text-foreground",
							)}
						>
							Differences ({diffCount})
						</button>
						<button
							type="button"
							onClick={() => setOnlyDiff(false)}
							className={cn(
								"rounded-md px-2.5 py-1 font-medium transition-colors",
								!onlyDiff
									? "bg-primary text-primary-foreground"
									: "text-muted-foreground hover:text-foreground",
							)}
						>
							All repos ({groups.length})
						</button>
					</div>
				</div>
			</div>

			{loading && groups.length === 0 ? (
				<div className="py-12 text-center text-sm text-muted-foreground">
					Loading cross-machine repository data...
				</div>
			) : visible.length === 0 ? (
				<div className="py-12 text-center text-sm text-muted-foreground">
					No repositories match the current filter.
				</div>
			) : (
				<div className="flex-1 space-y-3 overflow-auto pr-1">
					{visible.map((group) => (
						<div
							key={group.repoKey}
							className="overflow-hidden rounded-lg border border-border bg-card"
						>
							<div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-4 py-2">
								<div className="min-w-0">
									<div className="flex items-center gap-2">
										<span className="font-semibold text-sm">{group.name}</span>
										<span className="truncate font-mono text-xs text-muted-foreground">
											{group.repoKey}
										</span>
									</div>
								</div>
								<div className="flex flex-wrap items-center gap-1.5">
									{group.diffReasons.map((reason) => (
										<span
											key={reason}
											className="rounded bg-warning/20 px-1.5 py-0.5 text-[11px] font-medium text-warning"
										>
											{REASON_LABELS[reason]}
										</span>
									))}
									{group.missingMachines.length > 0 && (
										<span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
											absent on {group.missingMachines.join(", ")}
										</span>
									)}
								</div>
							</div>

							<div className="divide-y divide-border">
								{group.entries.map((entry) => (
									<button
										key={`${entry.machineId}-${entry.repo.localPath ?? entry.repo.name}`}
										type="button"
										onClick={() => onSelectRepo(entry.repo, entry.machineId)}
										className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-2 text-left text-xs transition-colors hover:bg-muted/40"
									>
										<div className="flex items-center gap-3 min-w-0">
											<span className="w-24 shrink-0 font-medium text-foreground">
												{entry.displayName}
											</span>
											<span className="inline-flex items-center gap-1 font-mono text-muted-foreground">
												<IconGitBranch size={12} />
												{entry.repo.currentBranch ?? "-"}
											</span>
											{entry.repo.lastCommitSha && (
												<span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
													{entry.repo.lastCommitSha.slice(0, 7)}
												</span>
											)}
										</div>

										<div className="flex flex-wrap items-center gap-3">
											<StatusBadge
												status={entry.repo.syncStatus}
												aheadCount={entry.repo.aheadCount}
												behindCount={entry.repo.behindCount}
											/>
											{entry.dirtyCount > 0 && (
												<span className="font-mono text-warning">{entry.dirtyCount} dirty</span>
											)}
											{entry.stashCount > 0 && (
												<span className="font-mono text-muted-foreground">
													{entry.stashCount} stash
												</span>
											)}
											{entry.worktreeCount > 1 && (
												<span className="font-mono text-muted-foreground">
													{entry.worktreeCount} wt
												</span>
											)}
											{entry.planFileCount > 0 && (
												<span className="font-mono text-warning">{entry.planFileCount} plan</span>
											)}
										</div>
									</button>
								))}
							</div>
						</div>
					))}
				</div>
			)}
		</div>
	);
}
