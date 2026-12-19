import {
	IconCloudOff,
	IconLayoutSidebarRightCollapse,
	IconLayoutSidebarRightExpand,
	IconRadar,
	IconRefresh,
	IconSearch,
} from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { WorkspaceFrame } from "@/components/ui/WorkspaceFrame";
import { cn } from "@/lib/cn";
import { workerSnoozeAttention, workerUnsnoozeAttention } from "@/lib/tauri-cleanup";
import {
	formatCacheAge,
	type WorkerAttentionItem,
	type WorkerMachineSummary,
} from "@/types/worker";
import { RadarChangesBanner } from "./RadarChangesBanner";
import { RadarInspector } from "./RadarInspector";
import { RadarSliceRail } from "./RadarSliceRail";
import { RadarTable } from "./RadarTable";

interface RadarViewProps {
	items: WorkerAttentionItem[];
	snoozedCount: number;
	showSnoozed: boolean;
	onToggleShowSnoozed: (next: boolean) => void;
	onRefreshAttention: () => void;
	machines: WorkerMachineSummary[];
	workerConfigured: boolean;
	loading: boolean;
	error: string | null;
	cacheFetchedAt: number | null;
	railOpen: boolean;
	inspectorOpen: boolean;
	onToggleInspector: () => void;
	onSelectAttentionItem: (item: WorkerAttentionItem) => void;
	onOpenSettings: () => void;
}

