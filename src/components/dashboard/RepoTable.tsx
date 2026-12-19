import { IconAlertTriangle, IconArrowDown, IconArrowsSort, IconArrowUp } from "@tabler/icons-react";
import {
	flexRender,
	getCoreRowModel,
	getFilteredRowModel,
	getSortedRowModel,
	type SortingState,
	useReactTable,
} from "@tanstack/react-table";
import { useEffect, useMemo, useRef, useState } from "react";
import { PagerFooter } from "@/components/ui/PagerFooter";
import { usePagedTable } from "@/hooks/usePagedTable";
import { usePinnedRepos } from "@/hooks/usePinnedRepos";
import type { RepoRow } from "@/hooks/useRepos";
import { isModalOpen, isTypingTarget } from "@/lib/keyboard";
import { buildNamedPageKeys, formatShortTimeBucket } from "@/lib/pagination";
import { partitionPinned } from "@/lib/pinned-repos";
import { PinRepoButton } from "./PinRepoButton";
import { buildRepoTableColumns } from "./repo-table-columns";

interface RepoTableProps {
	repos: RepoRow[];
	query: string;
	selectedRepoId: number | null;
	onRowClick: (repo: RepoRow) => void;
}

const SECONDARY_COLUMN_IDS = [
	"syncStatus",
	"currentBranch",
	"signals",
	"tags",
	"lastCommitDate",
	"localPath",
] as const;

function getSpineColor(repo: RepoRow): string {
	if (repo.probeError || repo.syncStatus === "diverged") return "var(--danger)";
	if (repo.hasUncommitted || repo.syncStatus === "behind") return "var(--warning)";
	if (repo.syncStatus === "ahead") return "var(--info)";
	if (repo.syncStatus === "synced") return "var(--success)";
	return "var(--text-3)";
}

