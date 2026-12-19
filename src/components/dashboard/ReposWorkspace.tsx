import {
	IconAlertTriangle,
	IconLayoutSidebarRightCollapse,
	IconLayoutSidebarRightExpand,
	IconRefresh,
	IconSearch,
	IconServer,
	IconTerminal2,
} from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { WorkspaceFrame } from "@/components/ui/WorkspaceFrame";
import type { MachineTab } from "@/hooks/useMachineSnapshots";
import { usePinnedRepos } from "@/hooks/usePinnedRepos";
import type { RepoRow } from "@/hooks/useRepos";
import { cn } from "@/lib/cn";
import {
	buildCompareGroups,
	filterMachinesForCompare,
	type MachineReposInput,
} from "@/types/compare";
import type { Snapshot } from "@/types/snapshot";
import type { WorkerMachineSummary } from "@/types/worker";
import { CompareView } from "./CompareView";
import { RepoInspector } from "./RepoInspector";
import { type RepoSliceFilter, ReposSliceRail } from "./ReposSliceRail";
import { RepoTable } from "./RepoTable";

const EMPTY_STRING_LIST: string[] = [];

interface ReposWorkspaceProps {
	activeMachine: MachineTab;
	onSelectMachine: (machine: MachineTab) => void;
	localLabel: string;
	sshLabel: string;
	localCount: number;
	activeRepos: RepoRow[];
	compareMachines: MachineReposInput[];
	workerConfigured: boolean;
	canShowAllTab: boolean;
	localSnapshot: Snapshot | null;
	localSnapshotLoading: boolean;
	remoteMachines: WorkerMachineSummary[];
	activeRemoteSummary: WorkerMachineSummary | null;
	remoteSnapshot: Snapshot | null;
	remoteLoading: boolean;
	remoteError: string | null;
	remoteCacheFetchedAt: number | null;
	sshHost: string;
	railOpen: boolean;
	inspectorOpen: boolean;
	onToggleInspector: () => void;
	selectedRepo: RepoRow | null;
	selectedMachineId?: string;
	selectedMachineName?: string;
	selectedMachineOs?: string;
	globalRedactSubjects: boolean;
	redactedRepos: string[];
	autoFetchRepos: string[];
	onToggleRedaction: (repoKey: string, redacted: boolean) => Promise<void>;
	onToggleAutoFetch: (repoKey: string, enabled: boolean) => Promise<void>;
	onPullRemote: () => void;
	onRescan: () => void;
	onSelectRepo: (repo: RepoRow) => void;
	onSelectCompareRepo: (repo: RepoRow, machineId: string) => void;
	onCloseInspector: () => void;
	onReload: () => Promise<void> | void;
	onPullBusyChange: (label: string | null) => void;
	onJumpToPlans: () => void;
}

