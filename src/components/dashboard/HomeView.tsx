import {
	IconChecklist,
	IconFolder,
	IconRadar,
	IconRefresh,
	IconShieldCheck,
} from "@tabler/icons-react";
import { ViewIntroHeader } from "@/components/ui/ViewIntroHeader";
import { useExperienceMode } from "@/hooks/useExperienceMode";
import { getWorkspaceCopy } from "@/lib/ui-copy";
import type { PullReviewSummaryCounts } from "@/types/pull-review";
import type { WorkerMachineSummary } from "@/types/worker";
import { HomeComputersStrip } from "./HomeComputersStrip";
import { HomeGuideCard } from "./HomeGuideCard";
import { type HomeSummaryBadge, HomeSummaryCard } from "./HomeSummaryCard";
import type { DashboardView } from "./WorkspaceTopbar";

export interface HomeViewProps {
	localLabel: string;
	localRepoCount: number;
	localDirtyCount: number;
	pullCounts: PullReviewSummaryCounts;
	openPlansCount: number;
	needsCheckPlansCount: number;
	attentionActiveCount: number;
	attentionHighCount: number;
	workerConfigured: boolean;
	workerMachines: WorkerMachineSummary[];
	localMachineId: string;
	onChangeView: (view: DashboardView) => void;
	onRescan: () => void;
}

export function HomeView({
	localLabel,
	localRepoCount,
	localDirtyCount,
	pullCounts,
	openPlansCount,
	needsCheckPlansCount,
	attentionActiveCount,
	attentionHighCount,
	workerConfigured,
	workerMachines,
	localMachineId,
	onChangeView,
	onRescan,
}: HomeViewProps) {
	const { mode, isEveryday } = useExperienceMode();
	const copy = getWorkspaceCopy("home", mode);

	const needsCareCount = pullCounts.needsStash + pullCounts.blocked + pullCounts.divergedOrBranch;
	const updateBadges: HomeSummaryBadge[] = [];
	if (pullCounts.safeFastForward > 0) {
		updateBadges.push({
			label: `${pullCounts.safeFastForward} safe to update`,
			tone: "ok",
		});
	}
	if (needsCareCount > 0) {
		updateBadges.push({
			label: `${needsCareCount} need a quick look`,
			tone: "warn",
		});
	}

	const planBadges: HomeSummaryBadge[] = [];
	if (openPlansCount > 0) {
		planBadges.push({
			label: `${openPlansCount} active`,
			tone: "info",
		});
	}
	if (needsCheckPlansCount > 0) {
		planBadges.push({
			label: `${needsCheckPlansCount} need a check`,
			tone: "warn",
		});
	}

	const attentionBadges: HomeSummaryBadge[] = [];
	if (attentionHighCount > 0) {
		attentionBadges.push({
			label: `${attentionHighCount} high priority`,
			tone: "warn",
		});
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col overflow-hidden">
			<ViewIntroHeader
				title={copy.title}
				subtitle={copy.subtitle}
				helpTitle={copy.helpTitle}
				helpBody={copy.helpBody}
				helpBullets={copy.helpBullets}
				actions={
					<>
						<button type="button" onClick={onRescan} className="rt-key min-h-[30px] px-2.5 text-xs">
							<IconRefresh size={14} />
							<span>Check for Updates</span>
						</button>
						<button
							type="button"
							onClick={() => onChangeView("dashboard")}
							className="rt-key min-h-[30px] px-2.5 text-xs"
						>
							<IconFolder size={14} />
							<span>
								{isEveryday ? "Browse Projects" : "Open Repos"} ({localRepoCount})
							</span>
						</button>
					</>
				}
			/>

			<div className="min-h-0 flex-1 overflow-y-auto p-4">
				<div className="mx-auto flex max-w-6xl flex-col gap-4">
					<div className="grid grid-cols-1 gap-3 md:grid-cols-3">
						<HomeSummaryCard
							title={isEveryday ? "Project Updates" : "Pull Review"}
							icon={IconShieldCheck}
							statusLabel={pullCounts.total === 0 ? "Up to date" : `${pullCounts.total} ready`}
							statusTone={pullCounts.total === 0 ? "ok" : "warn"}
							headline={
								pullCounts.total === 0
									? "All projects are up to date"
									: `${pullCounts.total} ${pullCounts.total === 1 ? "project has" : "projects have"} updates`
							}
							description={
								pullCounts.total === 0
									? "Every tracked project matches its latest online version. Nothing needs downloading right now."
									: "RepoTracker checked each project for local edits so you can download safe updates with confidence."
							}
							badges={updateBadges}
							primaryActionLabel={isEveryday ? "Review Updates" : "Open Pull Review"}
							onPrimaryAction={() => onChangeView("pull-review")}
						/>

						<HomeSummaryCard
							title="Project Plans"
							icon={IconChecklist}
							statusLabel={
								openPlansCount === 0
									? "All clear"
									: needsCheckPlansCount > 0
										? `${needsCheckPlansCount} to check`
										: `${openPlansCount} active`
							}
							statusTone={needsCheckPlansCount > 0 ? "warn" : openPlansCount > 0 ? "info" : "ok"}
							headline={
								openPlansCount === 0
									? "No open plans right now"
									: `${openPlansCount} active ${openPlansCount === 1 ? "plan" : "plans"}`
							}
							description={
								needsCheckPlansCount > 0
									? `${needsCheckPlansCount} ${needsCheckPlansCount === 1 ? "plan may be" : "plans may be"} finished, stale, or missing labels.`
									: "Track Markdown task checklists and roadmaps across your project folders."
							}
							badges={planBadges}
							primaryActionLabel="Open Plans"
							onPrimaryAction={() => onChangeView("plans")}
						/>

						<HomeSummaryCard
							title={isEveryday ? "Needs Attention" : "Radar"}
							icon={IconRadar}
							statusLabel={
								attentionActiveCount === 0 ? "All clear" : `${attentionActiveCount} waiting`
							}
							statusTone={attentionActiveCount === 0 ? "ok" : "warn"}
							headline={
								attentionActiveCount === 0
									? workerConfigured
										? "Nothing needs attention"
										: "Single-computer mode"
									: `${attentionActiveCount} ${attentionActiveCount === 1 ? "item needs" : "items need"} a look`
							}
							description={
								attentionActiveCount === 0 && !workerConfigured
									? "Connect multi-computer sync in Settings to spot unpushed work, waiting pull requests, and stale computers automatically."
									: attentionActiveCount === 0
										? "No unpushed work, waiting pull requests, or stale computers detected."
										: "Review reminders like work not backed up, waiting pull requests, or unsaved edits on main."
							}
							badges={attentionBadges}
							primaryActionLabel={isEveryday ? "Review Attention" : "Open Radar"}
							onPrimaryAction={() => onChangeView("radar")}
							secondaryActionLabel={!workerConfigured ? "Setup Sync" : undefined}
							onSecondaryAction={!workerConfigured ? () => onChangeView("settings") : undefined}
						/>
					</div>

					<HomeComputersStrip
						localLabel={localLabel}
						localRepoCount={localRepoCount}
						localDirtyCount={localDirtyCount}
						workerConfigured={workerConfigured}
						workerMachines={workerMachines}
						localMachineId={localMachineId}
						onChangeView={onChangeView}
					/>

					<HomeGuideCard />
				</div>
			</div>
		</div>
	);
}
