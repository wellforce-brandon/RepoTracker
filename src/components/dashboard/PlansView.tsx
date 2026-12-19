import {
	IconLayoutSidebarRightCollapse,
	IconLayoutSidebarRightExpand,
	IconRefresh,
	IconSearch,
	IconSparkles,
	IconTags,
} from "@tabler/icons-react";
import { useState } from "react";
import { WorkspaceFrame } from "@/components/ui/WorkspaceFrame";
import { usePlanReviewLaunch } from "@/hooks/usePlanReviewLaunch";
import { usePlansView } from "@/hooks/usePlansView";
import { cn } from "@/lib/cn";
import type { Snapshot } from "@/types/snapshot";
import type { OverlapCluster } from "@/types/tags";
import type { WorkerMachineSummary } from "@/types/worker";
import { OverlapClusterDrawer } from "./OverlapClusterDrawer";
import { PlanInspector } from "./PlanInspector";
import { PlanStatusConfirmModal } from "./PlanStatusConfirmModal";
import { PlansSliceRail } from "./PlansSliceRail";
import { PlansTable } from "./PlansTable";
import { PlanViewerModal } from "./PlanViewerModal";
import { PrepModal } from "./PrepModal";
import { TaxonomyModal } from "./TaxonomyModal";
import { WriteTagsConfirmModal } from "./WriteTagsConfirmModal";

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
	const vm = usePlansView({
		localSnapshot: props.localSnapshot,
		localMachineId: props.localMachineId,
		machines: props.machines,
		workerConfigured: props.workerConfigured,
		onRefreshLocalPlans: props.onRefreshLocalPlans,
	});
	const [prepOpen, setPrepOpen] = useState(false);
	const [taxonomyOpen, setTaxonomyOpen] = useState(false);
	const [activeOverlap, setActiveOverlap] = useState<OverlapCluster | null>(null);
	const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
	const [viewerOpen, setViewerOpen] = useState(false);

	const activeIdx = selectedGroupKey
		? vm.filtered.findIndex((g) => g.groupKey === selectedGroupKey)
		: vm.filtered.length > 0
			? 0
			: -1;
	const activeGroup = activeIdx >= 0 ? (vm.filtered[activeIdx] ?? null) : null;
	const activeLocalRepoPath = activeGroup ? vm.resolveLocalRepoPath(activeGroup) : null;
	const activePlanRootPath = activeGroup ? vm.resolveLocalPlanRoot(activeGroup) : null;
	const reviewActions = usePlanReviewLaunch(activeGroup, activePlanRootPath);
	const resetKey = `${vm.mode}|${vm.machineFilter}|${vm.statusFilter}|${vm.commitFilter}|${vm.openOnly}|${vm.needsReviewOnly}|${vm.hasOverlapOnly}|${vm.selectedTags.join(",")}|${vm.query}`;

	return (
		<>
			<WorkspaceFrame
				leftRailOpen={props.railOpen}
				inspectorOpen={props.inspectorOpen}
				leftRail={
					<PlansSliceRail
						mode={vm.mode}
						onChangeMode={vm.setMode}
						totalCount={vm.groupedBase.length}
						triageCount={vm.triageBase.length}
						openCount={vm.openCount}
						openOnly={vm.openOnly}
						onToggleOpenOnly={() => vm.setOpenOnly((prev) => !prev)}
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
						<h1 className="rt-display shrink-0 text-[28px] leading-none text-[var(--text)]">
							Plans
						</h1>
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
								placeholder="Search plan files, repos... (/)"
								className="rt-input w-full pr-3 pl-8"
							/>
						</div>
						<button type="button" onClick={() => setTaxonomyOpen(true)} className="rt-key px-2.5">
							<IconTags size={14} />
							Taxonomy
						</button>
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
							onClick={props.onToggleInspector}
							className={cn("rt-key px-2.5", props.inspectorOpen && "rt-key-active")}
						>
							{props.inspectorOpen ? (
								<IconLayoutSidebarRightCollapse size={15} />
							) : (
								<IconLayoutSidebarRightExpand size={15} />
							)}
							<span>Panel</span>
						</button>
						<button type="button" onClick={() => setPrepOpen(true)} className="rt-key-primary">
							<IconSparkles size={14} />
							Repo Prep
						</button>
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
						triageMode={vm.mode === "triage"}
						selectedKeys={vm.selectedKeys}
						activeGroupKey={activeGroup?.groupKey ?? null}
						resetKey={resetKey}
						resolveLocalRepoPath={vm.resolveLocalRepoPath}
						getOverlapForGroup={vm.getOverlapForGroup}
						onSelectRow={setSelectedGroupKey}
						onOpenRow={(groupKey) => {
							setSelectedGroupKey(groupKey);
							const target = vm.filtered.find((g) => g.groupKey === groupKey);
							if (target && vm.resolveLocalPlanRoot(target)) {
								setViewerOpen(true);
							}
						}}
						onToggleCheck={vm.toggleSelect}
					/>
				}
				floatingBar={
					vm.mode === "triage" &&
					vm.visibleWritableKeys.length > 0 && (
						<div className="rt-float-bar flex items-center justify-between gap-2 px-3 py-2 text-xs">
							<div className="flex items-center gap-2">
								<span className="font-semibold text-[var(--text)]">
									{vm.selectedKeys.size} selected
								</span>
								<button
									type="button"
									onClick={vm.toggleSelectAll}
									className="text-[var(--accent-ink)] hover:underline"
								>
									{vm.selectedKeys.size === vm.visibleWritableKeys.length
										? "Clear"
										: `Select all (${vm.visibleWritableKeys.length})`}
								</button>
							</div>
							<button
								type="button"
								disabled={vm.selectedKeys.size === 0}
								onClick={() => vm.requestBulkWrite("inferred")}
								className="rt-key-primary min-h-[28px]"
							>
								Apply Suggested Status
							</button>
						</div>
					)
				}
				inspector={
					<PlanInspector
						group={activeGroup}
						localRepoPath={activeLocalRepoPath}
						canOpenLocal={Boolean(activePlanRootPath)}
						reviewActions={reviewActions}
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
						onRequestWriteTags={vm.requestTagWrite}
						onClickTag={vm.toggleTagFilter}
						onOpenOverlap={setActiveOverlap}
					/>
				}
			/>

			<PlanViewerModal
				open={viewerOpen}
				group={activeGroup}
				planRootPath={activePlanRootPath}
				canWriteLocal={Boolean(activeLocalRepoPath && !activeGroup?.sourceWorktree)}
				reviewActions={reviewActions}
				onClose={() => setViewerOpen(false)}
				onRequestStatusUpdate={vm.requestSingleWrite}
			/>

			<PlanStatusConfirmModal
				items={vm.pendingWrites}
				busy={vm.writeBusy}
				error={vm.writeError}
				onConfirm={() => void vm.confirmPendingWrites()}
				onCancel={vm.cancelPendingWrites}
			/>
			<PrepModal
				open={prepOpen}
				repos={props.localSnapshot?.repos ?? []}
				workerConfigured={props.workerConfigured}
				onClose={() => setPrepOpen(false)}
				onRefreshLocalPlans={props.onRefreshLocalPlans}
			/>
			<TaxonomyModal
				open={taxonomyOpen}
				workerConfigured={props.workerConfigured}
				onClose={() => setTaxonomyOpen(false)}
				onUpdated={vm.loadPlans}
			/>
			<WriteTagsConfirmModal
				item={vm.pendingTagWrite}
				busy={vm.writeBusy}
				error={vm.writeError}
				onConfirm={(tags) => void vm.confirmPendingTagWrite(tags)}
				onCancel={vm.cancelPendingTagWrite}
			/>
			<OverlapClusterDrawer
				cluster={activeOverlap}
				resolveLocalRepoPath={vm.resolveLocalRepoPathByKey}
				onClose={() => setActiveOverlap(null)}
				onResolved={async () => {
					if (props.onRefreshLocalPlans) await props.onRefreshLocalPlans();
					await vm.loadPlans();
				}}
			/>
		</>
	);
}
