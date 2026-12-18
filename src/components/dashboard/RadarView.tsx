import {
	IconAlertCircle,
	IconAlertTriangle,
	IconCloudOff,
	IconInfoCircle,
	IconRadar,
	IconServer,
} from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import {
	formatAgeDuration,
	formatCacheAge,
	type WorkerAttentionItem,
	type WorkerMachineSummary,
} from "@/types/worker";

interface RadarViewProps {
	items: WorkerAttentionItem[];
	machines: WorkerMachineSummary[];
	workerConfigured: boolean;
	loading: boolean;
	error: string | null;
	cacheFetchedAt: number | null;
	onSelectAttentionItem: (item: WorkerAttentionItem) => void;
	onOpenSettings: () => void;
}

const KIND_LABELS: Record<string, string> = {
	unpushed_work: "Unpushed",
	dirty_default_branch: "Dirty default",
	old_stash: "Old stash",
	idle_worktree: "Idle worktree",
	far_behind: "Far behind",
	loose_plan_files: "Plan files",
	pr_waiting: "PR waiting",
	stale_machine: "Stale machine",
};

function severityBadge(severity: number) {
	if (severity >= 3) {
		return {
			label: "High",
			cls: "bg-destructive/20 text-destructive",
			Icon: IconAlertCircle,
		};
	}
	if (severity === 2) {
		return {
			label: "Medium",
			cls: "bg-warning/20 text-warning",
			Icon: IconAlertTriangle,
		};
	}
	return {
		label: "Low",
		cls: "bg-muted text-muted-foreground",
		Icon: IconInfoCircle,
	};
}

export function RadarView({
	items,
	machines,
	workerConfigured,
	loading,
	error,
	cacheFetchedAt,
	onSelectAttentionItem,
	onOpenSettings,
}: RadarViewProps) {
	const [machineFilter, setMachineFilter] = useState<string>("all");
	const [kindFilter, setKindFilter] = useState<string>("all");
	const [minSeverity, setMinSeverity] = useState<number>(1);

	const machineMap = useMemo(() => new Map(machines.map((m) => [m.machine_id, m])), [machines]);

	const availableKinds = useMemo(
		() => Array.from(new Set(items.map((i) => i.kind))).sort(),
		[items],
	);

	const filtered = useMemo(() => {
		const list = items.filter((item) => {
			if (machineFilter !== "all" && item.machine_id !== machineFilter) return false;
			if (kindFilter !== "all" && item.kind !== kindFilter) return false;
			if (item.severity < minSeverity) return false;
			return true;
		});
		return [...list].sort((a, b) => b.severity - a.severity || b.age_secs - a.age_secs);
	}, [items, machineFilter, kindFilter, minSeverity]);

	const grouped = useMemo(() => {
		const groups = new Map<string, WorkerAttentionItem[]>();
		for (const item of filtered) {
			const bucket = groups.get(item.machine_id) ?? [];
			bucket.push(item);
			groups.set(item.machine_id, bucket);
		}
		return Array.from(groups.entries());
	}, [filtered]);

	if (!workerConfigured) {
		return (
			<div className="flex h-full flex-col items-center justify-center gap-3 text-center">
				<IconRadar size={36} className="text-muted-foreground" />
				<p className="max-w-md text-sm text-muted-foreground">
					Radar aggregates cross-machine attention items from your Cloudflare Worker. Configure the
					Worker URL and bearer token in Settings to enable Radar.
				</p>
				<button
					type="button"
					onClick={onOpenSettings}
					className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
				>
					Open Settings
				</button>
			</div>
		);
	}

	return (
		<div className="flex h-full flex-col gap-4 overflow-hidden">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="flex flex-wrap items-center gap-2">
					<select
						aria-label="Filter by machine"
						value={machineFilter}
						onChange={(e) => setMachineFilter(e.target.value)}
						className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-primary"
					>
						<option value="all">All machines ({machines.length})</option>
						{machines.map((m) => (
							<option key={m.machine_id} value={m.machine_id}>
								{m.display_name}
							</option>
						))}
					</select>

					<select
						aria-label="Filter by attention kind"
						value={kindFilter}
						onChange={(e) => setKindFilter(e.target.value)}
						className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-primary"
					>
						<option value="all">All kinds</option>
						{availableKinds.map((k) => (
							<option key={k} value={k}>
								{KIND_LABELS[k] ?? k}
							</option>
						))}
					</select>

					<select
						aria-label="Minimum severity"
						value={minSeverity}
						onChange={(e) => setMinSeverity(Number(e.target.value))}
						className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-primary"
					>
						<option value={1}>All severities</option>
						<option value={2}>Medium & High</option>
						<option value={3}>High only</option>
					</select>
				</div>

				<div className="flex items-center gap-2 text-xs text-muted-foreground">
					{cacheFetchedAt !== null && (
						<span className="inline-flex items-center gap-1 rounded bg-warning/20 px-2 py-0.5 text-warning">
							<IconCloudOff size={12} />
							Cached {formatCacheAge(cacheFetchedAt)}
						</span>
					)}
					<span>
						{filtered.length} item{filtered.length === 1 ? "" : "s"}
					</span>
				</div>
			</div>

			{error && cacheFetchedAt === null && (
				<div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
					{error}
				</div>
			)}

			{loading && items.length === 0 ? (
				<div className="py-12 text-center text-sm text-muted-foreground">
					Loading Radar attention items...
				</div>
			) : grouped.length === 0 ? (
				<div className="py-12 text-center text-sm text-muted-foreground">
					No attention items match the current filters.
				</div>
			) : (
				<div className="flex-1 space-y-5 overflow-auto pr-1">
					{grouped.map(([machineId, machineItems]) => {
						const summary = machineMap.get(machineId);
						return (
							<section key={machineId} className="space-y-2">
								<div className="flex items-center justify-between border-b border-border pb-1.5">
									<div className="flex items-center gap-2">
										<IconServer size={15} className="text-muted-foreground" />
										<h2 className="text-sm font-semibold">{summary?.display_name ?? machineId}</h2>
										{summary?.stale && (
											<span className="rounded bg-warning/20 px-1.5 py-0.5 text-[10px] text-warning">
												stale ({formatCacheAge(summary.last_seen_at)})
											</span>
										)}
									</div>
									<span className="text-xs text-muted-foreground">
										{machineItems.length} item{machineItems.length === 1 ? "" : "s"}
									</span>
								</div>

								<div className="divide-y divide-border rounded-lg border border-border bg-card">
									{machineItems.map((item) => {
										const badge = severityBadge(item.severity);
										const Icon = badge.Icon;
										return (
											<button
												key={item.item_key}
												type="button"
												onClick={() => onSelectAttentionItem(item)}
												className="flex w-full items-start justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/40"
											>
												<div className="min-w-0 flex-1 space-y-0.5">
													<div className="flex flex-wrap items-center gap-2">
														<span
															className={cn(
																"inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium",
																badge.cls,
															)}
														>
															<Icon size={12} />
															{badge.label}
														</span>
														<span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
															{KIND_LABELS[item.kind] ?? item.kind}
														</span>
														<span className="truncate font-mono text-xs font-medium text-foreground">
															{item.repo_key}
														</span>
													</div>
													<p className="text-xs text-muted-foreground">{item.reason}</p>
												</div>
												<span className="shrink-0 font-mono text-xs text-muted-foreground">
													{formatAgeDuration(item.age_secs)}
												</span>
											</button>
										);
									})}
								</div>
							</section>
						);
					})}
				</div>
			)}
		</div>
	);
}
