import { SettingsPanel } from "@/components/settings/SettingsPanel";
import type { MachineTab } from "@/hooks/useMachineSnapshots";
import type { RepoRow } from "@/hooks/useRepos";
import type { UseUpdaterResult } from "@/hooks/useUpdater";
import type { MachineReposInput } from "@/types/compare";
import type { PullReviewSummaryCounts } from "@/types/pull-review";
import type { Snapshot } from "@/types/snapshot";
import type { WorkerAttentionItem, WorkerConfig, WorkerMachineSummary } from "@/types/worker";
import { HomeView } from "./HomeView";
import { MachinesView } from "./MachinesView";
import { PlansView } from "./PlansView";
import { PullReviewView } from "./PullReviewView";
import { RadarView } from "./RadarView";
import { ReposWorkspace } from "./ReposWorkspace";
import type { DashboardView } from "./WorkspaceTopbar";

interface DashboardMainContentProps {
	view: DashboardView;
	onChangeView: (view: DashboardView) => void;
	activeMachine: MachineTab;
	onSelectMachine: (machine: MachineTab) => void;
	localLabel: string;
	sshLabel: string;
	localCount: number;
	localDirtyCount: number;
	pullCounts: PullReviewSummaryCounts;
	openPlansCount: number;
	needsCheckPlansCount: number;
	attentionActiveCount: number;
	attentionHighCount: number;
	activeRepos: RepoRow[];
	compareMachines: MachineReposInput[];
	localMachineId: string;
	localSnapshot: Snapshot | null;
	localSnapshotLoading: boolean;
	workerConfig: WorkerConfig | null;
	workerConfigured: boolean;
	canShowAllTab: boolean;
	workerMachines: WorkerMachineSummary[];
	remoteMachines: WorkerMachineSummary[];
	activeRemoteSummary: WorkerMachineSummary | null;
	remoteSnapshot: Snapshot | null;
	remoteLoading: boolean;
	remoteError: string | null;
	remoteCacheFetchedAt: number | null;
	attentionItems: WorkerAttentionItem[];
	attentionSnoozedCount: number;
	showSnoozedAttention: boolean;
	onToggleShowSnoozed: (next: boolean) => void;
	onRefreshAttention: () => void;
	attentionLoading: boolean;
	attentionError: string | null;
	attentionCacheFetchedAt: number | null;
	sshHost: string;
	updater: UseUpdaterResult;
	railOpen: boolean;
	inspectorOpen: boolean;
	onToggleInspector: () => void;
	selectedRepo: RepoRow | null;
	selectedMachineId?: string;
	selectedMachineName?: string;
	selectedMachineOs?: string;
	onToggleRedaction: (repoKey: string, redacted: boolean) => Promise<void>;
	onToggleAutoFetch: (repoKey: string, enabled: boolean) => Promise<void>;
	onPullRemote: () => void;
	onRescan: () => void;
	onLoadAllMachines: () => Promise<void>;
	onFetchLocalSnapshot: () => Promise<void>;
	onReload: () => Promise<void>;
	onWorkerChanged: () => Promise<void>;
	onRerunWizard: () => void;
	onSelectLocalOrRemoteRepo: (repo: RepoRow) => void;
	onSelectOverrideRepo: (repo: RepoRow, machineId?: string) => void;
	onCloseInspector: () => void;
	onSelectAttentionItem: (item: WorkerAttentionItem) => void;
	onSelectPlanRepo: (machineId: string, repoKey: string) => void;
	onSwitchMachineFromMachines: (machineId: string) => void;
	onMachinesBusyChange: (busy: boolean) => void;
	onPullBusyChange: (label: string | null) => void;
}

