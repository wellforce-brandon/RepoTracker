import type { PlanReviewActions } from "@/hooks/usePlanReviewLaunch";
import type { usePlansView } from "@/hooks/usePlansView";
import type { RemotePlanFetchState } from "@/hooks/useRemotePlanFetch";
import type { GroupedPlanItem } from "@/types/plans";
import type { Snapshot } from "@/types/snapshot";
import type { OverlapCluster } from "@/types/tags";
import { OverlapClusterDrawer } from "./OverlapClusterDrawer";
import { PlanCleanupConfirmModal } from "./PlanCleanupConfirmModal";
import { PlanStatusConfirmModal } from "./PlanStatusConfirmModal";
import { PlanViewerModal } from "./PlanViewerModal";
import { PrepModal } from "./PrepModal";
import { TaxonomyModal } from "./TaxonomyModal";
import { WriteTagsConfirmModal } from "./WriteTagsConfirmModal";

interface PlansViewModalsProps {
	vm: ReturnType<typeof usePlansView>;
	localSnapshot: Snapshot | null;
	workerConfigured: boolean;
	activeGroup: GroupedPlanItem | null;
	activeLocalRepoPath: string | null;
	activePlanRootPath: string | null;
	reviewActions: PlanReviewActions;
	remoteFetch: RemotePlanFetchState;
	viewerOpen: boolean;
	prepOpen: boolean;
	taxonomyOpen: boolean;
	activeOverlap: OverlapCluster | null;
	onCloseViewer: () => void;
	onClosePrep: () => void;
	onCloseTaxonomy: () => void;
	onCloseOverlap: () => void;
	onRefreshLocalPlans?: () => Promise<void>;
}

export function PlansViewModals({
	vm,
	localSnapshot,
	workerConfigured,
	activeGroup,
	activeLocalRepoPath,
	activePlanRootPath,
	reviewActions,
	remoteFetch,
	viewerOpen,
	prepOpen,
	taxonomyOpen,
	activeOverlap,
	onCloseViewer,
	onClosePrep,
	onCloseTaxonomy,
	onCloseOverlap,
	onRefreshLocalPlans,
}: PlansViewModalsProps) {
	return (
		<>
			<PlanViewerModal
				open={viewerOpen}
				group={activeGroup}
				planRootPath={activePlanRootPath}
				canWriteLocal={Boolean(activeLocalRepoPath && !activeGroup?.sourceWorktree)}
				reviewActions={reviewActions}
				remoteFetch={remoteFetch}
				onClose={onCloseViewer}
				onRequestStatusUpdate={vm.requestSingleWrite}
				onRequestCleanup={vm.requestSingleCleanup}
			/>
			<PlanStatusConfirmModal
				items={vm.pendingWrites}
				busy={vm.writeBusy}
				error={vm.writeError}
				onConfirm={() => void vm.confirmPendingWrites()}
				onCancel={vm.cancelPendingWrites}
			/>
			<PlanCleanupConfirmModal
				pending={vm.pendingCleanup}
				busy={vm.writeBusy}
				error={vm.writeError}
				onConfirm={() => void vm.confirmPendingCleanup()}
				onSwitchMode={vm.switchPendingCleanupMode}
				onCancel={vm.cancelPendingCleanup}
			/>
			<PrepModal
				open={prepOpen}
				repos={localSnapshot?.repos ?? []}
				workerConfigured={workerConfigured}
				onClose={onClosePrep}
				onRefreshLocalPlans={onRefreshLocalPlans}
			/>
			<TaxonomyModal
				open={taxonomyOpen}
				workerConfigured={workerConfigured}
				onClose={onCloseTaxonomy}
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
				onClose={onCloseOverlap}
				onResolved={async () => {
					if (onRefreshLocalPlans) await onRefreshLocalPlans();
					await vm.loadPlans();
				}}
			/>
		</>
	);
}
