import {
	IconChevronDown,
	IconChevronUp,
	IconCircleCheck,
	IconHistory,
	IconPlus,
} from "@tabler/icons-react";
import { useCallback, useEffect, useState } from "react";
import { workerFetchAttentionChanges } from "@/lib/tauri-cleanup";
import type { WorkerAttentionChangesResponse } from "@/types/cleanup";

interface RadarChangesBannerProps {
	workerConfigured: boolean;
	machineFilter: string;
	refreshKey: number;
}

export function RadarChangesBanner({
	workerConfigured,
	machineFilter,
	refreshKey,
}: RadarChangesBannerProps) {
	const [hours, setHours] = useState<24 | 168>(24);
	const [expanded, setExpanded] = useState(false);
	const [data, setData] = useState<WorkerAttentionChangesResponse | null>(null);
	const [error, setError] = useState<string | null>(null);

	const load = useCallback(async () => {
		if (!workerConfigured) {
			setData(null);
			return;
		}
		setError(null);
		try {
			const since = Math.floor(Date.now() / 1000) - hours * 3600;
			const machine = machineFilter === "all" ? undefined : machineFilter;
			const res = await workerFetchAttentionChanges(since, machine, 30);
			setData(res);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		}
	}, [workerConfigured, hours, machineFilter]);

	useEffect(() => {
		if (refreshKey < 0) return;
		void load();
	}, [load, refreshKey]);

	if (!workerConfigured || (!data && !error)) return null;

	return (
		<div className="rounded-lg border border-border bg-card px-3 py-2 text-xs">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<button
					type="button"
					onClick={() => setExpanded((prev) => !prev)}
					className="flex items-center gap-2 text-left font-medium text-foreground"
				>
					<IconHistory size={14} className="text-primary" />
					<span>Recent Radar changes</span>
					{data && (
						<span className="flex items-center gap-1.5 font-mono text-[11px]">
							<span className="rounded bg-warning/20 px-1.5 py-0.5 text-warning">
								+{data.appeared_count} new
							</span>
							<span className="rounded bg-success/20 px-1.5 py-0.5 text-success">
								-{data.resolved_count} resolved
							</span>
						</span>
					)}
					{expanded ? <IconChevronUp size={13} /> : <IconChevronDown size={13} />}
				</button>

				<div className="flex items-center gap-1">
					<button
						type="button"
						onClick={() => setHours(24)}
						className={`rounded px-2 py-0.5 text-[11px] ${
							hours === 24
								? "bg-primary/20 font-medium text-primary"
								: "text-muted-foreground hover:text-foreground"
						}`}
					>
						24h
					</button>
					<button
						type="button"
						onClick={() => setHours(168)}
						className={`rounded px-2 py-0.5 text-[11px] ${
							hours === 168
								? "bg-primary/20 font-medium text-primary"
								: "text-muted-foreground hover:text-foreground"
						}`}
					>
						7d
					</button>
				</div>
			</div>

			{error && <div className="mt-1.5 text-[11px] text-destructive">{error}</div>}

			{expanded && data && (
				<div className="mt-2.5 grid gap-3 border-t border-border/60 pt-2.5 md:grid-cols-2">
					<div>
						<div className="mb-1 flex items-center gap-1 font-medium text-warning">
							<IconPlus size={12} />
							Appeared ({data.appeared_count})
						</div>
						{data.appeared.length === 0 ? (
							<div className="text-[11px] text-muted-foreground">None in this window.</div>
						) : (
							<ul className="max-h-36 space-y-1 overflow-auto">
								{data.appeared.slice(0, 12).map((item) => (
									<li key={item.item_key} className="truncate text-[11px] text-muted-foreground">
										<span className="font-mono text-foreground">{item.repo_key}</span>:{" "}
										{item.reason}
									</li>
								))}
							</ul>
						)}
					</div>

					<div>
						<div className="mb-1 flex items-center gap-1 font-medium text-success">
							<IconCircleCheck size={12} />
							Resolved ({data.resolved_count})
						</div>
						{data.resolved.length === 0 ? (
							<div className="text-[11px] text-muted-foreground">None in this window.</div>
						) : (
							<ul className="max-h-36 space-y-1 overflow-auto">
								{data.resolved.slice(0, 12).map((item) => (
									<li key={item.item_key} className="truncate text-[11px] text-muted-foreground">
										<span className="font-mono text-foreground">{item.repo_key}</span>:{" "}
										{item.reason}
									</li>
								))}
							</ul>
						)}
					</div>
				</div>
			)}
		</div>
	);
}
