import { IconEye, IconEyeOff, IconSearch, IconStarFilled } from "@tabler/icons-react";
import { cn } from "@/lib/cn";

interface CompareToolbarProps {
	query: string;
	onQueryChange: (value: string) => void;
	onlyDiff: boolean;
	onOnlyDiffChange: (value: boolean) => void;
	diffCount: number;
	totalCount: number;
	pinnedInViewCount: number;
	showOnlyPinned: boolean;
	onToggleOnlyPinned: () => void;
	hideGithubOnly: boolean;
	githubOnlyCount: number;
	onToggleHideGithubOnly: () => void;
}

export function CompareToolbar({
	query,
	onQueryChange,
	onlyDiff,
	onOnlyDiffChange,
	diffCount,
	totalCount,
	pinnedInViewCount,
	showOnlyPinned,
	onToggleOnlyPinned,
	hideGithubOnly,
	githubOnlyCount,
	onToggleHideGithubOnly,
}: CompareToolbarProps) {
	const githubOnlyState = hideGithubOnly ? "Hidden" : "Shown";
	const githubOnlyLabel =
		githubOnlyCount > 0
			? `GitHub only: ${githubOnlyState} (${githubOnlyCount})`
			: `GitHub only: ${githubOnlyState}`;

	return (
		<div className="flex flex-wrap items-center justify-between gap-3">
			<div className="relative min-w-60 flex-1 max-w-sm">
				<IconSearch
					size={15}
					className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
				/>
				<input
					type="text"
					value={query}
					onChange={(e) => onQueryChange(e.target.value)}
					placeholder="Filter repo or branch..."
					className="w-full rounded-lg border border-border bg-card py-1.5 pr-3 pl-8 text-sm text-foreground outline-none focus:border-primary"
				/>
			</div>

			<div className="flex flex-wrap items-center gap-3">
				{pinnedInViewCount > 0 && (
					<button
						type="button"
						aria-pressed={showOnlyPinned}
						onClick={onToggleOnlyPinned}
						className={cn(
							"inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
							showOnlyPinned
								? "border-warning/50 bg-warning/15 text-warning"
								: "border-border bg-card text-muted-foreground hover:text-foreground",
						)}
					>
						<IconStarFilled size={13} />
						Pinned ({pinnedInViewCount})
					</button>
				)}

				<button
					type="button"
					aria-pressed={hideGithubOnly}
					onClick={onToggleHideGithubOnly}
					title={
						hideGithubOnly
							? "Uncloned GitHub-only rows are hidden. Click to show them."
							: "Uncloned GitHub-only rows are shown. Click to hide them."
					}
					className={cn(
						"inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
						hideGithubOnly
							? "border-primary/40 bg-primary/15 text-primary"
							: "border-border bg-card text-muted-foreground hover:text-foreground",
					)}
				>
					{hideGithubOnly ? <IconEyeOff size={14} /> : <IconEye size={14} />}
					{githubOnlyLabel}
				</button>

				<div className="inline-flex rounded-lg border border-border bg-card p-0.5 text-xs">
					<button
						type="button"
						onClick={() => onOnlyDiffChange(true)}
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
						onClick={() => onOnlyDiffChange(false)}
						className={cn(
							"rounded-md px-2.5 py-1 font-medium transition-colors",
							!onlyDiff
								? "bg-primary text-primary-foreground"
								: "text-muted-foreground hover:text-foreground",
						)}
					>
						All repos ({totalCount})
					</button>
				</div>
			</div>
		</div>
	);
}
