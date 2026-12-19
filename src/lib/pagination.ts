export interface PageDescriptor {
	pageIndex: number;
	start: number;
	end: number;
	label: string;
}

export function clampPage(page: number, totalPages: number): number {
	if (totalPages <= 0) return 0;
	return Math.max(0, Math.min(page, totalPages - 1));
}

export function slicePage<T>(items: readonly T[], page: number, pageSize: number): T[] {
	if (items.length === 0 || pageSize <= 0) return [];
	const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
	const safePage = clampPage(page, totalPages);
	const start = safePage * pageSize;
	return items.slice(start, start + pageSize);
}

function compactAlpha(raw: string): string {
	const trimmed = raw.trim();
	const first = trimmed[0];
	return first ? first.toUpperCase() : "";
}

export function buildNamedPageKeys<T>(
	items: readonly T[],
	pageSize: number,
	getLabel?: (item: T) => string,
	mode: "alpha" | "raw" = "alpha",
): PageDescriptor[] {
	if (items.length === 0 || pageSize <= 0) return [];
	const totalPages = Math.ceil(items.length / pageSize);
	const pages: PageDescriptor[] = [];

	for (let p = 0; p < totalPages; p += 1) {
		const start = p * pageSize;
		const end = Math.min(items.length, start + pageSize);
		let label = String(p + 1);

		if (getLabel && totalPages > 1) {
			const firstItem = items[start];
			const lastItem = items[end - 1];
			const firstRaw = firstItem !== undefined ? getLabel(firstItem).trim() : "";
			const lastRaw = lastItem !== undefined ? getLabel(lastItem).trim() : "";
			const first = mode === "alpha" ? compactAlpha(firstRaw) : firstRaw;
			const last = mode === "alpha" ? compactAlpha(lastRaw) : lastRaw;
			if (first && last) {
				label = first === last ? first : `${first}-${last}`;
			}
		} else if (totalPages === 1) {
			label = "1";
		}

		pages.push({ pageIndex: p, start, end, label });
	}

	// If multiple pages collapse to identical labels (e.g. all start with "R"), fall back to page numbers.
	if (pages.length > 1) {
		const unique = new Set(pages.map((d) => d.label));
		if (unique.size < pages.length) {
			return pages.map((d, idx) => ({ ...d, label: String(idx + 1) }));
		}
	}

	return pages;
}

export function formatShortTimeBucket(dateStr: string | null): string {
	if (!dateStr) return "n/a";
	const ms = Date.parse(dateStr);
	if (Number.isNaN(ms)) return "n/a";
	const diffSecs = Math.max(0, Math.floor((Date.now() - ms) / 1000));
	if (diffSecs < 3600) return "Now";
	if (diffSecs < 86400) return `${Math.floor(diffSecs / 3600)}h`;
	const days = Math.floor(diffSecs / 86400);
	if (days < 30) return `${days}d`;
	return `${Math.floor(days / 30)}mo`;
}
