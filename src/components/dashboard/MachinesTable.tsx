import { useMemo, useRef } from "react";
import { PagerFooter } from "@/components/ui/PagerFooter";
import { usePagedTable } from "@/hooks/usePagedTable";
import { cn } from "@/lib/cn";
import { buildNamedPageKeys } from "@/lib/pagination";
import { formatCacheAge, type WorkerMachineSummary } from "@/types/worker";

interface MachinesTableProps {
	machines: WorkerMachineSummary[];
	selectedMachineId: string | null;
	onSelect: (machineId: string) => void;
}

export function MachinesTable({ machines, selectedMachineId, onSelect }: MachinesTableProps) {
	const wrapRef = useRef<HTMLDivElement>(null);
	const pager = usePagedTable({
		containerRef: wrapRef,
		totalItems: machines.length,
		rowHeight: 48,
	});
	const pageKeys = useMemo(
		() => buildNamedPageKeys(machines, pager.pageSize, (m) => m.display_name, "alpha"),
		[machines, pager.pageSize],
	);
	const pageRows = machines.slice(pager.startIndex, pager.endIndex);

	return (
		<div className="rt-panel flex min-h-0 flex-1 flex-col overflow-hidden">
			<div ref={wrapRef} onWheel={pager.onWheel} className="min-h-0 flex-1 overflow-hidden">
				<table className="rt-table">
					<thead>
						<tr>
							<th className="rt-sort-active" style={{ width: "36%" }}>
								Machine
							</th>
							<th style={{ width: "22%" }}>Role & State</th>
							<th style={{ width: "20%" }}>Version</th>
							<th style={{ width: "22%" }}>Last Seen</th>
						</tr>
					</thead>
					<tbody>
						{pageRows.map((m) => (
							<tr
								key={m.machine_id}
								aria-selected={selectedMachineId === m.machine_id}
								onClick={() => onSelect(m.machine_id)}
							>
								<td>
									<div className="flex min-w-0 items-center gap-2">
										<span
											className="h-6 w-1 shrink-0 rounded-full"
											style={{ background: m.stale ? "var(--warning)" : "var(--success)" }}
										/>
										<div className="min-w-0">
											<div className="truncate font-semibold text-[var(--text)]">
												{m.display_name}
											</div>
											<div className="truncate font-mono text-[10px] text-[var(--text-3)]">
												{m.os} · {m.machine_id}
											</div>
										</div>
									</div>
								</td>
								<td>
									<span
										className={cn(
											"font-mono text-[11px]",
											m.stale ? "text-[var(--warning)]" : "text-[var(--success)]",
										)}
									>
										{m.role ?? "member"} · {m.stale ? "stale" : "online"}
									</span>
								</td>
								<td>
									<span className="font-mono text-[11px] text-[var(--text-2)]">
										v{m.app_version}
									</span>
								</td>
								<td>
									<span className="font-mono text-[11px] text-[var(--text-3)]">
										{formatCacheAge(m.last_seen_at)}
									</span>
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
			<PagerFooter
				page={pager.page}
				totalPages={pager.totalPages}
				totalItems={machines.length}
				startIndex={pager.startIndex}
				endIndex={pager.endIndex}
				pageKeys={pageKeys}
				onPageChange={pager.setPage}
			/>
		</div>
	);
}
