import { IconChecklist, IconGitMerge } from "@tabler/icons-react";
import { useMemo, useRef } from "react";
import { PagerFooter } from "@/components/ui/PagerFooter";
import { usePagedTable } from "@/hooks/usePagedTable";
import { cn } from "@/lib/cn";
import { buildNamedPageKeys } from "@/lib/pagination";
import type { GroupedPlanItem } from "@/types/plans";
import type { OverlapCluster } from "@/types/tags";
import { statusPillClasses } from "./PlanTagChips";

function spineForPlanStatus(status: string): string {
	if (status === "done") return "var(--success)";
	if (status === "active") return "var(--info)";
	if (status === "stale") return "var(--warning)";
	if (status === "dropped" || status === "superseded") return "var(--danger)";
	return "var(--text-3)";
}

interface PlansTableProps {
	rows: GroupedPlanItem[];
	totalSourceCount: number;
	loading: boolean;
	hasWritableRows: boolean;
	allWritableSelected: boolean;
	selectedKeys: Set<string>;
	activeGroupKey: string | null;
	resetKey: string;
	resolveLocalRepoPath: (g: GroupedPlanItem) => string | null;
	getOverlapForGroup: (g: GroupedPlanItem) => OverlapCluster | null;
	onSelectRow: (groupKey: string) => void;
	onOpenRow?: (groupKey: string) => void;
	onToggleCheck: (groupKey: string) => void;
	onToggleSelectAll: () => void;
}

export function PlansTable({
	rows,
	totalSourceCount,
	loading,
	hasWritableRows,
	allWritableSelected,
	selectedKeys,
	activeGroupKey,
	resetKey,
	resolveLocalRepoPath,
	getOverlapForGroup,
	onSelectRow,
	onOpenRow,
	onToggleCheck,
	onToggleSelectAll,
}: PlansTableProps) {
	const wrapRef = useRef<HTMLDivElement>(null);
	const pager = usePagedTable({
		containerRef: wrapRef,
		totalItems: rows.length,
		rowHeight: 46,
		resetKey,
	});
	const pageKeys = useMemo(
		() => buildNamedPageKeys(rows, pager.pageSize, (g) => g.title ?? g.path, "alpha"),
		[rows, pager.pageSize],
	);
	const pageRows = rows.slice(pager.startIndex, pager.endIndex);

	return (
		<div className="rt-panel flex min-h-0 flex-1 flex-col overflow-hidden">
			<div ref={wrapRef} onWheel={pager.onWheel} className="min-h-0 flex-1 overflow-hidden">
				<table className="rt-table">
					<thead>
						<tr>
							<th className="rt-sort-active" style={{ width: "44%" }}>
								<div className="flex items-center gap-2">
									{hasWritableRows && (
										<input
											type="checkbox"
											aria-label="Select all local plans"
											checked={allWritableSelected}
											onChange={onToggleSelectAll}
											className="h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
										/>
									)}
									<span>Plan & Repository</span>
								</div>
							</th>
							<th style={{ width: "26%" }}>Status</th>
							<th style={{ width: "16%" }}>Machines</th>
							<th style={{ width: "14%" }}>Tasks</th>
						</tr>
					</thead>
					<tbody>
						{loading && totalSourceCount === 0 ? (
							<tr>
								<td colSpan={4} className="py-12 text-center text-[var(--text-3)]">
									Loading plans...
								</td>
							</tr>
						) : pageRows.length === 0 ? (
							<tr>
								<td colSpan={4} className="py-12 text-center text-[var(--text-3)]">
									<div className="flex flex-col items-center gap-2">
										<IconChecklist size={28} className="opacity-45" />
										<span>No matching Markdown plan files found.</span>
									</div>
								</td>
							</tr>
						) : (
							pageRows.map((group) => {
								const overlap = getOverlapForGroup(group);
								const canWriteLocal = Boolean(resolveLocalRepoPath(group) && !group.sourceWorktree);
								const totalTasks = group.openTasks + group.doneTasks;
								return (
									<tr
										key={group.groupKey}
										aria-selected={activeGroupKey === group.groupKey}
										onClick={() => onSelectRow(group.groupKey)}
										onDoubleClick={() => onOpenRow?.(group.groupKey)}
									>
										<td>
											<div className="flex min-w-0 items-center gap-2">
												<span
													className="h-6 w-1 shrink-0 rounded-full"
													style={{ background: spineForPlanStatus(group.status) }}
												/>
												{hasWritableRows && (
													<input
														type="checkbox"
														aria-label={`Select ${group.title ?? group.path}`}
														disabled={!canWriteLocal}
														checked={selectedKeys.has(group.groupKey)}
														onClick={(e) => e.stopPropagation()}
														onChange={() => onToggleCheck(group.groupKey)}
														className="h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
													/>
												)}
												<div className="min-w-0">
													<div className="truncate font-semibold text-[var(--text)]">
														{group.title ?? "(title redacted)"}
													</div>
													<div className="truncate font-mono text-[10px] text-[var(--text-3)]">
														{group.repoName}
													</div>
												</div>
											</div>
										</td>
										<td>
											<div className="flex items-center gap-1">
												<span
													className={cn(
														"rounded border px-1.5 py-0.5 text-[10px] font-medium",
														statusPillClasses(group.status),
													)}
												>
													{group.status}
												</span>
												{overlap && (
													<IconGitMerge
														size={12}
														className="shrink-0 text-[var(--warning)]"
														title={overlap.badge}
													/>
												)}
											</div>
										</td>
										<td>
											<span className="font-mono text-[11px] text-[var(--text-2)]">
												{group.machines.length} host{group.machines.length === 1 ? "" : "s"}
											</span>
										</td>
										<td>
											<span className="font-mono text-[11px] text-[var(--text-2)]">
												{totalTasks > 0 ? `${group.doneTasks}/${totalTasks}` : "-"}
											</span>
										</td>
									</tr>
								);
							})
						)}
					</tbody>
				</table>
			</div>
			<PagerFooter
				page={pager.page}
				totalPages={pager.totalPages}
				totalItems={rows.length}
				startIndex={pager.startIndex}
				endIndex={pager.endIndex}
				pageKeys={pageKeys}
				onPageChange={pager.setPage}
			/>
		</div>
	);
}
