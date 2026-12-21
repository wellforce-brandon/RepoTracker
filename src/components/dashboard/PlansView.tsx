import {
	IconLayoutSidebarRightCollapse,
	IconLayoutSidebarRightExpand,
	IconRefresh,
	IconSearch,
	IconSparkles,
	IconTags,
} from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { ViewIntroHeader } from "@/components/ui/ViewIntroHeader";
import { WorkspaceFrame } from "@/components/ui/WorkspaceFrame";
import { useExperienceMode } from "@/hooks/useExperienceMode";
import { usePlanReviewLaunch } from "@/hooks/usePlanReviewLaunch";
import { usePlansView } from "@/hooks/usePlansView";
import { useRemotePlanFetch } from "@/hooks/useRemotePlanFetch";
import { cn } from "@/lib/cn";
import { getChromeCopy, getWorkspaceCopy } from "@/lib/ui-copy";
import type { Snapshot } from "@/types/snapshot";
import type { OverlapCluster } from "@/types/tags";
import type { WorkerMachineSummary } from "@/types/worker";
import { PlanInspector } from "./PlanInspector";
import { PlansBulkActionBar } from "./PlansBulkActionBar";
import { PlansSliceRail } from "./PlansSliceRail";
import { PlansTable } from "./PlansTable";
import { PlansToolsMenu } from "./PlansToolsMenu";
import { PlansViewModals } from "./PlansViewModals";

interface PlansViewProps {
	localSnapshot: Snapshot | null;
	localMachineId: string;
	machines: WorkerMachineSummary[];
	workerConfigured: boolean;
	railOpen: boolean;
	inspectorOpen: boolean;
	onToggleInspector: () => void;
	onSelectPlanRepo: (machineId: string, repoKey: string) => void;
	onRefreshLocalPlans?: () => Promise<void>;
}

