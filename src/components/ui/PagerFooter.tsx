import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import type { PageDescriptor } from "@/lib/pagination";

interface PagerFooterProps {
	page: number;
	totalPages: number;
	totalItems: number;
	startIndex: number;
	endIndex: number;
	pageKeys: PageDescriptor[];
	summary?: string;
	onPageChange: (page: number) => void;
}

function selectVisibleKeys(
	pages: PageDescriptor[],
	current: number,
): Array<PageDescriptor | "gap"> {
	if (pages.length <= 7) return pages;
	const keep = new Set<number>([0, pages.length - 1, current - 1, current, current + 1]);
	const ordered = pages.filter((p) => keep.has(p.pageIndex));
	const result: Array<PageDescriptor | "gap"> = [];
	for (let i = 0; i < ordered.length; i += 1) {
		const item = ordered[i];
		if (!item) continue;
		const prev = ordered[i - 1];
		if (prev && item.pageIndex - prev.pageIndex > 1) {
			result.push("gap");
		}
		result.push(item);
	}
	return result;
}

export function PagerFooter({
	page,
	totalPages,
	totalItems,
	startIndex,
	endIndex,
	pageKeys,
	summary,
	onPageChange,
}: PagerFooterProps) {
	const visible = selectVisibleKeys(pageKeys, page);
	const leftLabel =
		summary ?? (totalItems === 0 ? "0 items" : `${startIndex + 1} to ${endIndex} of ${totalItems}`);

	return (
		<div className="rt-pager flex h-11 shrink-0 items-center justify-between gap-2 px-3 text-xs text-[var(--text-3)]">
			<span className="truncate font-mono text-[11px]">{leftLabel}</span>

			{totalPages > 1 && (
				<nav className="rt-page-keys" aria-label="Pages">
					{visible.map((entry, idx) =>
						entry === "gap" ? (
							<span
								key={`gap-${visible[idx - 1] !== "gap" ? (visible[idx - 1] as PageDescriptor).pageIndex : idx}`}
								className="px-1 font-mono text-[10px] text-[var(--text-3)]"
							>
								..
							</span>
						) : (
							<button
								key={entry.pageIndex}
								type="button"
								aria-current={entry.pageIndex === page ? "page" : undefined}
								onClick={() => onPageChange(entry.pageIndex)}
								className="rt-page-key"
							>
								{entry.label}
							</button>
						),
					)}
				</nav>
			)}

			<div className="flex shrink-0 items-center gap-1.5">
				<button
					type="button"
					aria-label="Previous page"
					disabled={page <= 0}
					onClick={() => onPageChange(page - 1)}
					className="rt-key min-h-[28px] px-2"
				>
					<IconChevronLeft size={14} />
				</button>
				<button
					type="button"
					aria-label="Next page"
					disabled={page >= totalPages - 1}
					onClick={() => onPageChange(page + 1)}
					className="rt-key min-h-[28px] px-2"
				>
					<IconChevronRight size={14} />
				</button>
			</div>
		</div>
	);
}
