import { useMemo, useRef } from "react";
import { PagerFooter } from "@/components/ui/PagerFooter";
import { useExperienceMode } from "@/hooks/useExperienceMode";
import { usePagedTable } from "@/hooks/usePagedTable";
import { buildNamedPageKeys } from "@/lib/pagination";
import { getAttentionKindCopy } from "@/lib/ui-copy";
import {
	formatAgeDuration,
	type WorkerAttentionItem,
	type WorkerMachineSummary,
} from "@/types/worker";

interface RadarTableProps {
	rows: WorkerAttentionItem[];
	totalSourceCount: number;
	loading: boolean;
	activeKey: string | null;
	machineMap: Map<string, WorkerMachineSummary>;
	resetKey: string;
	onSelect: (key: string) => void;
}

export function RadarTable({
	rows,
	totalSourceCount,
	loading,
	activeKey,
	machineMap,
	resetKey,
	onSelect,
}: RadarTableProps) {
	const { mode, isEveryday } = useExperienceMode();
	const wrapRef = useRef<HTMLDivElement>(null);
	const pager = usePagedTable({
		containerRef: wrapRef,
		totalItems: rows.length,
		rowHeight: 46,
		resetKey,
	});
	const pageKeys = useMemo(
		() =>
			buildNamedPageKeys(
				rows,
				pager.pageSize,
				(i) => (i.severity >= 3 ? "High" : i.severity === 2 ? "Med" : "Low"),
				"raw",
			),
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
								{isEveryday ? "Reminder & Project" : "Alert & Repo"}
							</th>
							<th style={{ width: "22%" }}>{isEveryday ? "Computer" : "Machine"}</th>
							<th style={{ width: "20%" }}>Kind</th>
							<th style={{ width: "14%" }}>Age</th>
						</tr>
					</thead>
					<tbody>
						{loading && totalSourceCount === 0 ? (
							<tr>
								<td colSpan={4} className="py-12 text-center text-[var(--text-3)]">
									Loading Radar attention items...
								</td>
							</tr>
						) : pageRows.length === 0 ? (
							<tr>
								<td colSpan={4} className="py-12 text-center text-[var(--text-3)]">
									No attention items match the current filters.
								</td>
							</tr>
						) : (
							pageRows.map((item) => {
								const sevColor =
									item.severity >= 3
										? "var(--danger)"
										: item.severity === 2
											? "var(--warning)"
											: "var(--info)";
								const summary = machineMap.get(item.machine_id);
								const kindCopy = getAttentionKindCopy(item.kind, mode);
								return (
									<tr
										key={item.item_key}
										aria-selected={activeKey === item.item_key}
										onClick={() => onSelect(item.item_key)}
									>
										<td>
											<div className="flex min-w-0 items-center gap-2">
												<span
													className="h-6 w-1 shrink-0 rounded-full"
													style={{ background: sevColor }}
												/>
												<div className="min-w-0">
													<div className="truncate font-semibold text-[var(--text)]">
														{item.repo_key}
													</div>
													<div className="truncate text-[11px] text-[var(--text-3)]">
														{item.reason}
													</div>
												</div>
											</div>
										</td>
										<td>
											<span className="truncate text-xs text-[var(--text-2)]">
												{summary?.display_name ?? item.machine_id}
											</span>
										</td>
										<td>
											<span
												title={kindCopy.description}
												className="font-mono text-[11px]"
												style={{ color: sevColor }}
											>
												{kindCopy.label}
											</span>
										</td>
										<td>
											<span className="font-mono text-[11px] text-[var(--text-3)]">
												{formatAgeDuration(item.age_secs)}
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