export function PlansView(props: PlansViewProps) {
	const { mode, isEveryday } = useExperienceMode();
	const copy = getWorkspaceCopy("plans", mode);
	const chrome = getChromeCopy(mode);
	const [prepOpen, setPrepOpen] = useState(false);
	const [taxonomyOpen, setTaxonomyOpen] = useState(false);
	const [activeOverlap, setActiveOverlap] = useState<OverlapCluster | null>(null);
	const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
	const [viewerOpen, setViewerOpen] = useState(false);
	const [pendingRemoteOpenKey, setPendingRemoteOpenKey] = useState<string | null>(null);

	const vm = usePlansView({
		localSnapshot: props.localSnapshot,
		localMachineId: props.localMachineId,
		machines: props.machines,
		workerConfigured: props.workerConfigured,
		onRefreshLocalPlans: props.onRefreshLocalPlans,
		onPlansRemoved: () => {
			setViewerOpen(false);
		},
	});

	const activeIdx = selectedGroupKey
		? vm.filtered.findIndex((g) => g.groupKey === selectedGroupKey)
		: vm.filtered.length > 0
			? 0
			: -1;
	const activeGroup = activeIdx >= 0 ? (vm.filtered[activeIdx] ?? null) : null;
	const activeLocalRepoPath = activeGroup ? vm.resolveLocalRepoPath(activeGroup) : null;
	const activePlanRootPath = activeGroup ? vm.resolveLocalPlanRoot(activeGroup) : null;
	const reviewActions = usePlanReviewLaunch(activeGroup, activePlanRootPath);
	const remoteFetch = useRemotePlanFetch({
		group: activeGroup,
		canOpenLocal: Boolean(activePlanRootPath),
		machines: props.machines,
		onOpenViewer: () => setViewerOpen(true),
	});

	useEffect(() => {
		if (!pendingRemoteOpenKey || activeGroup?.groupKey !== pendingRemoteOpenKey) return;
		setPendingRemoteOpenKey(null);
		if (!activePlanRootPath) {
			void remoteFetch.fetchAndView();
		}
	}, [pendingRemoteOpenKey, activeGroup?.groupKey, activePlanRootPath, remoteFetch.fetchAndView]);
	const resetKey = `${vm.mode}|${vm.machineFilter}|${vm.statusFilter}|${vm.commitFilter}|${vm.openOnly}|${vm.hideClosed}|${vm.needsReviewOnly}|${vm.hasOverlapOnly}|${vm.selectedTags.join(",")}|${vm.query}`;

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
					<PlansSliceRail
						mode={vm.mode}
						onChangeMode={vm.setMode}
						totalCount={vm.activeTotalCount}
						triageCount={vm.triageBase.length}
						closedCount={vm.closedCount}
						openCount={vm.openCount}
						openOnly={vm.openOnly}
						onToggleOpenOnly={() => vm.setOpenOnly((prev) => !prev)}
						hideClosed={vm.hideClosed}
						onChangeHideClosed={vm.setHideClosed}
						needsReviewOnly={vm.needsReviewOnly}
						needsReviewCount={vm.needsReviewCount}
						onToggleNeedsReview={() => vm.setNeedsReviewOnly((prev) => !prev)}
						hasOverlapOnly={vm.hasOverlapOnly}
						overlapCount={vm.overlapCount}
						onToggleHasOverlap={() => vm.setHasOverlapOnly((prev) => !prev)}
						commitFilter={vm.commitFilter}
						onChangeCommitFilter={vm.setCommitFilter}
						statusFilter={vm.statusFilter}
						onChangeStatusFilter={vm.setStatusFilter}
						includeReference={vm.includeReference}
						onChangeIncludeReference={vm.setIncludeReference}
						availableTags={vm.availableTags}
						selectedTags={vm.selectedTags}
						onToggleTag={vm.toggleTagFilter}
						onClearTags={vm.clearTagFilters}
						machines={props.machines}
						machineFilter={vm.machineFilter}
						onChangeMachineFilter={vm.setMachineFilter}
						workerConfigured={props.workerConfigured}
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
									isEveryday
										? "Search plans and projects... (/)"
										: "Search plan files, repos... (/)"
								}
								className="rt-input w-full pr-3 pl-8"
							/>
						</div>
						{isEveryday ? (
							<PlansToolsMenu
								onOpenTaxonomy={() => setTaxonomyOpen(true)}
								onOpenRepoPrep={() => setPrepOpen(true)}
							/>
						) : (
							<button type="button" onClick={() => setTaxonomyOpen(true)} className="rt-key px-2.5">
								<IconTags size={14} />
								Taxonomy
							</button>
						)}
						<button
							type="button"
							onClick={() => void vm.loadPlans()}
							title="Refresh plans"
							className="rt-key px-2"
						>
							<IconRefresh size={14} className={vm.loading ? "animate-spin" : ""} />
						</button>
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
						{!isEveryday && (
							<button type="button" onClick={() => setPrepOpen(true)} className="rt-key-primary">
								<IconSparkles size={14} />
								Repo Prep
							</button>
						)}
					</>
				}
				banner={
					vm.error && (
						<div className="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-2 text-xs text-[var(--danger)]">
							{vm.error}
						</div>
					)
				}
				center={
					<PlansTable
						rows={vm.filtered}
						totalSourceCount={vm.sourcePlans.length}
						loading={vm.loading}
						hasWritableRows={vm.visibleWritableKeys.length > 0}
						allWritableSelected={
							vm.visibleWritableKeys.length > 0 &&
							vm.visibleSelectedCount === vm.visibleWritableKeys.length
						}
						selectedKeys={vm.selectedKeys}
						activeGroupKey={activeGroup?.groupKey ?? null}
						resetKey={resetKey}
						resolveLocalRepoPath={vm.resolveLocalRepoPath}
						getOverlapForGroup={vm.getOverlapForGroup}
						onSelectRow={setSelectedGroupKey}
						onOpenRow={(groupKey) => {
							setSelectedGroupKey(groupKey);
							const target = vm.filtered.find((g) => g.groupKey === groupKey);
							if (!target) return;
							if (vm.resolveLocalPlanRoot(target)) setViewerOpen(true);
							else setPendingRemoteOpenKey(groupKey);
						}}
						onToggleCheck={vm.toggleSelect}
						onToggleSelectAll={vm.toggleSelectAll}
					/>
				}
				floatingBar={
					<PlansBulkActionBar
						mode={vm.mode}
						selectedCount={vm.visibleSelectedCount}
						totalWritableCount={vm.visibleWritableKeys.length}
						onToggleSelectAll={vm.toggleSelectAll}
						onBulkStatus={vm.requestBulkWrite}
						onBulkCleanup={vm.requestBulkCleanup}
					/>
				}
				inspector={
					<PlanInspector
						group={activeGroup}
						localRepoPath={activeLocalRepoPath}
						canOpenLocal={Boolean(activePlanRootPath)}
						reviewActions={reviewActions}
						remoteFetch={remoteFetch}
						overlapCluster={activeGroup ? vm.getOverlapForGroup(activeGroup) : null}
						positionLabel={activeIdx >= 0 ? `${activeIdx + 1} of ${vm.filtered.length}` : undefined}
						onPrev={
							vm.filtered.length > 1
								? () => {
										const t =
											vm.filtered[(activeIdx - 1 + vm.filtered.length) % vm.filtered.length];
										if (t) setSelectedGroupKey(t.groupKey);
									}
								: undefined
						}
						onNext={
							vm.filtered.length > 1
								? () => {
										const t = vm.filtered[(activeIdx + 1) % vm.filtered.length];
										if (t) setSelectedGroupKey(t.groupKey);
									}
								: undefined
						}
						onClose={props.onToggleInspector}
						onOpenViewer={() => setViewerOpen(true)}
						onSelectPlanRepo={props.onSelectPlanRepo}
						onRequestStatusUpdate={vm.requestSingleWrite}
						onRequestCleanup={vm.requestSingleCleanup}
						onRequestWriteTags={vm.requestTagWrite}
						onClickTag={vm.toggleTagFilter}
						onOpenOverlap={setActiveOverlap}
					/>
				}
			/>

			<PlansViewModals
				vm={vm}
				localSnapshot={props.localSnapshot}
				workerConfigured={props.workerConfigured}
				activeGroup={activeGroup}
				activeLocalRepoPath={activeLocalRepoPath}
				activePlanRootPath={activePlanRootPath}
				reviewActions={reviewActions}
				remoteFetch={remoteFetch}
				viewerOpen={viewerOpen}
				prepOpen={prepOpen}
				taxonomyOpen={taxonomyOpen}
				activeOverlap={activeOverlap}
				onCloseViewer={() => setViewerOpen(false)}
				onClosePrep={() => setPrepOpen(false)}
				onCloseTaxonomy={() => setTaxonomyOpen(false)}
				onCloseOverlap={() => setActiveOverlap(null)}
				onRefreshLocalPlans={props.onRefreshLocalPlans}
			/>
		</div>
	);
}
