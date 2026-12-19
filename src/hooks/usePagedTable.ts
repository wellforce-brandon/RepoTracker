import { type RefObject, useCallback, useEffect, useRef, useState, type WheelEvent } from "react";
import { clampPage } from "@/lib/pagination";

interface UsePagedTableArgs {
	containerRef: RefObject<HTMLElement | null>;
	totalItems: number;
	rowHeight: number;
	headerHeight?: number;
	resetKey?: string | number;
	fallbackPageSize?: number;
}

export function usePagedTable({
	containerRef,
	totalItems,
	rowHeight,
	headerHeight = 36,
	resetKey,
	fallbackPageSize = 10,
}: UsePagedTableArgs) {
	const [pageSize, setPageSize] = useState(fallbackPageSize);
	const [page, setPageState] = useState(0);
	const lastWheelRef = useRef(0);
	const prevResetRef = useRef(resetKey);

	useEffect(() => {
		const el = containerRef.current;
		if (!el) return;

		const compute = () => {
			const rect = el.getBoundingClientRect();
			const usable = rect.height - headerHeight;
			if (usable > 0 && rowHeight > 0) {
				const next = Math.max(4, Math.floor(usable / rowHeight));
				setPageSize((prev) => (prev === next ? prev : next));
			}
		};

		compute();
		if (typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(compute);
		observer.observe(el);
		return () => observer.disconnect();
	}, [containerRef, rowHeight, headerHeight]);

	useEffect(() => {
		if (prevResetRef.current !== resetKey) {
			prevResetRef.current = resetKey;
			setPageState(0);
		}
	}, [resetKey]);

	const totalPages = Math.max(1, Math.ceil(totalItems / Math.max(1, pageSize)));
	const safePage = clampPage(page, totalPages);

	useEffect(() => {
		if (safePage !== page) setPageState(safePage);
	}, [safePage, page]);

	const setPage = useCallback(
		(next: number) => {
			setPageState(clampPage(next, totalPages));
		},
		[totalPages],
	);

	const nextPage = useCallback(() => {
		setPageState((prev) => clampPage(prev + 1, totalPages));
	}, [totalPages]);

	const prevPage = useCallback(() => {
		setPageState((prev) => clampPage(prev - 1, totalPages));
	}, [totalPages]);

	const onWheel = useCallback(
		(e: WheelEvent<HTMLElement>) => {
			if (totalPages <= 1) return;
			if (Math.abs(e.deltaY) < 12) return;
			const now = Date.now();
			if (now - lastWheelRef.current < 140) return;
			lastWheelRef.current = now;
			if (e.deltaY > 0) nextPage();
			else prevPage();
		},
		[totalPages, nextPage, prevPage],
	);

	const startIndex = totalItems === 0 ? 0 : safePage * pageSize;
	const endIndex = totalItems === 0 ? 0 : Math.min(totalItems, startIndex + pageSize);

	return {
		page: safePage,
		setPage,
		pageSize,
		totalPages,
		startIndex,
		endIndex,
		onWheel,
		nextPage,
		prevPage,
	};
}