export function DashboardMainContent(props: DashboardMainContentProps) {
	if (props.view === "home") {
		return (
			<HomeView
				localLabel={props.localLabel}
				localRepoCount={props.localCount}
				localDirtyCount={props.localDirtyCount}
				pullCounts={props.pullCounts}
				openPlansCount={props.openPlansCount}
				needsCheckPlansCount={props.needsCheckPlansCount}
				attentionActiveCount={props.attentionActiveCount}
				attentionHighCount={props.attentionHighCount}
				workerConfigured={props.workerConfigured}
				workerMachines={props.workerMachines}
				localMachineId={props.localMachineId}
				onChangeView={props.onChangeView}
				onRescan={props.onRescan}
			/>
		);
	}

	if (props.view === "pull-review") {
		return (
			<PullReviewView
				machines={props.compareMachines}
				remoteMachines={props.remoteMachines}
				localMachineId={props.localMachineId}
				workerConfigured={props.workerConfigured}
				localSnapshotLoading={props.localSnapshotLoading}
				remoteLoading={props.remoteLoading}
				railOpen={props.railOpen}
				inspectorOpen={props.inspectorOpen}
				onToggleInspector={props.onToggleInspector}
				onSelectRepo={props.onSelectOverrideRepo}
				onLoadAllMachines={props.onLoadAllMachines}
				onFetchLocalSnapshot={props.onFetchLocalSnapshot}
				onReload={props.onReload}
				onBusyChange={props.onPullBusyChange}
			/>
		);
	}

	if (props.view === "plans") {
		return (
			<PlansView
				localSnapshot={props.localSnapshot}
				localMachineId={props.localMachineId}
				machines={props.workerMachines}
				workerConfigured={props.workerConfigured}
				railOpen={props.railOpen}
				inspectorOpen={props.inspectorOpen}
				onToggleInspector={props.onToggleInspector}
				onSelectPlanRepo={props.onSelectPlanRepo}
				onRefreshLocalPlans={props.onFetchLocalSnapshot}
			/>
		);
	}

	if (props.view === "radar") {
		return (
			<RadarView
				items={props.attentionItems}
				snoozedCount={props.attentionSnoozedCount}
				showSnoozed={props.showSnoozedAttention}
				onToggleShowSnoozed={props.onToggleShowSnoozed}
				onRefreshAttention={props.onRefreshAttention}
				machines={props.workerMachines}
				workerConfigured={props.workerConfigured}
				loading={props.attentionLoading}
				error={props.attentionError}
				cacheFetchedAt={props.attentionCacheFetchedAt}
				railOpen={props.railOpen}
				inspectorOpen={props.inspectorOpen}
				onToggleInspector={props.onToggleInspector}
				onSelectAttentionItem={props.onSelectAttentionItem}
				onOpenSettings={() => props.onChangeView("settings")}
			/>
		);
	}

	if (props.view === "machines") {
		return (
			<MachinesView
				machines={props.workerMachines}
				localMachineId={props.localMachineId}
				workerServerUrl={props.workerConfig?.server_url ?? null}
				workerConfigured={props.workerConfigured}
				inspectorOpen={props.inspectorOpen}
				onToggleInspector={props.onToggleInspector}
				onViewRepos={props.onSwitchMachineFromMachines}
				onOpenSettings={() => props.onChangeView("settings")}
				onWorkerChanged={props.onWorkerChanged}
				onBusyChange={props.onMachinesBusyChange}
			/>
		);
	}

	if (props.view === "dashboard") {
		return (
			<ReposWorkspace
				activeMachine={props.activeMachine}
				onSelectMachine={props.onSelectMachine}
				localLabel={props.localLabel}
				sshLabel={props.sshLabel}
				localCount={props.localCount}
				activeRepos={props.activeRepos}
				compareMachines={props.compareMachines}
				workerConfigured={props.workerConfigured}
				canShowAllTab={props.canShowAllTab}
				localSnapshot={props.localSnapshot}
				localSnapshotLoading={props.localSnapshotLoading}
				remoteMachines={props.remoteMachines}
				activeRemoteSummary={props.activeRemoteSummary}
				remoteSnapshot={props.remoteSnapshot}
				remoteLoading={props.remoteLoading}
				remoteError={props.remoteError}
				remoteCacheFetchedAt={props.remoteCacheFetchedAt}
				sshHost={props.sshHost}
				railOpen={props.railOpen}
				inspectorOpen={props.inspectorOpen}
				onToggleInspector={props.onToggleInspector}
				selectedRepo={props.selectedRepo}
				selectedMachineId={props.selectedMachineId}
				selectedMachineName={props.selectedMachineName}
				selectedMachineOs={props.selectedMachineOs}
				globalRedactSubjects={props.workerConfig?.redact_subjects ?? false}
				redactedRepos={props.workerConfig?.redacted_repos ?? []}
				autoFetchRepos={props.workerConfig?.auto_fetch_repos ?? []}
				onToggleRedaction={props.onToggleRedaction}
				onToggleAutoFetch={props.onToggleAutoFetch}
				onPullRemote={props.onPullRemote}
				onRescan={props.onRescan}
				onSelectRepo={props.onSelectLocalOrRemoteRepo}
				onSelectCompareRepo={props.onSelectOverrideRepo}
				onCloseInspector={props.onCloseInspector}
				onReload={props.selectedRepo?.isRemote ? props.onLoadAllMachines : props.onReload}
				onPullBusyChange={props.onPullBusyChange}
				onJumpToPlans={() => props.onChangeView("plans")}
			/>
		);
	}

	return (
		<SettingsPanel
			updater={props.updater}
			railOpen={props.railOpen}
			onReload={props.onReload}
			onWorkerChanged={props.onWorkerChanged}
			onRerunWizard={props.onRerunWizard}
		/>
	);
}
