import {
	IconLayoutSidebarRightCollapse,
	IconLayoutSidebarRightExpand,
	IconRefresh,
	IconSearch,
} from "@tabler/icons-react";
import { ViewIntroHeader } from "@/components/ui/ViewIntroHeader";
import { WorkspaceFrame } from "@/components/ui/WorkspaceFrame";
import { useExperienceMode } from "@/hooks/useExperienceMode";
import { usePullReviewState } from "@/hooks/usePullReviewState";
import type { RepoRow } from "@/hooks/useRepos";
import { cn } from "@/lib/cn";
import { getChromeCopy, getWorkspaceCopy } from "@/lib/ui-copy";
import type { MachineReposInput } from "@/types/compare";
import type { WorkerMachineSummary } from "@/types/worker";
import { PullReviewBatchBar } from "./PullReviewBatchBar";
import { PullReviewInspector } from "./PullReviewInspector";
import { pullReviewSelectionKey } from "./PullReviewRow";
import { PullReviewSliceRail } from "./PullReviewSliceRail";
import { PullReviewTable } from "./PullReviewTable";
import { RemotePullJobsBanner } from "./RemotePullJobsBanner";

interface PullReviewViewProps {
	machines: MachineReposInput[];
	remoteMachines: WorkerMachineSummary[];
	localMachineId: string;
	workerConfigured: boolean;
	localSnapshotLoading: boolean;
	remoteLoading: boolean;
	railOpen: boolean;
	inspectorOpen: boolean;
	onToggleInspector: () => void;
	onSelectRepo: (repo: RepoRow, machineId: string) => void;
	onLoadAllMachines: () => Promise<void>;
	onFetchLocalSnapshot: () => Promise<void>;
	onReload: () => Promise<void>;
	onBusyChange: (label: string | null) => void;
}

export function PullReviewView(props: PullReviewViewProps) {
	const vm = usePullReviewState(props);
	const { mode, isEveryday } = useExperienceMode();
	const copy = getWorkspaceCopy("pull-review", mode);
	const chrome = getChromeCopy(mode);

	const showBatchBar =
		vm.selectableSafe.length > 0 ||
		vm.confirmOpen ||
		vm.batchRunning ||
		Boolean(vm.summary) ||
		Boolean(vm.batchError);

	return (
		<div className="flex min-h-0 flex-1 flex-col overflow-hidden">
			<ViewIntroHeader
				title={copy.title}
				subtitle={copy.subtitle}
				helpTitle={copy.helpTitle}
				helpBody={copy.helpBody}
				helpBullets={copy.helpBullets}
			/>
			<WorkspaceFrame
				leftRailOpen={props.railOpen}
				inspectorOpen={props.inspectorOpen}
				leftRail={
					<PullReviewSliceRail
						bucketFilter={vm.bucketFilter}
						onChangeBucketFilter={vm.setBucketFilter}
						machineFilter={vm.machineFilter}
						onChangeMachineFilter={vm.setMachineFilter}
						totalCount={vm.counts.total}
						items={vm.items}
						machines={props.machines}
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
								value={vm.query}
								onChange={(e) => vm.setQuery(e.target.value)}
								placeholder={
									isEveryday ? "Search projects with updates... (/)" : "Filter behind repos... (/)"
								}
								className="rt-input w-full pr-3 pl-8"
							/>
						</div>
						<button
							type="button"
							aria-pressed={props.inspectorOpen}
							title={chrome.detailsToggleTooltip}
							onClick={props.onToggleInspector}
							className={cn("rt-key px-2.5", props.inspectorOpen && "rt-key-active")}
						>
							{props.inspectorOpen ? (
								<IconLayoutSidebarRightCollapse size={15} />
							) : (
								<IconLayoutSidebarRightExpand size={15} />
							)}
							<span>{chrome.detailsToggleLabel}</span>
						</button>
						<button
							type="button"
							disabled={vm.recheckDisabled}
							title={vm.buttonMeta.title}
							onClick={() => void vm.handleFetchRecheck()}
							className="rt-key-primary"
						>
							<IconRefresh size={15} className={vm.isRefreshing ? "animate-spin" : ""} />
							{vm.buttonMeta.label}
						</button>
					</>
				}
				banner={
					<RemotePullJobsBanner
						activeJobs={vm.remoteJobs.activeJobs}
						recentDoneJobs={vm.remoteJobs.recentDoneJobs}
						warning={vm.remoteJobs.warning}
						error={vm.bannerError}
						onCancelJob={(id) => void vm.remoteJobs.cancelJob(id)}
						onDismissJob={vm.remoteJobs.dismissJob}
					/>
				}
				center={
					<PullReviewTable
						rows={vm.flatRows}
						totalBehind={vm.counts.total}
						activeKey={vm.activeKey}
						deselected={vm.deselected}
						canQueueRemote={vm.canQueueRemote}
						batchRunning={vm.batchRunning}
						resetKey={`${vm.machineFilter}|${vm.bucketFilter}|${vm.query}`}
						onSelect={vm.setSelectedKey}
						onToggleCheck={vm.toggleKey}
					/>
				}
				floatingBar={
					showBatchBar && (
						<div className="rt-float-bar p-2">
							<PullReviewBatchBar
								totalSafeCount={vm.selectableSafe.length}
								localSelectedCount={vm.localPaths.length}
								remoteSelectedCount={vm.remoteSelectedCount}
								remoteMachineBreakdown={vm.remoteGroups}
								selectedNames={vm.selectedSafe.map((i) => i.repo.name)}
								confirmOpen={vm.confirmOpen}
								batchRunning={vm.batchRunning}
								progress={vm.progress}
								summary={vm.summary}
								batchError={vm.batchError}
								onSelectAll={() => vm.setDeselected(new Set())}
								onClearSelection={() =>
									vm.setDeselected(new Set(vm.selectableSafe.map(pullReviewSelectionKey)))
								}
								onOpenConfirm={() => vm.setConfirmOpen(true)}
								onCancelConfirm={() => vm.setConfirmOpen(false)}
								onConfirmBatch={() => void vm.handleRunBatch()}
								onDismissSummary={() => vm.setSummary(null)}
							/>
						</div>
					)
				}
				inspector={
					<PullReviewInspector
						item={vm.activeItem}
						positionLabel={
							vm.activeIdx >= 0 ? `${vm.activeIdx + 1} of ${vm.flatRows.length}` : undefined
						}
						canQueueRemote={vm.canQueueRemote}
						workerConfigured={props.workerConfigured}
						onPrev={
							vm.flatRows.length > 1
								? () => {
										const t =
											vm.flatRows[(vm.activeIdx - 1 + vm.flatRows.length) % vm.flatRows.length];
										if (t) vm.setSelectedKey(pullReviewSelectionKey(t));
									}
								: undefined
						}
						onNext={
							vm.flatRows.length > 1
								? () => {
										const t = vm.flatRows[(vm.activeIdx + 1) % vm.flatRows.length];
										if (t) vm.setSelectedKey(pullReviewSelectionKey(t));
									}
								: undefined
						}
						onClose={props.onToggleInspector}
						onInspectRepo={props.onSelectRepo}
						onReload={props.onReload}
						onBusyChange={props.onBusyChange}
						onQueueRemoteT3Handoff={vm.remoteJobs.queueT3Handoff}
					/>
				}
			/>
		</div>
	);
}
