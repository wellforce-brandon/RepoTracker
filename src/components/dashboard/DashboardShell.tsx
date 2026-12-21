import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ShortcutsModal } from "@/components/ui/ShortcutsModal";
import { useDashboardShortcuts } from "@/hooks/useDashboardShortcuts";
import { useExperienceMode } from "@/hooks/useExperienceMode";
import type { MachineTab } from "@/hooks/useMachineSnapshots";
import type { RepoRow } from "@/hooks/useRepos";
import { useTheme } from "@/hooks/useTheme";
import type { UseUpdaterResult } from "@/hooks/useUpdater";
import type { MachineReposInput } from "@/types/compare";
import { countDistinctOpenPlans, countNeedsCheckPlans } from "@/types/plans";
import { buildPullReviewItems } from "@/types/pull-review";
import type { Snapshot } from "@/types/snapshot";
import type { WorkerAttentionItem, WorkerConfig, WorkerMachineSummary } from "@/types/worker";
import { ActivityBar, computeBackgroundActivityLabel } from "./ActivityBar";
import { AuthRepairBanner } from "./AuthRepairBanner";
import { DashboardMainContent } from "./DashboardMainContent";
import { type DashboardView, WorkspaceTopbar } from "./WorkspaceTopbar";

interface DashboardShellProps {
	localRepos: RepoRow[];
	remoteRepos: RepoRow[];
	compareMachines: MachineReposInput[];
	activeMachine: MachineTab;
	onSelectMachine: (machine: MachineTab) => void;
	localSnapshot: Snapshot | null;
	localSnapshotLoading: boolean;
	workerConfig: WorkerConfig | null;
	workerConfigured: boolean;
	workerMachines: WorkerMachineSummary[];
	remoteMachines: WorkerMachineSummary[];
	remoteSnapshot: Snapshot | null;
	remoteLoading: boolean;
	remoteError: string | null;
	remoteCacheFetchedAt: number | null;
	attentionItems: WorkerAttentionItem[];
	attentionSnoozedCount: number;
	showSnoozedAttention: boolean;
	onToggleShowSnoozed: (next: boolean) => void;
	attentionLoading: boolean;
	attentionError: string | null;
	attentionCacheFetchedAt: number | null;
	onRefreshAttention: () => void;
	onToggleRedaction: (repoKey: string, redacted: boolean) => Promise<void>;
	onToggleAutoFetch: (repoKey: string, enabled: boolean) => Promise<void>;
	sshHost: string;
	updater: UseUpdaterResult;
	onPullRemote: () => void;
	onLoadAllMachines: () => Promise<void>;
	onFetchLocalSnapshot: () => Promise<void>;
	onRescan: () => void;
	onReload: () => Promise<void>;
	onWorkerChanged: () => Promise<void>;
	onRerunWizard: () => void;
}