export function RepoTable({ repos, query, selectedRepoId, onRowClick }: RepoTableProps) {
	const [sorting, setSorting] = useState<SortingState>([{ id: "name", desc: false }]);
	const [colPage, setColPage] = useState(0);
	const [colsPerPage, setColsPerPage] = useState(2);
	const tableWrapRef = useRef<HTMLDivElement>(null);
	const { isRepoPinned, toggleRepoPin } = usePinnedRepos();

	const columns = useMemo(
		() => buildRepoTableColumns({ isPinned: isRepoPinned, onTogglePin: toggleRepoPin }),
		[isRepoPinned, toggleRepoPin],
	);

	const table = useReactTable({
		data: repos,
		columns,
		state: { sorting, globalFilter: query },
		onSortingChange: setSorting,
		getCoreRowModel: getCoreRowModel(),
		getSortedRowModel: getSortedRowModel(),
		getFilteredRowModel: getFilteredRowModel(),
	});

	const rawRows = table.getRowModel().rows;
	const orderedRows = useMemo(
		() => partitionPinned(rawRows, (row) => isRepoPinned(row.original)),
		[rawRows, isRepoPinned],
	);

	useEffect(() => {
		const el = tableWrapRef.current;
		if (!el) return;
		const measure = () => {
			const w = el.getBoundingClientRect().width;
			const next = w >= 860 ? 5 : w >= 680 ? 4 : w >= 520 ? 3 : 2;
			setColsPerPage(next);
		};
		measure();
		if (typeof ResizeObserver === "undefined") return;
		const ro = new ResizeObserver(measure);
		ro.observe(el);
		return () => ro.disconnect();
	}, []);

	const rowHeight =
		typeof document !== "undefined" &&
		document.documentElement.getAttribute("data-density") === "compact"
			? 36
			: 44;

	const pager = usePagedTable({
		containerRef: tableWrapRef,
		totalItems: orderedRows.length,
		rowHeight,
		resetKey: `${query}|${sorting.map((s) => `${s.id}:${s.desc}`).join(",")}`,
	});

	const totalColPages = Math.max(1, Math.ceil(SECONDARY_COLUMN_IDS.length / colsPerPage));
	const safeColPage = colPage % totalColPages;
	const visibleSecondaryIds = SECONDARY_COLUMN_IDS.slice(
		safeColPage * colsPerPage,
		safeColPage * colsPerPage + colsPerPage,
	);
	const hiddenColCount = Math.max(0, SECONDARY_COLUMN_IDS.length - visibleSecondaryIds.length);

	const sortId = sorting[0]?.id ?? "name";
	const pageKeys = useMemo(
		() =>
			buildNamedPageKeys(
				orderedRows,
				pager.pageSize,
				(r) =>
					sortId === "lastCommitDate"
						? formatShortTimeBucket(r.original.lastCommitDate)
						: r.original.name,
				sortId === "lastCommitDate" ? "raw" : "alpha",
			),
		[orderedRows, pager.pageSize, sortId],
	);

	const pageRows = orderedRows.slice(pager.startIndex, pager.endIndex);

	useEffect(() => {
		const handleKey = (e: KeyboardEvent) => {
			if (isTypingTarget(e.target) || isModalOpen()) return;
			if (e.shiftKey && e.key === "ArrowRight") {
				e.preventDefault();
				setColPage((p) => (p + 1) % totalColPages);
			} else if (e.shiftKey && e.key === "ArrowLeft") {
				e.preventDefault();
				setColPage((p) => (p - 1 + totalColPages) % totalColPages);
			} else if (e.key === "ArrowRight") {
				e.preventDefault();
				pager.nextPage();
			} else if (e.key === "ArrowLeft") {
				e.preventDefault();
				pager.prevPage();
			} else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
				if (orderedRows.length === 0) return;
				e.preventDefault();
				const idx = orderedRows.findIndex((r) => r.original.id === selectedRepoId);
				const nextIdx =
					e.key === "ArrowDown"
						? idx < 0
							? 0
							: Math.min(orderedRows.length - 1, idx + 1)
						: idx < 0
							? 0
							: Math.max(0, idx - 1);
				const nextRow = orderedRows[nextIdx];
				if (nextRow) {
					onRowClick(nextRow.original);
					pager.setPage(Math.floor(nextIdx / pager.pageSize));
				}
			}
		};
		window.addEventListener("keydown", handleKey);
		return () => window.removeEventListener("keydown", handleKey);
	}, [orderedRows, selectedRepoId, onRowClick, pager, totalColPages]);

	const headerLookup = new Map((table.getHeaderGroups()[0]?.headers ?? []).map((h) => [h.id, h]));

	return (
		<div className="rt-panel flex min-h-0 flex-1 flex-col overflow-hidden">
			<div ref={tableWrapRef} onWheel={pager.onWheel} className="min-h-0 flex-1 overflow-hidden">
				<table className="rt-table">
					<thead>
						<tr>
							<th
								className={sortId === "name" ? "rt-sort-active cursor-pointer" : "cursor-pointer"}
								style={{ width: "36%" }}
								onClick={headerLookup.get("name")?.column.getToggleSortingHandler()}
							>
								<span className="inline-flex items-center gap-1">
									Repository
									{sortId === "name" ? (
										sorting[0]?.desc ? (
											<IconArrowDown size={12} />
										) : (
											<IconArrowUp size={12} />
										)
									) : (
										<IconArrowsSort size={12} className="opacity-35" />
									)}
								</span>
							</th>
							{visibleSecondaryIds.map((colId, idx) => {
								const header = headerLookup.get(colId);
								const isLast = idx === visibleSecondaryIds.length - 1;
								const canSort = Boolean(header?.column.getCanSort());
								const sorted = header?.column.getIsSorted();
								return (
									<th key={colId} className={sorted ? "rt-sort-active" : undefined}>
										<div className="flex items-center justify-between gap-1">
											<button
												type="button"
												onClick={canSort ? header?.column.getToggleSortingHandler() : undefined}
												className="inline-flex min-w-0 items-center gap-1 text-left"
											>
												<span className="truncate">
													{header
														? flexRender(header.column.columnDef.header, header.getContext())
														: colId}
												</span>
												{canSort &&
													(sorted === "asc" ? (
														<IconArrowUp size={12} />
													) : sorted === "desc" ? (
														<IconArrowDown size={12} />
													) : null)}
											</button>
											{isLast && hiddenColCount > 0 && (
												<button
													type="button"
													title="More columns (Shift+Right)"
													onClick={() => setColPage((p) => (p + 1) % totalColPages)}
													className="rt-key min-h-[20px] shrink-0 px-1.5 font-mono text-[10px]"
												>
													+{hiddenColCount}
												</button>
											)}
										</div>
									</th>
								);
							})}
						</tr>
					</thead>
					<tbody>
						{pageRows.map((row) => {
							const repo = row.original;
							const pinned = isRepoPinned(repo);
							const selected = repo.id === selectedRepoId;
							const cellMap = new Map(row.getVisibleCells().map((c) => [c.column.id, c]));
							return (
								<tr key={row.id} aria-selected={selected} onClick={() => onRowClick(repo)}>
									<td>
										<div className="flex min-w-0 items-center gap-2">
											<span
												className="h-6 w-1 shrink-0 rounded-full"
												style={{ background: getSpineColor(repo) }}
											/>
											<PinRepoButton
												pinned={pinned}
												repoName={repo.name}
												size={13}
												onToggle={() => toggleRepoPin(repo)}
											/>
											<span className="truncate font-semibold text-[var(--text)]">{repo.name}</span>
											{repo.probeError && (
												<span title={repo.probeError} className="shrink-0 text-[var(--danger)]">
													<IconAlertTriangle size={13} />
												</span>
											)}
										</div>
									</td>
									{visibleSecondaryIds.map((colId) => {
										const cell = cellMap.get(colId);
										return (
											<td key={colId}>
												{cell ? flexRender(cell.column.columnDef.cell, cell.getContext()) : null}
											</td>
										);
									})}
								</tr>
							);
						})}
						{orderedRows.length === 0 && (
							<tr>
								<td
									colSpan={1 + visibleSecondaryIds.length}
									className="py-12 text-center text-sm text-[var(--text-3)]"
								>
									No repositories match the current view.
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>

			<PagerFooter
				page={pager.page}
				totalPages={pager.totalPages}
				totalItems={orderedRows.length}
				startIndex={pager.startIndex}
				endIndex={pager.endIndex}
				pageKeys={pageKeys}
				onPageChange={pager.setPage}
			/>
		</div>
	);
}