export function ReposWorkspace(props: ReposWorkspaceProps) {
	const [query, setQuery] = useState("");
	const [sliceFilter, setSliceFilter] = useState<RepoSliceFilter>("all");
	const { isRepoPinned } = usePinnedRepos();

	const compareDiffCount = useMemo(() => {
		const groups = buildCompareGroups(filterMachinesForCompare(props.compareMachines, true));
		return groups.filter((g) => g.differs).length;
	}, [props.compareMachines]);

	const counts = useMemo<Record<RepoSliceFilter, number>>(() => {
		let behind = 0;
		let dirty = 0;
		let pinned = 0;
		let plans = 0;
		for (const r of props.activeRepos) {
			if (r.behindCount > 0 || r.syncStatus === "behind" || r.syncStatus === "diverged")
				behind += 1;
			if (r.hasUncommitted) dirty += 1;
			if (isRepoPinned(r)) pinned += 1;
			if ((r.workingTree?.plan_files.length ?? 0) > 0 || (r.plans?.length ?? 0) > 0) plans += 1;
		}
		return { all: props.activeRepos.length, behind, dirty, pinned, plans };
	}, [props.activeRepos, isRepoPinned]);

	const slicedRepos = useMemo(() => {
		if (sliceFilter === "all") return props.activeRepos;
		return props.activeRepos.filter((r) => {
			if (sliceFilter === "behind") {
				return r.behindCount > 0 || r.syncStatus === "behind" || r.syncStatus === "diverged";
			}
			if (sliceFilter === "dirty") return r.hasUncommitted;
			if (sliceFilter === "pinned") return isRepoPinned(r);
			if (sliceFilter === "plans") {
				return (r.workingTree?.plan_files.length ?? 0) > 0 || (r.plans?.length ?? 0) > 0;
			}
			return true;
		});
	}, [props.activeRepos, sliceFilter, isRepoPinned]);

	const isCompare = props.activeMachine === "all";
	const selectedIdx = props.selectedRepo
		? slicedRepos.findIndex((r) => r.id === props.selectedRepo?.id)
		: -1;

	function stepRepo(delta: number) {
		if (isCompare || slicedRepos.length === 0) return;
		const nextIdx =
			selectedIdx < 0 ? 0 : (selectedIdx + delta + slicedRepos.length) % slicedRepos.length;
		const next = slicedRepos[nextIdx];
		if (next) props.onSelectRepo(next);
	}

	const centerContent = isCompare ? (
		<CompareView
			machines={props.compareMachines}
			query={query}
			loading={props.remoteLoading}
			selectedRepoKey={props.selectedRepo?.repoKey ?? null}
			onSelectRepo={props.onSelectCompareRepo}
		/>
	) : props.activeMachine !== "local" &&
		props.remoteError &&
		props.remoteCacheFetchedAt === null ? (
		<div className="rt-panel flex flex-col gap-3 border-[var(--danger)]/40 bg-[var(--danger)]/10 p-5 text-sm">
			<div className="flex items-center gap-2 font-semibold text-[var(--danger)]">
				<IconAlertTriangle size={18} />
				Failed to load remote data for {props.activeMachine}
			</div>
			<pre className="whitespace-pre-wrap font-mono text-xs text-[var(--text-2)]">
				{props.remoteError}
			</pre>
			<div>
				<button type="button" onClick={props.onPullRemote} className="rt-key-primary">
					Retry
				</button>
			</div>
		</div>
	) : !props.workerConfigured && props.activeMachine === "pendragon" && !props.remoteSnapshot ? (
		<div className="rt-panel flex h-full flex-col items-center justify-center gap-3 text-center">
			<IconServer size={34} className="text-[var(--text-3)]" />
			<p className="text-sm text-[var(--text-2)]">
				{props.remoteLoading
					? `Running repotracker scan on ${props.sshHost} via SSH...`
					: `No snapshot loaded for ${props.sshHost} yet.`}
			</p>
			{!props.remoteLoading && (
				<button type="button" onClick={props.onPullRemote} className="rt-key-primary">
					<IconTerminal2 size={15} />
					Pull via SSH
				</button>
			)}
		</div>
	) : (
		<RepoTable
			repos={slicedRepos}
			query={query}
			selectedRepoId={props.selectedRepo?.id ?? null}
			onRowClick={props.onSelectRepo}
		/>
	);

	return (
		<WorkspaceFrame
			leftRailOpen={props.railOpen}
			inspectorOpen={props.inspectorOpen}
			leftRail={
				<ReposSliceRail
					activeMachine={props.activeMachine}
					onSelectMachine={(m) => {
						setSliceFilter("all");
						props.onSelectMachine(m);
					}}
					localLabel={props.localLabel}
					sshLabel={props.sshLabel}
					localCount={props.localCount}
					remoteMachines={props.remoteMachines}
					workerConfigured={props.workerConfigured}
					canShowAllTab={props.canShowAllTab}
					compareDiffCount={compareDiffCount}
					sliceFilter={sliceFilter}
					onChangeSliceFilter={setSliceFilter}
					counts={counts}
					localSnapshot={props.localSnapshot}
					remoteSnapshot={props.remoteSnapshot}
					activeRemoteSummary={props.activeRemoteSummary}
					remoteCacheFetchedAt={props.remoteCacheFetchedAt}
				/>
			}
			header={
				<>
					<h1 className="rt-display shrink-0 text-[28px] leading-none text-[var(--text)]">
						{isCompare ? "Compare Machines" : "Repositories"}
					</h1>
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
							placeholder={isCompare ? "Filter repo or branch... (/)" : "Filter repos... (/)"}
							className="rt-input w-full pr-3 pl-8"
						/>
					</div>
					<button
						type="button"
						aria-pressed={props.inspectorOpen}
						onClick={props.onToggleInspector}
						title="Toggle inspector panel (P)"
						className={cn("rt-key px-2.5", props.inspectorOpen && "rt-key-active")}
					>
						{props.inspectorOpen ? (
							<IconLayoutSidebarRightCollapse size={15} />
						) : (
							<IconLayoutSidebarRightExpand size={15} />
						)}
						<span>Panel</span>
					</button>
					{props.activeMachine === "local" ? (
						<button type="button" onClick={props.onRescan} className="rt-key-primary">
							<IconRefresh size={15} className={props.localSnapshotLoading ? "animate-spin" : ""} />
							Rescan
						</button>
					) : (
						<button
							type="button"
							onClick={props.onPullRemote}
							disabled={props.remoteLoading}
							className="rt-key-primary"
						>
							{props.workerConfigured ? (
								<IconRefresh size={15} className={props.remoteLoading ? "animate-spin" : ""} />
							) : (
								<IconTerminal2 size={15} className={props.remoteLoading ? "animate-pulse" : ""} />
							)}
							{props.workerConfigured
								? props.remoteLoading
									? "Refreshing..."
									: "Refresh"
								: props.remoteLoading
									? "Pulling SSH..."
									: "Pull via SSH"}
						</button>
					)}
				</>
			}
			center={centerContent}
			inspector={
				<RepoInspector
					repo={props.selectedRepo}
					machineId={props.selectedMachineId}
					machineName={props.selectedMachineName}
					machineOs={props.selectedMachineOs}
					positionLabel={
						!isCompare && selectedIdx >= 0
							? `${selectedIdx + 1} of ${slicedRepos.length}`
							: undefined
					}
					onPrev={!isCompare && slicedRepos.length > 1 ? () => stepRepo(-1) : undefined}
					onNext={!isCompare && slicedRepos.length > 1 ? () => stepRepo(1) : undefined}
					workerConfigured={props.workerConfigured}
					globalRedactSubjects={props.globalRedactSubjects}
					redactedRepos={props.redactedRepos ?? EMPTY_STRING_LIST}
					autoFetchRepos={props.autoFetchRepos ?? EMPTY_STRING_LIST}
					onToggleRedaction={props.onToggleRedaction}
					onToggleAutoFetch={props.onToggleAutoFetch}
					onClose={props.onCloseInspector}
					onReload={props.onReload}
					onPullBusyChange={props.onPullBusyChange}
					onJumpToPlans={props.onJumpToPlans}
				/>
			}
		/>
	);
}
