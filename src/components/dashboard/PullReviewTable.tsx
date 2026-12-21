import { useMemo, useRef } from "react";
import { PagerFooter } from "@/components/ui/PagerFooter";
import { useExperienceMode } from "@/hooks/useExperienceMode";
import { usePagedTable } from "@/hooks/usePagedTable";
import { buildNamedPageKeys } from "@/lib/pagination";
import { getPullBucketCopy } from "@/lib/ui-copy";
import type { PullReviewItem } from "@/types/pull-review";
import { getVerdictMeta } from "@/types/pull-safety";
import { pullReviewSelectionKey } from "./PullReviewRow";

interface PullReviewTableProps {
	rows: PullReviewItem[];
	totalBehind: number;
	activeKey: string | null;
	deselected: Set<string>;
	canQueueRemote: boolean;
	batchRunning: boolean;
	resetKey: string;
	onSelect: (key: string) => void;
	onToggleCheck: (key: string) => void;
}

export function PullReviewTable({
	rows,
	totalBehind,
	activeKey,
	deselected,
	canQueueRemote,
	batchRunning,
	resetKey,
	onSelect,
	onToggleCheck,
}: PullReviewTableProps) {
	const { mode, isEveryday } = useExperienceMode();
	const wrapRef = useRef<HTMLDivElement>(null);
	const pager = usePagedTable({
		containerRef: wrapRef,
		totalItems: rows.length,
		rowHeight: 44,
		resetKey,
	});
	const pageKeys = useMemo(
		() => buildNamedPageKeys(rows, pager.pageSize, (r) => r.repo.name, "alpha"),
		[rows, pager.pageSize],
	);
	const pageRows = rows.slice(pager.startIndex, pager.endIndex);

	return (
		<div className="rt-panel flex min-h-0 flex-1 flex-col overflow-hidden">
			<div ref={wrapRef} onWheel={pager.onWheel} className="min-h-0 flex-1 overflow-hidden">
				<table className="rt-table">
					<thead>
						<tr>
							<th className="rt-sort-active" style={{ width: "42%" }}>
								{isEveryday ? "Project" : "Repository"}
							</th>
							<th style={{ width: "22%" }}>{isEveryday ? "Computer" : "Machine"}</th>
							<th style={{ width: "22%" }}>{isEveryday ? "Safety" : "Verdict"}</th>
							<th style={{ width: "14%" }}>{isEveryday ? "Updates" : "Delta"}</th>
						</tr>
					</thead>
					<tbody>
						{pageRows.map((item) => {
							const key = pullReviewSelectionKey(item);
							const meta = getVerdictMeta(item.verdict);
							const bucketCopy = getPullBucketCopy(item.bucket, mode);
							const canCheck =
								item.bucket === "safe_fast_forward" &&
								(item.isLocal
									? Boolean(item.repo.localPath)
									: canQueueRemote && Boolean(item.repo.repoKey));
							const spine =
								meta.tone === "success"
									? "var(--success)"
									: meta.tone === "warning"
										? "var(--warning)"
										: meta.tone === "destructive"
											? "var(--danger)"
											: "var(--text-3)";
							return (
								<tr key={key} aria-selected={activeKey === key} onClick={() => onSelect(key)}>
									<td>
										<div className="flex min-w-0 items-center gap-2">
											<span
												className="h-6 w-1 shrink-0 rounded-full"
												style={{ background: spine }}
											/>
											{canCheck ? (
												<input
													type="checkbox"
													aria-label={`Select ${item.repo.name}`}
													checked={!deselected.has(key)}
													disabled={batchRunning}
													onClick={(e) => e.stopPropagation()}
													onChange={() => onToggleCheck(key)}
													className="h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
												/>
											) : (
												<span className="inline-block h-3.5 w-3.5 shrink-0" />
											)}
											<span className="truncate font-semibold text-[var(--text)]">
												{item.repo.name}
											</span>
										</div>
									</td>
									<td>
										<span className="truncate text-xs text-[var(--text-2)]">
											{item.machineName}
										</span>
									</td>
									<td>
										<span
											title={`${bucketCopy.description} (${bucketCopy.technicalLabel})`}
											className="truncate font-mono text-[11px]"
											style={{ color: spine }}
										>
											{isEveryday ? bucketCopy.label : meta.label}
										</span>
									</td>
									<td>
										<span className="font-mono text-[11px] text-[var(--warning)]">
											{isEveryday
												? `${item.behindCount} ${item.behindCount === 1 ? "update" : "updates"}`
												: `-${item.behindCount}`}
										</span>
									</td>
								</tr>
							);
						})}
						{rows.length === 0 && (
							<tr>
								<td colSpan={4} className="py-12 text-center text-sm text-[var(--text-3)]">
									{totalBehind === 0
										? isEveryday
											? "All projects are up to date."
											: "All loaded repositories are up to date."
										: isEveryday
											? "No projects with updates match the current filters."
											: "No behind repositories match the current filters."}
								</td>
							</tr>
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
