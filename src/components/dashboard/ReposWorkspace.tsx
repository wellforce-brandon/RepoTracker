import {
	IconLayoutSidebarRightCollapse,
	IconLayoutSidebarRightExpand,
	IconRefresh,
	IconSearch,
	IconTerminal2,
} from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { ViewIntroHeader } from "@/components/ui/ViewIntroHeader";
import { WorkspaceFrame } from "@/components/ui/WorkspaceFrame";
import { useExperienceMode } from "@/hooks/useExperienceMode";
import type { MachineTab } from "@/hooks/useMachineSnapshots";
import { usePinnedRepos } from "@/hooks/usePinnedRepos";
import type { RepoRow } from "@/hooks/useRepos";
import { cn } from "@/lib/cn";
import { getChromeCopy, getWorkspaceCopy } from "@/lib/ui-copy";
import {
	buildCompareGroups,
	filterMachinesForCompare,
	type MachineReposInput,
} from "@/types/compare";
import type { Snapshot } from "@/types/snapshot";
import type { WorkerMachineSummary } from "@/types/worker";
import { CompareView } from "./CompareView";
import { RepoInspector } from "./RepoInspector";
import { ReposRemoteEmptyState } from "./ReposRemoteEmptyState";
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
	const { mode, isEveryday } = useExperienceMode();
	const copy = getWorkspaceCopy("dashboard", mode);
	const chrome = getChromeCopy(mode);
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
			if (sliceFilter === "behind")
				return r.behindCount > 0 || r.syncStatus === "behind" || r.syncStatus === "diverged";
			if (sliceFilter === "dirty") return r.hasUncommitted;
			if (sliceFilter === "pinned") return isRepoPinned(r);
			return (r.workingTree?.plan_files.length ?? 0) > 0 || (r.plans?.length ?? 0) > 0;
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
		<ReposRemoteEmptyState
			kind="error"
			machineName={props.activeMachine}
			errorText={props.remoteError}
			loading={props.remoteLoading}
			onRetry={props.onPullRemote}
		/>
	) : !props.workerConfigured && props.activeMachine === "ssh" && !props.remoteSnapshot ? (
		<ReposRemoteEmptyState
			kind="ssh-empty"
			machineName={props.sshHost}
			loading={props.remoteLoading}
			onRetry={props.onPullRemote}
		/>
	) : (
		<RepoTable
			repos={slicedRepos}
			query={query}
			selectedRepoId={props.selectedRepo?.id ?? null}
			onRowClick={props.onSelectRepo}
		/>
	);

	const searchPlaceholder = isCompare
		? isEveryday
			? "Search project or branch... (/)"
			: "Filter repo or branch... (/)"
		: isEveryday
			? "Search projects... (/)"
			: "Filter repos... (/)";
	const remoteActionLabel = props.workerConfigured
		? props.remoteLoading
			? "Refreshing..."
			: "Refresh"
		: props.remoteLoading
			? "Pulling SSH..."
			: "Pull via SSH";

	return (
		<div className="flex min-h-0 flex-1 flex-col overflow-hidden">
			<ViewIntroHeader
				title={isCompare ? (isEveryday ? "Compare Computers" : "Compare Machines") : copy.title}
				subtitle={
					isCompare
						? "Spot projects that are on different branches or out of sync between your computers."
						: copy.subtitle
				}
				helpTitle={copy.helpTitle}
				helpBody={copy.helpBody}
				helpBullets={copy.helpBullets}
			/>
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
								placeholder={searchPlaceholder}
								className="rt-input w-full pr-3 pl-8"
							/>
						</div>
						<button
							type="button"
							aria-pressed={props.inspectorOpen}
							onClick={props.onToggleInspector}
							title={chrome.detailsToggleTooltip}
							className={cn("rt-key px-2.5", props.inspectorOpen && "rt-key-active")}
						>
							{props.inspectorOpen ? (
								<IconLayoutSidebarRightCollapse size={15} />
							) : (
								<IconLayoutSidebarRightExpand size={15} />
							)}
							<span>{chrome.detailsToggleLabel}</span>
						</button>
						{props.activeMachine === "local" ? (
							<button type="button" onClick={props.onRescan} className="rt-key-primary">
								<IconRefresh
									size={15}
									className={props.localSnapshotLoading ? "animate-spin" : ""}
								/>
								{isEveryday ? "Check Now" : "Rescan"}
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
								{remoteActionLabel}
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
		</div>
	);
}
