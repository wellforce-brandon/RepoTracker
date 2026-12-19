import { IconChecklist } from "@tabler/icons-react";
import { useState } from "react";
import { usePlansView } from "@/hooks/usePlansView";
import { cn } from "@/lib/cn";
import type { Snapshot } from "@/types/snapshot";
import type { OverlapCluster } from "@/types/tags";
import type { WorkerMachineSummary } from "@/types/worker";
import { OverlapClusterDrawer } from "./OverlapClusterDrawer";
import { PLANS_GRID_COLS, PlanRow } from "./PlanRow";
import { PlanStatusConfirmModal } from "./PlanStatusConfirmModal";
import { PlansTagFilterBar } from "./PlansTagFilterBar";
import { PlansToolbar } from "./PlansToolbar";
import { PrepModal } from "./PrepModal";
import { TaxonomyModal } from "./TaxonomyModal";
import { WriteTagsConfirmModal } from "./WriteTagsConfirmModal";

interface PlansViewProps {
	localSnapshot: Snapshot | null;
	localMachineId: string;
	machines: WorkerMachineSummary[];
	workerConfigured: boolean;
	onSelectPlanRepo: (machineId: string, repoKey: string) => void;
	onRefreshLocalPlans?: () => Promise<void>;
}

export function PlansView({
	localSnapshot,
	localMachineId,
	machines,
	workerConfigured,
	onSelectPlanRepo,
	onRefreshLocalPlans,
}: PlansViewProps) {
	const vm = usePlansView({
		localSnapshot,
		localMachineId,
		machines,
		workerConfigured,
		onRefreshLocalPlans,
	});
	const [prepOpen, setPrepOpen] = useState(false);
	const [taxonomyOpen, setTaxonomyOpen] = useState(false);
	const [activeOverlap, setActiveOverlap] = useState<OverlapCluster | null>(null);

	return (
		<div className="flex h-full flex-col gap-3 overflow-hidden">
			<PlansToolbar
				mode={vm.mode}
				onChangeMode={vm.setMode}
				totalCount={vm.groupedBase.length}
				triageCount={vm.triageBase.length}
				openCount={vm.openCount}
				workerConfigured={workerConfigured}
				machines={machines}
				machineFilter={vm.machineFilter}
				onChangeMachineFilter={vm.setMachineFilter}
				statusFilter={vm.statusFilter}
				onChangeStatusFilter={vm.setStatusFilter}
				commitFilter={vm.commitFilter}
				onChangeCommitFilter={vm.setCommitFilter}
				openOnly={vm.openOnly}
				onToggleOpenOnly={() => vm.setOpenOnly((prev) => !prev)}
				includeReference={vm.includeReference}
				onChangeIncludeReference={vm.setIncludeReference}
				query={vm.query}
				onChangeQuery={vm.setQuery}
				loading={vm.loading}
				onRefresh={() => void vm.loadPlans()}
				selectedCount={vm.selectedKeys.size}
				visibleWritableCount={vm.visibleWritableKeys.length}
				onToggleSelectAll={vm.toggleSelectAll}
				onRequestBulkWrite={vm.requestBulkWrite}
				onOpenPrep={() => setPrepOpen(true)}
			/>

			<PlansTagFilterBar
				availableTags={vm.availableTags}
				selectedTags={vm.selectedTags}
				onToggleTag={vm.toggleTagFilter}
				onClearTags={vm.clearTagFilters}
				needsReviewOnly={vm.needsReviewOnly}
				needsReviewCount={vm.needsReviewCount}
				onToggleNeedsReview={() => vm.setNeedsReviewOnly((prev) => !prev)}
				hasOverlapOnly={vm.hasOverlapOnly}
				overlapCount={vm.overlapCount}
				onToggleHasOverlap={() => vm.setHasOverlapOnly((prev) => !prev)}
				onOpenTaxonomy={() => setTaxonomyOpen(true)}
			/>

			{vm.error && (
				<div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
					{vm.error}
				</div>
			)}

			{vm.loading && vm.sourcePlans.length === 0 ? (
				<div className="py-12 text-center text-sm text-muted-foreground">Loading plans...</div>
			) : vm.filtered.length === 0 ? (
				<div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
					<IconChecklist size={32} className="opacity-50" />
					<p>No matching Markdown plan files found.</p>
				</div>
			) : (
				<div className="flex-1 overflow-auto rounded-lg border border-border bg-card">
					<div
						className={cn(
							"sticky top-0 z-10 hidden border-b border-border bg-card/95 px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground backdrop-blur",
							PLANS_GRID_COLS,
						)}
					>
						<span>Plan & Status</span>
						<span>Repository</span>
						<span>Machines</span>
						<span className="text-right">Tasks & Actions</span>
					</div>
					<div className="divide-y divide-border">
						{vm.filtered.map((group) => (
							<PlanRow
								key={group.groupKey}
								group={group}
								localRepoPath={vm.resolveLocalRepoPath(group)}
								triageMode={vm.mode === "triage"}
								selected={vm.selectedKeys.has(group.groupKey)}
								overlapCluster={vm.getOverlapForGroup(group)}
								onToggleSelect={vm.toggleSelect}
								onRequestStatusUpdate={vm.requestSingleWrite}
								onRequestWriteTags={vm.requestTagWrite}
								onClickTag={vm.toggleTagFilter}
								onOpenOverlap={setActiveOverlap}
								onSelectPlanRepo={onSelectPlanRepo}
							/>
						))}
					</div>
				</div>
			)}

			<PlanStatusConfirmModal
				items={vm.pendingWrites}
				busy={vm.writeBusy}
				error={vm.writeError}
				onConfirm={() => void vm.confirmPendingWrites()}
				onCancel={vm.cancelPendingWrites}
			/>

			<PrepModal
				open={prepOpen}
				repos={localSnapshot?.repos ?? []}
				workerConfigured={workerConfigured}
				onClose={() => setPrepOpen(false)}
				onRefreshLocalPlans={onRefreshLocalPlans}
			/>

			<TaxonomyModal
				open={taxonomyOpen}
				workerConfigured={workerConfigured}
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
					if (onRefreshLocalPlans) await onRefreshLocalPlans();
					await vm.loadPlans();
				}}
			/>
		</div>
	);
}