export function RadarView(props: RadarViewProps) {
	const [machineFilter, setMachineFilter] = useState("all");
	const [kindFilter, setKindFilter] = useState("all");
	const [minSeverity, setMinSeverity] = useState(1);
	const [query, setQuery] = useState("");
	const [selectedKey, setSelectedKey] = useState<string | null>(null);
	const [actionBusy, setActionBusy] = useState<string | null>(null);
	const [actionError, setActionError] = useState<string | null>(null);
	const [changesTick, setChangesTick] = useState(0);

	const machineMap = useMemo(
		() => new Map(props.machines.map((m) => [m.machine_id, m])),
		[props.machines],
	);
	const availableKinds = useMemo(
		() => Array.from(new Set(props.items.map((i) => i.kind))).sort(),
		[props.items],
	);

	const filtered = useMemo(() => {
		const needle = query.trim().toLowerCase();
		const list = props.items.filter((item) => {
			if (machineFilter !== "all" && item.machine_id !== machineFilter) return false;
			if (kindFilter !== "all" && item.kind !== kindFilter) return false;
			if (item.severity < minSeverity) return false;
			if (
				needle &&
				!`${item.repo_key} ${item.reason} ${item.kind}`.toLowerCase().includes(needle)
			) {
				return false;
			}
			return true;
		});
		return [...list].sort((a, b) => b.severity - a.severity || b.age_secs - a.age_secs);
	}, [props.items, machineFilter, kindFilter, minSeverity, query]);

	const activeIdx = selectedKey
		? filtered.findIndex((i) => i.item_key === selectedKey)
		: filtered.length > 0
			? 0
			: -1;
	const activeItem = activeIdx >= 0 ? (filtered[activeIdx] ?? null) : null;

	async function handleSnooze(itemKey: string, days: number, reason: string) {
		setActionBusy(itemKey);
		setActionError(null);
		try {
			await workerSnoozeAttention(itemKey, days, reason);
			setChangesTick((t) => t + 1);
			props.onRefreshAttention();
		} catch (err) {
			setActionError(err instanceof Error ? err.message : String(err));
		} finally {
			setActionBusy(null);
		}
	}

	async function handleUnsnooze(itemKey: string) {
		setActionBusy(itemKey);
		setActionError(null);
		try {
			await workerUnsnoozeAttention(itemKey);
			setChangesTick((t) => t + 1);
			props.onRefreshAttention();
		} catch (err) {
			setActionError(err instanceof Error ? err.message : String(err));
		} finally {
			setActionBusy(null);
		}
	}

	if (!props.workerConfigured) {
		return (
			<div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
				<IconRadar size={38} className="text-[var(--text-3)]" />
				<h2 className="rt-display text-3xl text-[var(--text)]">Radar</h2>
				<p className="max-w-md text-sm text-[var(--text-2)]">
					Radar aggregates cross-machine attention items from your Cloudflare Worker. Configure the
					Worker URL and bearer token in Settings to enable Radar.
				</p>
				<button type="button" onClick={props.onOpenSettings} className="rt-key-primary">
					Open Settings
				</button>
			</div>
		);
	}

	return (
		<WorkspaceFrame
			leftRailOpen={props.railOpen}
			inspectorOpen={props.inspectorOpen}
			leftRail={
				<RadarSliceRail
					items={props.items}
					snoozedCount={props.snoozedCount}
					showSnoozed={props.showSnoozed}
					onToggleShowSnoozed={props.onToggleShowSnoozed}
					minSeverity={minSeverity}
					onChangeMinSeverity={setMinSeverity}
					kindFilter={kindFilter}
					onChangeKindFilter={setKindFilter}
					availableKinds={availableKinds}
					machines={props.machines}
					machineFilter={machineFilter}
					onChangeMachineFilter={setMachineFilter}
				/>
			}
			header={
				<>
					<h1 className="rt-display shrink-0 text-[28px] leading-none text-[var(--text)]">Radar</h1>
					<div className="relative min-w-[140px] flex-1">
						<IconSearch
							size={14}
							className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--text-3)]"
						/>
						<input
							type="text"
							data-rt-search="true"
							value={query}
							onChange={(e) => setQuery(e.target.value)}
							placeholder="Filter alerts, repos... (/)"
							className="rt-input w-full pr-3 pl-8"
						/>
					</div>
					{props.cacheFetchedAt !== null && (
						<span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--warning)]/35 bg-[var(--warning)]/15 px-2.5 py-1 text-[11px] text-[var(--warning)]">
							<IconCloudOff size={12} />
							Cached {formatCacheAge(props.cacheFetchedAt)}
						</span>
					)}
					<button
						type="button"
						aria-pressed={props.inspectorOpen}
						onClick={props.onToggleInspector}
						className={cn("rt-key px-2.5", props.inspectorOpen && "rt-key-active")}
					>
						{props.inspectorOpen ? (
							<IconLayoutSidebarRightCollapse size={15} />
						) : (
							<IconLayoutSidebarRightExpand size={15} />
						)}
						<span>Panel</span>
					</button>
					<button type="button" onClick={props.onRefreshAttention} className="rt-key-primary">
						<IconRefresh size={14} className={props.loading ? "animate-spin" : ""} />
						Refresh
					</button>
				</>
			}
			banner={
				<div className="space-y-2">
					<RadarChangesBanner
						workerConfigured={props.workerConfigured}
						machineFilter={machineFilter}
						refreshKey={changesTick}
					/>
					{((props.error && props.cacheFetchedAt === null) || actionError) && (
						<div className="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-2 text-xs text-[var(--danger)]">
							{actionError ?? props.error}
						</div>
					)}
				</div>
			}
			center={
				<RadarTable
					rows={filtered}
					totalSourceCount={props.items.length}
					loading={props.loading}
					activeKey={activeItem?.item_key ?? null}
					machineMap={machineMap}
					resetKey={`${machineFilter}|${kindFilter}|${minSeverity}|${props.showSnoozed}|${query}`}
					onSelect={setSelectedKey}
				/>
			}
			inspector={
				<RadarInspector
					item={activeItem}
					machineName={
						activeItem
							? (machineMap.get(activeItem.machine_id)?.display_name ?? activeItem.machine_id)
							: undefined
					}
					positionLabel={activeIdx >= 0 ? `${activeIdx + 1} of ${filtered.length}` : undefined}
					busy={Boolean(activeItem && actionBusy === activeItem.item_key)}
					onPrev={
						filtered.length > 1
							? () => {
									const t = filtered[(activeIdx - 1 + filtered.length) % filtered.length];
									if (t) setSelectedKey(t.item_key);
								}
							: undefined
					}
					onNext={
						filtered.length > 1
							? () => {
									const t = filtered[(activeIdx + 1) % filtered.length];
									if (t) setSelectedKey(t.item_key);
								}
							: undefined
					}
					onClose={props.onToggleInspector}
					onSelect={props.onSelectAttentionItem}
					onSnooze={handleSnooze}
					onUnsnooze={handleUnsnooze}
				/>
			}
		/>
	);
}
