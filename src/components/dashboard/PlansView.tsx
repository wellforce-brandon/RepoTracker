import { IconChecklist, IconLoader2, IconRefresh, IconSearch } from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/cn";
import { workerFetchPlans } from "@/lib/tauri-cleanup";
import type { WorkerPlanItem } from "@/types/cleanup";
import { groupPlansAcrossMachines } from "@/types/plans";
import type { Snapshot } from "@/types/snapshot";
import type { WorkerMachineSummary } from "@/types/worker";
import { PLANS_GRID_COLS, PlanRow } from "./PlanRow";

interface PlansViewProps {
	localSnapshot: Snapshot | null;
	localMachineId: string;
	machines: WorkerMachineSummary[];
	workerConfigured: boolean;
	onSelectPlanRepo: (machineId: string, repoKey: string) => void;
}

export function PlansView({
	localSnapshot,
	localMachineId,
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

	const machineDisplayNames = useMemo(() => {
		const map = new Map<string, string>();
		for (const m of machines) {
			map.set(m.machine_id, m.display_name);
		}
		if (localSnapshot?.machine.machine_id && !map.has(localSnapshot.machine.machine_id)) {
			map.set(localSnapshot.machine.machine_id, localSnapshot.machine.display_name);
		}
		return map;
	}, [machines, localSnapshot]);

	const scopedPlans = useMemo(() => {
		return sourcePlans.filter((p) => {
			if (machineFilter !== "all" && p.machine_id !== machineFilter) return false;
			if (commitFilter === "uncommitted" && p.committed) return false;
			if (commitFilter === "committed" && !p.committed) return false;
			return true;
		});
	}, [sourcePlans, machineFilter, commitFilter]);

	const groupedBase = useMemo(
		() =>
			groupPlansAcrossMachines(scopedPlans, {
				machineDisplayNames,
				localMachineId,
			}),
		[scopedPlans, machineDisplayNames, localMachineId],
	);

	const openCount = useMemo(() => groupedBase.filter((g) => g.openTasks > 0).length, [groupedBase]);

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase();
		return groupedBase.filter((g) => {
			if (openOnly && g.openTasks <= 0) return false;
			if (q) {
				const machineNames = g.machines.map((m) => `${m.displayName} ${m.machineId}`).join(" ");
				const haystack =
					`${g.repoName} ${g.repoKey} ${g.title ?? ""} ${g.path} ${machineNames}`.toLowerCase();
				if (!haystack.includes(q)) return false;
			}
			return true;
		});
	}, [groupedBase, openOnly, query]);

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
					<div
						className={cn(
							"sticky top-0 z-10 hidden border-b border-border bg-card/95 px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground backdrop-blur",
							PLANS_GRID_COLS,
						)}
					>
						<span>Plan</span>
						<span>Repository</span>
						<span>Machines</span>
						<span className="text-right">Tasks</span>
					</div>
					<div className="divide-y divide-border">
						{filtered.map((group) => (
							<PlanRow key={group.groupKey} group={group} onSelectPlanRepo={onSelectPlanRepo} />
						))}
					</div>
				</div>
			)}
		</div>
	);
}