export function DashboardShell(props: DashboardShellProps) {
	useTheme();
	const { startView, hydrated } = useExperienceMode();
	const [view, setView] = useState<DashboardView>(startView);
	const userNavigatedRef = useRef(false);
	const appliedInitialViewRef = useRef(false);

	useEffect(() => {
		if (!hydrated || appliedInitialViewRef.current) return;
		appliedInitialViewRef.current = true;
		if (!userNavigatedRef.current) setView(startView);
	}, [hydrated, startView]);

	const handleChangeView = useCallback((next: DashboardView) => {
		userNavigatedRef.current = true;
		setView(next);
	}, []);
	const toggleRail = useCallback(() => setRailOpen((prev) => !prev), []);
	const toggleInspector = useCallback(() => setInspectorOpen((prev) => !prev), []);
	const openShortcuts = useCallback(() => setShortcutsOpen(true), []);
	const [selectedRepoId, setSelectedRepoId] = useState<number | null>(null);
	const [selectedOverrideRepo, setSelectedOverrideRepo] = useState<{
		repo: RepoRow;
		machineId?: string;
	} | null>(null);
	const [pendingRepoKey, setPendingRepoKey] = useState<string | null>(null);
	const [machinesBusy, setMachinesBusy] = useState(false);
	const [pullBusyLabel, setPullBusyLabel] = useState<string | null>(null);
	const [railOpen, setRailOpen] = useState(true);
	const [inspectorOpen, setInspectorOpen] = useState(true);
	const [shortcutsOpen, setShortcutsOpen] = useState(false);

	const activeRepos = props.activeMachine === "local" ? props.localRepos : props.remoteRepos;
	const inspectorRepo =
		selectedOverrideRepo?.repo ??
		activeRepos.find((r) => r.id === selectedRepoId) ??
		activeRepos[0] ??
		null;
	const localMachineId =
		props.workerConfig?.machine_id ?? props.localSnapshot?.machine.machine_id ?? "this-machine";
	const inspectorMachineId =
		selectedOverrideRepo?.machineId ??
		(props.activeMachine === "local"
			? localMachineId
			: props.activeMachine === "all"
				? undefined
				: props.activeMachine);
	const activeRemoteSummary =
		props.remoteMachines.find((m) => m.machine_id === props.activeMachine) ?? null;
	const canShowAllTab = props.workerConfigured || Boolean(props.remoteSnapshot);

	useEffect(() => {
		if (!pendingRepoKey || (props.activeMachine !== "local" && props.remoteLoading)) return;
		const list = props.activeMachine === "local" ? props.localRepos : props.remoteRepos;
		const match = list.find((r) => r.repoKey === pendingRepoKey);
		if (!match) return;
		setSelectedRepoId(match.id);
		setSelectedOverrideRepo(null);
		setInspectorOpen(true);
		setPendingRepoKey(null);
	}, [
		pendingRepoKey,
		props.activeMachine,
		props.remoteLoading,
		props.localRepos,
		props.remoteRepos,
	]);

	useDashboardShortcuts({
		onChangeView: handleChangeView,
		onToggleRail: toggleRail,
		onToggleInspector: toggleInspector,
		onOpenShortcuts: openShortcuts,
	});

	function handleMachineSwitch(next: MachineTab) {
		setSelectedRepoId(null);
		setSelectedOverrideRepo(null);
		setPendingRepoKey(null);
		props.onSelectMachine(next);
	}
	function jumpToRepo(machineId: string, repoKey: string) {
		handleChangeView("dashboard");
		setSelectedOverrideRepo(null);
		setSelectedRepoId(null);
		setInspectorOpen(true);
		setPendingRepoKey(repoKey.startsWith("machine:") ? null : repoKey);
		props.onSelectMachine(machineId === localMachineId ? "local" : machineId);
	}

	const localLabel =
		props.localSnapshot?.machine.display_name || props.workerConfig?.display_name || "This Machine";
	const sshLabel = props.remoteSnapshot?.machine.display_name || props.sshHost.trim();
	const backgroundActivityLabel = computeBackgroundActivityLabel({
		updaterStatus: props.updater.status,
		localSnapshotLoading: props.localSnapshotLoading,
		remoteLoading: props.remoteLoading,
		attentionLoading: props.attentionLoading,
		machinesBusy,
		pullBusyLabel,
	});
	const inspectorMachineMeta = props.compareMachines.find(
		(m) => m.machineId === inspectorMachineId,
	);
	const pullCounts = useMemo(
		() => buildPullReviewItems(props.compareMachines, localMachineId).counts,
		[props.compareMachines, localMachineId],
	);
	const openPlansCount = useMemo(
		() => countDistinctOpenPlans(props.compareMachines, props.localRepos),
		[props.compareMachines, props.localRepos],
	);
	const needsCheckPlansCount = useMemo(
		() => countNeedsCheckPlans(props.compareMachines, props.localRepos),
		[props.compareMachines, props.localRepos],
	);
	const localDirtyCount = useMemo(
		() => props.localRepos.filter((r) => r.hasUncommitted).length,
		[props.localRepos],
	);
	const { attentionActiveCount, attentionHighCount } = useMemo(() => {
		let active = 0;
		let high = 0;
		for (const item of props.attentionItems) {
			if (item.snoozed_until) continue;
			active += 1;
			if (item.severity >= 3) high += 1;
		}
		return { attentionActiveCount: active, attentionHighCount: high };
	}, [props.attentionItems]);
	const { updater } = props;
	const hiddenRestartVersion = !updater.restartPromptOpen
		? (updater.pendingRestart?.version ?? null)
		: null;

	return (
		<div className="flex h-screen flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)]">
			<WorkspaceTopbar
				view={view}
				onChangeView={handleChangeView}
				repoCount={props.localRepos.length}
				pullReviewCount={pullCounts.total}
				openPlansCount={openPlansCount}
				attentionCount={attentionActiveCount}
				machineCount={props.workerMachines.length}
				updateAvailable={updater.status === "available" || updater.status === "ready_to_restart"}
				pendingRestartVersion={hiddenRestartVersion}
				onOpenRestartPrompt={updater.openRestartPrompt}
				railOpen={railOpen}
				onToggleRail={() => setRailOpen((prev) => !prev)}
				onOpenShortcuts={() => setShortcutsOpen(true)}
				activityLabel={backgroundActivityLabel}
			/>
			<ActivityBar active={backgroundActivityLabel !== null} label={backgroundActivityLabel} />
			<AuthRepairBanner
				workerConfig={props.workerConfig}
				remoteError={props.remoteError}
				attentionError={props.attentionError}
				onRepaired={props.onWorkerChanged}
			/>

			<main className="flex min-h-0 flex-1 flex-col overflow-hidden">
				<DashboardMainContent
					view={view}
					onChangeView={handleChangeView}
					activeMachine={props.activeMachine}
					onSelectMachine={handleMachineSwitch}
					localLabel={localLabel}
					sshLabel={sshLabel}
					localCount={props.localRepos.length}
					localDirtyCount={localDirtyCount}
					pullCounts={pullCounts}
					openPlansCount={openPlansCount}
					needsCheckPlansCount={needsCheckPlansCount}
					attentionActiveCount={attentionActiveCount}
					attentionHighCount={attentionHighCount}
					activeRepos={activeRepos}
					compareMachines={props.compareMachines}
					localMachineId={localMachineId}
					localSnapshot={props.localSnapshot}
					localSnapshotLoading={props.localSnapshotLoading}
					workerConfig={props.workerConfig}
					workerConfigured={props.workerConfigured}
					canShowAllTab={canShowAllTab}
					workerMachines={props.workerMachines}
					remoteMachines={props.remoteMachines}
					activeRemoteSummary={activeRemoteSummary}
					remoteSnapshot={props.remoteSnapshot}
					remoteLoading={props.remoteLoading}
					remoteError={props.remoteError}
					remoteCacheFetchedAt={props.remoteCacheFetchedAt}
					attentionItems={props.attentionItems}
					attentionSnoozedCount={props.attentionSnoozedCount}
					showSnoozedAttention={props.showSnoozedAttention}
					onToggleShowSnoozed={props.onToggleShowSnoozed}
					onRefreshAttention={props.onRefreshAttention}
					attentionLoading={props.attentionLoading}
					attentionError={props.attentionError}
					attentionCacheFetchedAt={props.attentionCacheFetchedAt}
					sshHost={props.sshHost}
					updater={props.updater}
					railOpen={railOpen}
					inspectorOpen={inspectorOpen}
					onToggleInspector={() => setInspectorOpen((prev) => !prev)}
					selectedRepo={inspectorRepo}
					selectedMachineId={inspectorMachineId}
					selectedMachineName={inspectorMachineMeta?.displayName}
					selectedMachineOs={inspectorMachineMeta?.os}
					onToggleRedaction={props.onToggleRedaction}
					onToggleAutoFetch={props.onToggleAutoFetch}
					onPullRemote={props.onPullRemote}
					onRescan={props.onRescan}
					onLoadAllMachines={props.onLoadAllMachines}
					onFetchLocalSnapshot={props.onFetchLocalSnapshot}
					onReload={props.onReload}
					onWorkerChanged={props.onWorkerChanged}
					onRerunWizard={props.onRerunWizard}
					onSelectLocalOrRemoteRepo={(repo) => {
						setSelectedOverrideRepo(null);
						setSelectedRepoId(repo.id);
						setInspectorOpen(true);
					}}
					onSelectOverrideRepo={(repo, machineId) => {
						setSelectedOverrideRepo({ repo, machineId });
						setSelectedRepoId(null);
						handleChangeView("dashboard");
						setInspectorOpen(true);
					}}
					onCloseInspector={() => setInspectorOpen(false)}
					onSelectAttentionItem={(item) => jumpToRepo(item.machine_id, item.repo_key)}
					onSelectPlanRepo={jumpToRepo}
					onSwitchMachineFromMachines={(machineId) => {
						const nextTab: MachineTab = machineId === localMachineId ? "local" : machineId;
						handleChangeView("dashboard");
						handleMachineSwitch(nextTab);
					}}
					onMachinesBusyChange={setMachinesBusy}
					onPullBusyChange={setPullBusyLabel}
				/>
			</main>

			<ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
		</div>
	);
}
