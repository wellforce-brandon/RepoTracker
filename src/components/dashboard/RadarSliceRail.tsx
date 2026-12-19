import type { WorkerAttentionItem, WorkerMachineSummary } from "@/types/worker";
import { RADAR_KIND_LABELS } from "./RadarItemRow";

interface RadarSliceRailProps {
	items: WorkerAttentionItem[];
	snoozedCount: number;
	showSnoozed: boolean;
	onToggleShowSnoozed: (next: boolean) => void;
	minSeverity: number;
	onChangeMinSeverity: (sev: number) => void;
	kindFilter: string;
	onChangeKindFilter: (k: string) => void;
	availableKinds: string[];
	machines: WorkerMachineSummary[];
	machineFilter: string;
	onChangeMachineFilter: (m: string) => void;
}

export function RadarSliceRail({
	items,
	snoozedCount,
	showSnoozed,
	onToggleShowSnoozed,
	minSeverity,
	onChangeMinSeverity,
	kindFilter,
	onChangeKindFilter,
	availableKinds,
	machines,
	machineFilter,
	onChangeMachineFilter,
}: RadarSliceRailProps) {
	return (
		<div className="flex h-full flex-col gap-3 overflow-hidden">
			<div className="space-y-0.5">
				<div className="px-2 pb-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-3)]">
					Priority
				</div>
				{(
					[
						[1, "All Active"],
						[2, "Medium & High"],
						[3, "High Only"],
					] as const
				).map(([sev, label]) => (
					<button
						key={sev}
						type="button"
						aria-current={!showSnoozed && minSeverity === sev ? "true" : undefined}
						onClick={() => {
							if (showSnoozed) onToggleShowSnoozed(false);
							onChangeMinSeverity(sev);
						}}
						className="rt-rail-item"
					>
						<span>{label}</span>
						<span className="font-mono text-[10px] text-[var(--text-2)]">
							{items.filter((i) => i.severity >= sev && !i.snoozed_until).length}
						</span>
					</button>
				))}
				<button
					type="button"
					aria-current={showSnoozed ? "true" : undefined}
					onClick={() => onToggleShowSnoozed(!showSnoozed)}
					className="rt-rail-item"
				>
					<span>Snoozed</span>
					<span className="font-mono text-[10px] text-[var(--text-2)]">{snoozedCount}</span>
				</button>
			</div>

			<div className="space-y-0.5 border-t border-[var(--line)] pt-2">
				<div className="px-2 pb-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-3)]">
					Kind
				</div>
				<button
					type="button"
					aria-current={kindFilter === "all" ? "true" : undefined}
					onClick={() => onChangeKindFilter("all")}
					className="rt-rail-item min-h-[26px] text-xs"
				>
					<span>All Kinds</span>
				</button>
				{availableKinds.slice(0, 6).map((k) => (
					<button
						key={k}
						type="button"
						aria-current={kindFilter === k ? "true" : undefined}
						onClick={() => onChangeKindFilter(k)}
						className="rt-rail-item min-h-[26px] text-xs"
					>
						<span className="truncate">{RADAR_KIND_LABELS[k] ?? k}</span>
					</button>
				))}
			</div>

			<div className="mt-auto space-y-0.5 border-t border-[var(--line)] pt-2">
				<div className="px-2 pb-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-3)]">
					Machines
				</div>
				<button
					type="button"
					aria-current={machineFilter === "all" ? "true" : undefined}
					onClick={() => onChangeMachineFilter("all")}
					className="rt-rail-item min-h-[26px] text-xs"
				>
					<span>All ({machines.length})</span>
				</button>
				{machines.slice(0, 4).map((m) => (
					<button
						key={m.machine_id}
						type="button"
						aria-current={machineFilter === m.machine_id ? "true" : undefined}
						onClick={() => onChangeMachineFilter(m.machine_id)}
						className="rt-rail-item min-h-[26px] text-xs"
					>
						<span className="truncate">{m.display_name}</span>
						{m.stale && <span className="font-mono text-[9px] text-[var(--warning)]">stale</span>}
					</button>
				))}
			</div>
		</div>
	);
}
