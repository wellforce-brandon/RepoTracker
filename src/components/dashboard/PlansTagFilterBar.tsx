import { IconGitMerge, IconTag, IconX } from "@tabler/icons-react";
import { cn } from "@/lib/cn";

interface PlansTagFilterBarProps {
	availableTags: Array<{ slug: string; count: number }>;
	selectedTags: string[];
	onToggleTag: (slug: string) => void;
	onClearTags: () => void;
	needsReviewOnly: boolean;
	needsReviewCount: number;
	onToggleNeedsReview: () => void;
	hasOverlapOnly?: boolean;
	overlapCount?: number;
	onToggleHasOverlap?: () => void;
	onOpenTaxonomy: () => void;
}

export function PlansTagFilterBar({
	availableTags,
	selectedTags,
	onToggleTag,
	onClearTags,
	needsReviewOnly,
	needsReviewCount,
	onToggleNeedsReview,
	hasOverlapOnly = false,
	overlapCount = 0,
	onToggleHasOverlap,
	onOpenTaxonomy,
}: PlansTagFilterBarProps) {
	return (
		<div className="flex flex-wrap items-center justify-between gap-2 text-xs">
			<div className="flex flex-wrap items-center gap-1.5">
				<button
					type="button"
					onClick={onToggleNeedsReview}
					className={cn(
						"rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors",
						needsReviewOnly
							? "border-warning bg-warning/20 text-warning"
							: "border-border bg-card text-muted-foreground hover:text-foreground",
					)}
				>
					Needs review ({needsReviewCount})
				</button>
				{onToggleHasOverlap && (
					<button
						type="button"
						onClick={onToggleHasOverlap}
						className={cn(
							"inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors",
							hasOverlapOnly
								? "border-destructive bg-destructive/15 text-destructive"
								: "border-border bg-card text-muted-foreground hover:text-foreground",
						)}
					>
						<IconGitMerge size={11} />
						Has overlap ({overlapCount})
					</button>
				)}
				{availableTags.slice(0, 10).map((t) => {
					const active = selectedTags.includes(t.slug);
					return (
						<button
							key={t.slug}
							type="button"
							onClick={() => onToggleTag(t.slug)}
							className={cn(
								"inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors",
								active
									? "border-primary bg-primary/15 font-medium text-primary"
									: "border-border bg-card text-muted-foreground hover:text-foreground",
							)}
						>
							<IconTag size={10} />
							{t.slug}
							<span className="font-mono text-[10px] opacity-75">{t.count}</span>
						</button>
					);
				})}
				{selectedTags.length > 0 && (
					<button
						type="button"
						onClick={onClearTags}
						className="inline-flex items-center gap-0.5 text-[11px] text-muted-foreground hover:text-foreground"
					>
						<IconX size={11} />
						Clear tags
					</button>
				)}
			</div>

			<button
				type="button"
				onClick={onOpenTaxonomy}
				className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
			>
				<IconTag size={12} />
				Taxonomy
			</button>
		</div>
	);
}
