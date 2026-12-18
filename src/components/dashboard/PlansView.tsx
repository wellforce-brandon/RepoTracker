import {
	IconChecklist,
	IconCircleCheck,
	IconFileText,
	IconLoader2,
	IconRefresh,
	IconSearch,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { workerFetchPlans } from "@/lib/tauri-cleanup";
import type { WorkerPlanItem } from "@/types/cleanup";
import type { Snapshot } from "@/types/snapshot";
import type { WorkerMachineSummary } from "@/types/worker";

interface PlansViewProps {
	localSnapshot: Snapshot | null;
	machines: WorkerMachineSummary[];
	workerConfigured: boolean;
	onSelectPlanRepo: (machineId: string, repoKey: string) => void;
}

function formatPlanDate(unixSeconds: number): string {
	if (unixSeconds <= 0) return "";
	return new Date(unixSeconds * 1000).toLocaleDateString();
}

export function PlansView({
	localSnapshot,
	machines,
	workerConfigured,
	onSelectPlanRepo,
}: PlansViewProps) {
	const [workerPlans, setWorkerPlans] = useState<WorkerPlanItem[]>([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [machineFilter, setMachineFilter] = useState("all");
	const [openOnly, setOpenOnly] = useState(false);
	const [commitFilter, setCommitFilter] = useState<"all" | "uncommitted" | "committed">("all");
	const [includeHandoffs, setIncludeHandoffs] = useState(false);
	const [query, setQuery] = useState("");

	const loadPlans = useCallback(async () => {
		if (!workerConfigured) return;
		setLoading(true);
		setError(null);
		try {
			const res = await workerFetchPlans(undefined, includeHandoffs);
			setWorkerPlans(res.plans);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setLoading(false);
		}
	}, [workerConfigured, includeHandoffs]);

	useEffect(() => {
		void loadPlans();
	}, [loadPlans]);

	const localPlans = useMemo<WorkerPlanItem[]>(() => {
		if (!localSnapshot) return [];
		const list: WorkerPlanItem[] = [];
		for (const repo of localSnapshot.repos) {
			for (const plan of repo.plans ?? []) {
				if (plan.is_handoff && !includeHandoffs) continue;
				list.push({
					...plan,
					machine_id: localSnapshot.machine.machine_id,
					repo_key: repo.repo_key,
					repo_name: repo.name,
					pinned: false,
				});
			}
		}
		return list;
	}, [localSnapshot, includeHandoffs]);

	const sourcePlans = workerConfigured ? workerPlans : localPlans;

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase();
		return sourcePlans.filter((p) => {
			if (machineFilter !== "all" && p.machine_id !== machineFilter) return false;
			if (openOnly && p.open_tasks <= 0) return false;
			if (commitFilter === "uncommitted" && p.committed) return false;
			if (commitFilter === "committed" && !p.committed) return false;
			if (q) {
				const haystack = `${p.repo_name} ${p.repo_key} ${p.title ?? ""} ${p.path}`.toLowerCase();
				if (!haystack.includes(q)) return false;
			}
			return true;
		});
	}, [sourcePlans, machineFilter, openOnly, commitFilter, query]);

	const openCount = useMemo(
		() => sourcePlans.filter((p) => p.open_tasks > 0).length,
		[sourcePlans],
	);

	return (
		<div className="flex h-full flex-col gap-4 overflow-hidden">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="flex flex-wrap items-center gap-2">
					{workerConfigured && (
						<select
							aria-label="Filter plans by machine"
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
					)}

					<select
						aria-label="Filter by commit status"
						value={commitFilter}
						onChange={(e) => setCommitFilter(e.target.value as "all" | "uncommitted" | "committed")}
						className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-primary"
					>
						<option value="all">Committed & loose</option>
						<option value="uncommitted">Uncommitted only</option>
						<option value="committed">Committed only</option>
					</select>

					<button
						type="button"
						onClick={() => setOpenOnly((prev) => !prev)}
						className={cn(
							"rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
							openOnly
								? "border-primary bg-primary/15 text-primary"
								: "border-border bg-card text-muted-foreground hover:text-foreground",
						)}
					>
						Open tasks ({openCount})
					</button>

					<label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
						<input
							type="checkbox"
							checked={includeHandoffs}
							onChange={(e) => setIncludeHandoffs(e.target.checked)}
							className="h-3.5 w-3.5 rounded border-border"
						/>
						Include handoffs
					</label>
				</div>

				<div className="flex items-center gap-2">
					<div className="relative">
						<IconSearch
							size={14}
							className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
						/>
						<input
							type="text"
							value={query}
							onChange={(e) => setQuery(e.target.value)}
							placeholder="Search plans..."
							className="w-48 rounded-lg border border-border bg-card py-1.5 pl-8 pr-2.5 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-primary"
						/>
					</div>
					{workerConfigured && (
						<button
							type="button"
							disabled={loading}
							onClick={() => {
								void loadPlans();
							}}
							className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
						>
							{loading ? (
								<IconLoader2 size={14} className="animate-spin" />
							) : (
								<IconRefresh size={14} />
							)}
							Refresh
						</button>
					)}
				</div>
			</div>

			{error && (
				<div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
					{error}
				</div>
			)}

			{loading && sourcePlans.length === 0 ? (
				<div className="py-12 text-center text-sm text-muted-foreground">Loading plans...</div>
			) : filtered.length === 0 ? (
				<div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
					<IconChecklist size={32} className="opacity-50" />
					<p>No matching Markdown plan files found in tasks/ or plans/.</p>
				</div>
			) : (
				<div className="flex-1 overflow-auto rounded-lg border border-border bg-card">
					<div className="divide-y divide-border">
						{filtered.map((plan) => (
							<button
								key={`${plan.machine_id}:${plan.repo_key}:${plan.path}`}
								type="button"
								onClick={() => onSelectPlanRepo(plan.machine_id, plan.repo_key)}
								className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40"
							>
								<div className="min-w-0 flex-1 space-y-1">
									<div className="flex flex-wrap items-center gap-2">
										<IconFileText size={14} className="shrink-0 text-primary" />
										<span className="truncate text-sm font-medium text-foreground">
											{plan.title ?? "(title redacted)"}
										</span>
										<span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
											{plan.repo_name}
										</span>
										<span className="rounded bg-muted/60 px-1.5 py-0.5 text-[10px] text-muted-foreground">
											{plan.machine_id}
										</span>
										{!plan.committed && (
											<span className="rounded bg-warning/20 px-1.5 py-0.5 text-[10px] font-medium text-warning">
												uncommitted
											</span>
										)}
										{plan.is_handoff && (
											<span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary">
												handoff
											</span>
										)}
									</div>
									<div className="truncate font-mono text-[11px] text-muted-foreground">
										{plan.path}
									</div>
								</div>

								<div className="flex shrink-0 flex-col items-end gap-1">
									<div className="flex items-center gap-1.5 text-xs">
										{plan.open_tasks > 0 ? (
											<span className="inline-flex items-center gap-1 rounded bg-warning/20 px-2 py-0.5 font-mono text-[11px] font-medium text-warning">
												<IconChecklist size={12} />
												{plan.open_tasks} open
											</span>
										) : (
											<span className="inline-flex items-center gap-1 rounded bg-success/15 px-2 py-0.5 font-mono text-[11px] text-success">
												<IconCircleCheck size={12} />
												{plan.done_tasks > 0 ? `${plan.done_tasks} done` : "0 open"}
											</span>
										)}
									</div>
									<span className="text-[11px] text-muted-foreground">
										{formatPlanDate(plan.modified_at)}
									</span>
								</div>
							</button>
						))}
					</div>
				</div>
			)}
		</div>
	);
}
