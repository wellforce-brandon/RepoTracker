import { SettingsPanel } from "@/components/settings/SettingsPanel";
import type { MachineTab } from "@/hooks/useMachineSnapshots";
import type { RepoRow } from "@/hooks/useRepos";
import type { UseUpdaterResult } from "@/hooks/useUpdater";
import type { MachineReposInput } from "@/types/compare";
import type { Snapshot } from "@/types/snapshot";
import type { WorkerAttentionItem, WorkerConfig, WorkerMachineSummary } from "@/types/worker";
import type { DashboardView } from "./DashboardHeader";
import { DashboardRemoteBody } from "./DashboardRemoteBody";
import { MachinesView } from "./MachinesView";
import { PlansView } from "./PlansView";
import { PullReviewView } from "./PullReviewView";
import { RadarView } from "./RadarView";

interface DashboardMainContentProps {
	view: DashboardView;
	onChangeView: (view: DashboardView) => void;
	activeMachine: MachineTab;
	activeRepos: RepoRow[];
	compareMachines: MachineReposInput[];
	localMachineId: string;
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
	onRefreshAttention: () => void;
	attentionLoading: boolean;
	attentionError: string | null;
	attentionCacheFetchedAt: number | null;
	sshHost: string;
	updater: UseUpdaterResult;
	onPullRemote: () => void;
	onLoadAllMachines: () => Promise<void>;
	onFetchLocalSnapshot: () => Promise<void>;
	onReload: () => Promise<void>;
	onWorkerChanged: () => Promise<void>;
	onSelectLocalOrRemoteRepo: (repo: RepoRow) => void;
	onSelectOverrideRepo: (repo: RepoRow, machineId?: string) => void;
	onSelectAttentionItem: (item: WorkerAttentionItem) => void;
	onSelectPlanRepo: (machineId: string, repoKey: string) => void;
	onSwitchMachineFromMachines: (machineId: string) => void;
	onMachinesBusyChange: (busy: boolean) => void;
	onPullBusyChange: (label: string | null) => void;
}

export function DashboardMainContent(props: DashboardMainContentProps) {
	if (props.view === "pull-review") {
		return (
			<PullReviewView
				machines={props.compareMachines}
				localMachineId={props.localMachineId}
				workerConfigured={props.workerConfigured}
				hasRemoteMachines={props.remoteMachines.length > 0}
				localSnapshotLoading={props.localSnapshotLoading}
				remoteLoading={props.remoteLoading}
				onSelectRepo={props.onSelectOverrideRepo}
				onLoadAllMachines={props.onLoadAllMachines}
				onFetchRecheckAll={async () => {
					await props.onFetchLocalSnapshot();
					if (props.workerConfigured) await props.onLoadAllMachines();
				}}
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
				onSelectPlanRepo={props.onSelectPlanRepo}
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
				onViewRepos={props.onSwitchMachineFromMachines}
				onOpenSettings={() => props.onChangeView("settings")}
				onWorkerChanged={props.onWorkerChanged}
				onBusyChange={props.onMachinesBusyChange}
			/>
		);
	}

	if (props.view === "dashboard") {
		return (
			<DashboardRemoteBody
				activeMachine={props.activeMachine}
				activeRepos={props.activeRepos}
				compareMachines={props.compareMachines}
				workerConfigured={props.workerConfigured}
				remoteSnapshot={props.remoteSnapshot}
				remoteLoading={props.remoteLoading}
				remoteError={props.remoteError}
				remoteCacheFetchedAt={props.remoteCacheFetchedAt}
				sshHost={props.sshHost}
				onPullRemote={props.onPullRemote}
				onSelectRepo={props.onSelectLocalOrRemoteRepo}
				onSelectCompareRepo={props.onSelectOverrideRepo}
			/>
		);
	}

	return (
		<SettingsPanel
			updater={props.updater}
			onReload={props.onReload}
			onWorkerChanged={props.onWorkerChanged}
		/>
	);
}
