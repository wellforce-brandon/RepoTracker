import { IconHistory } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { workerFetchHistory } from "@/lib/tauri";
import type { WorkerHistoryPoint } from "@/types/worker";

interface RepoHistoryChartProps {
	repoKey: string;
	machineId?: string;
}

type HistoryMetric = "dirty_count" | "worktree_count" | "stash_count" | "default_behind_origin";

const METRICS: { key: HistoryMetric; label: string; colorClass: string; stroke: string }[] = [
	{ key: "dirty_count", label: "Dirty", colorClass: "text-warning", stroke: "#f59e0b" },
	{ key: "worktree_count", label: "Worktrees", colorClass: "text-primary", stroke: "#3b82f6" },
	{ key: "stash_count", label: "Stashes", colorClass: "text-destructive", stroke: "#ef4444" },
	{
		key: "default_behind_origin",
		label: "Behind origin",
		colorClass: "text-muted-foreground",
		stroke: "#94a3b8",
	},
];

function readMetricValue(point: WorkerHistoryPoint, metric: HistoryMetric): number {
	const raw = point[metric];
	return typeof raw === "number" && Number.isFinite(raw) ? raw : 0;
}

function formatShortDate(unixSeconds: number): string {
	if (unixSeconds <= 0) return "";
	return new Date(unixSeconds * 1000).toLocaleDateString([], { month: "short", day: "numeric" });
}

export function RepoHistoryChart({ repoKey, machineId }: RepoHistoryChartProps) {
	const [points, setPoints] = useState<WorkerHistoryPoint[]>([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [metric, setMetric] = useState<HistoryMetric>("dirty_count");

	useEffect(() => {
		let cancelled = false;
		setLoading(true);
		setError(null);
		workerFetchHistory({ repoKey, machineId, limit: 30 })
			.then((res) => {
				if (cancelled) return;
				// Server returns newest first; chart plots oldest left to newest right
				const ordered = [...res.points].sort((a, b) => a.received_at - b.received_at);
				setPoints(ordered);
			})
			.catch((err) => {
				if (cancelled) return;
				setError(err instanceof Error ? err.message : String(err));
				setPoints([]);
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, [repoKey, machineId]);

	const activeMetric = METRICS.find((m) => m.key === metric) ?? METRICS[0];
	const values = points.map((p) => readMetricValue(p, metric));
	const minVal = values.length > 0 ? Math.min(...values) : 0;
	const maxVal = values.length > 0 ? Math.max(...values) : 0;
	const range = Math.max(1, maxVal - minVal);

	const width = 340;
	const height = 84;
	const padX = 8;
	const padY = 10;
	const innerW = width - padX * 2;
	const innerH = height - padY * 2;

	const coords = points.map((p, idx) => {
		const val = readMetricValue(p, metric);
		const x = points.length === 1 ? width / 2 : padX + (idx / (points.length - 1)) * innerW;
		const y =
			maxVal === minVal ? padY + innerH / 2 : padY + innerH - ((val - minVal) / range) * innerH;
		return { x, y, val, ts: p.received_at };
	});

	const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
	const firstPoint = points[0];
	const lastPoint = points[points.length - 1];
	const latestVal = lastPoint ? readMetricValue(lastPoint, metric) : null;

	return (
		<div className="rounded-lg border border-border bg-card p-3">
			<div className="mb-2 flex items-center justify-between gap-2">
				<div className="flex items-center gap-1.5 text-xs font-medium uppercase text-muted-foreground">
					<IconHistory size={14} />
					<span>History ({points.length})</span>
				</div>
				{latestVal !== null && activeMetric && (
					<span className={cn("font-mono text-xs font-semibold", activeMetric.colorClass)}>
						Latest: {latestVal}
					</span>
				)}
			</div>

			<div className="mb-2 flex flex-wrap gap-1">
				{METRICS.map((m) => (
					<button
						key={m.key}
						type="button"
						onClick={() => setMetric(m.key)}
						className={cn(
							"rounded px-2 py-0.5 text-[11px] font-medium transition-colors",
							metric === m.key
								? "bg-primary text-primary-foreground"
								: "bg-muted text-muted-foreground hover:text-foreground",
						)}
					>
						{m.label}
					</button>
				))}
			</div>

			{loading ? (
				<div className="py-4 text-center text-xs text-muted-foreground">Loading history...</div>
			) : error ? (
				<div className="py-2 text-xs text-muted-foreground">History unavailable: {error}</div>
			) : points.length === 0 ? (
				<div className="py-3 text-center text-xs text-muted-foreground">
					No retained snapshots yet.
				</div>
			) : (
				<div>
					<svg
						viewBox={`0 0 ${width} ${height}`}
						className="h-20 w-full overflow-visible"
						role="img"
						aria-label={`${activeMetric?.label ?? "Metric"} history chart`}
					>
						<line
							x1={padX}
							y1={padY + innerH}
							x2={width - padX}
							y2={padY + innerH}
							stroke="currentColor"
							strokeOpacity={0.15}
						/>
						{coords.length > 1 && (
							<polyline
								fill="none"
								stroke={activeMetric?.stroke ?? "#3b82f6"}
								strokeWidth="2"
								strokeLinejoin="round"
								strokeLinecap="round"
								points={polyline}
							/>
						)}
						{coords.map((c) => (
							<circle
								key={`${c.ts}-${c.x}`}
								cx={c.x}
								cy={c.y}
								r={coords.length === 1 ? 4 : 2.5}
								fill={activeMetric?.stroke ?? "#3b82f6"}
							>
								<title>{`${formatShortDate(c.ts)}: ${c.val}`}</title>
							</circle>
						))}
					</svg>
					<div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
						<span>{firstPoint ? formatShortDate(firstPoint.received_at) : ""}</span>
						<span className="font-mono">
							min {minVal} / max {maxVal}
						</span>
						<span>{lastPoint ? formatShortDate(lastPoint.received_at) : ""}</span>
					</div>
				</div>
			)}
		</div>
	);
}
