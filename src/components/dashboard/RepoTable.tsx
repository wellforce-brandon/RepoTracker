import {
	IconArrowDown,
	IconArrowsSort,
	IconArrowUp,
	IconSearch,
	IconStarFilled,
} from "@tabler/icons-react";
import {
	flexRender,
	getCoreRowModel,
	getFilteredRowModel,
	getSortedRowModel,
	type SortingState,
	useReactTable,
} from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { usePinnedRepos } from "@/hooks/usePinnedRepos";
import type { RepoRow } from "@/hooks/useRepos";
import { cn } from "@/lib/cn";
import { partitionPinned } from "@/lib/pinned-repos";
import { buildRepoTableColumns } from "./repo-table-columns";

interface RepoTableProps {
	repos: RepoRow[];
	onRowClick: (repo: RepoRow) => void;
}

const EMPTY_REPOS: RepoRow[] = [];

export function RepoTable({ repos, onRowClick }: RepoTableProps) {
	const [sorting, setSorting] = useState<SortingState>([]);
	const [globalFilter, setGlobalFilter] = useState("");
	const [onlyPinned, setOnlyPinned] = useState(false);
	const { isRepoPinned, toggleRepoPin } = usePinnedRepos();

	const pinnedInViewCount = useMemo(
		() => repos.filter((repo) => isRepoPinned(repo)).length,
		[repos, isRepoPinned],
	);
	const showOnlyPinned = onlyPinned && pinnedInViewCount > 0;
	const tableData = useMemo(() => {
		if (repos.length === 0) return EMPTY_REPOS;
		if (showOnlyPinned) return repos.filter((repo) => isRepoPinned(repo));
		return repos;
	}, [repos, showOnlyPinned, isRepoPinned]);

	const columns = useMemo(
		() => buildRepoTableColumns({ isPinned: isRepoPinned, onTogglePin: toggleRepoPin }),
		[isRepoPinned, toggleRepoPin],
	);

	const table = useReactTable({
		data: tableData,
		columns,
		state: { sorting, globalFilter },
		onSortingChange: setSorting,
		onGlobalFilterChange: setGlobalFilter,
		getCoreRowModel: getCoreRowModel(),
		getSortedRowModel: getSortedRowModel(),
		getFilteredRowModel: getFilteredRowModel(),
	});

	const orderedRows = partitionPinned(table.getRowModel().rows, (row) =>
		isRepoPinned(row.original),
	);

	return (
		<div className="flex h-full flex-col">
			<div className="mb-4 flex flex-wrap items-center gap-2">
				<div className="relative flex-1">
					<IconSearch
						size={16}
						className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
					/>
					<input
						type="text"
						placeholder="Filter repos..."
						value={globalFilter}
						onChange={(e) => setGlobalFilter(e.target.value)}
						className="w-full rounded-lg border border-border bg-card py-2 pl-9 pr-4 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary"
					/>
				</div>
				{pinnedInViewCount > 0 && (
					<button
						type="button"
						aria-pressed={showOnlyPinned}
						onClick={() => setOnlyPinned((prev) => !prev)}
						className={cn(
							"inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors",
							showOnlyPinned
								? "border-warning/50 bg-warning/15 text-warning"
								: "border-border bg-card text-muted-foreground hover:text-foreground",
						)}
					>
						<IconStarFilled size={13} />
						Pinned ({pinnedInViewCount})
					</button>
				)}
			</div>

			<div className="flex-1 overflow-auto rounded-lg border border-border">
				<table className="w-full">
					<thead className="sticky top-0 bg-card">
						{table.getHeaderGroups().map((headerGroup) => (
							<tr key={headerGroup.id}>
								{headerGroup.headers.map((header) => (
									<th
										key={header.id}
										className={cn(
											"select-none border-b border-border px-3 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground",
											header.column.getCanSort() && "cursor-pointer",
										)}
										style={{ width: header.getSize() }}
										onClick={header.column.getToggleSortingHandler()}
									>
										{header.column.getCanSort() ? (
											<div className="flex items-center gap-1">
												{flexRender(header.column.columnDef.header, header.getContext())}
												{{
													asc: <IconArrowUp size={14} />,
													desc: <IconArrowDown size={14} />,
												}[header.column.getIsSorted() as string] ?? (
													<IconArrowsSort size={14} className="opacity-30" />
												)}
											</div>
										) : (
											flexRender(header.column.columnDef.header, header.getContext())
										)}
									</th>
								))}
							</tr>
						))}
					</thead>
					<tbody>
						{orderedRows.map((row) => {
							const pinned = isRepoPinned(row.original);
							return (
								<tr
									key={row.id}
									onClick={() => onRowClick(row.original)}
									className={cn(
										"cursor-pointer border-b border-border transition-colors hover:bg-card",
										pinned && "bg-warning/[0.04]",
									)}
								>
									{row.getVisibleCells().map((cell) => (
										<td key={cell.id} className="px-3 py-2.5">
											{flexRender(cell.column.columnDef.cell, cell.getContext())}
										</td>
									))}
								</tr>
							);
						})}
						{orderedRows.length === 0 && (
							<tr>
								<td
									colSpan={columns.length}
									className="px-4 py-12 text-center text-muted-foreground"
								>
									No repositories found.
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>
		</div>
	);
}
