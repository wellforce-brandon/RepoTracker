import { IconMaximize } from "@tabler/icons-react";
import { useState } from "react";
import { V2Modal } from "@/components/ui/V2Modal";
import { useExperienceMode } from "@/hooks/useExperienceMode";
import type { RepoRow } from "@/hooks/useRepos";
import { cn } from "@/lib/cn";
import { PullSafetyPanel } from "./PullSafetyPanel";
import { RepoBranchesSection } from "./RepoBranchesSection";
import { RepoHistoryChart } from "./RepoHistoryChart";
import { RepoInspectorInfoTab } from "./RepoInspectorInfoTab";
import { RepoNotesTagsSection } from "./RepoNotesTagsSection";
import { RepoStashesSection } from "./RepoStashesSection";
import { RepoWorktreesSection } from "./RepoWorktreesSection";

export type RepoInspectorTab = "info" | "pull" | "git" | "notes";
type GitSubTab = "worktrees" | "stashes" | "branches";

interface RepoInspectorTabsProps {
	tab: RepoInspectorTab;
	onChangeTab: (tab: RepoInspectorTab) => void;
	repo: RepoRow;
	machineId?: string;
	machineName?: string;
	machineOs?: string;
	workerConfigured: boolean;
	globalRedactSubjects: boolean;
	redactedRepos: string[];
	autoFetchRepos: string[];
	onToggleRedaction?: (repoKey: string, redacted: boolean) => Promise<void>;
	onToggleAutoFetch?: (repoKey: string, enabled: boolean) => Promise<void>;
	onReload?: () => Promise<void> | void;
	onPullBusyChange?: (label: string | null) => void;
	onJumpToPlans?: () => void;
}

export function RepoInspectorTabs(props: RepoInspectorTabsProps) {
	const { isEveryday } = useExperienceMode();
	const [gitSub, setGitSub] = useState<GitSubTab>("worktrees");
	const [expandModal, setExpandModal] = useState<"pull" | "git" | null>(null);
	const { repo } = props;
	const wtCount = repo.worktrees?.length ?? 0;
	const stashCount = repo.stashes?.length ?? 0;
	const branchCount = repo.branches?.length ?? 0;

	if (props.tab === "info") {
		return (
			<RepoInspectorInfoTab
				repo={repo}
				globalRedactSubjects={props.globalRedactSubjects}
				redactedRepos={props.redactedRepos}
				autoFetchRepos={props.autoFetchRepos}
				onToggleRedaction={props.onToggleRedaction}
				onToggleAutoFetch={props.onToggleAutoFetch}
				onSwitchTab={props.onChangeTab}
				onJumpToPlans={props.onJumpToPlans}
			/>
		);
	}

	if (props.tab === "pull") {
		return (
			<div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
				<div className="flex items-center justify-between">
					<span className="font-mono text-[10.5px] font-semibold uppercase text-[var(--text-3)]">
						{isEveryday ? "Update Safety" : "Pull Safety"}
					</span>
					<button
						type="button"
						onClick={() => setExpandModal("pull")}
						className="rt-key min-h-[24px] px-2 text-[11px]"
					>
						<IconMaximize size={12} />
						Expand
					</button>
				</div>
				<div className="min-h-0 flex-1 overflow-hidden">
					<PullSafetyPanel
						key={repo.localPath ?? repo.repoKey ?? String(repo.id)}
						repo={repo}
						machineId={props.machineId}
						machineName={props.machineName}
						machineOs={props.machineOs}
						workerConfigured={props.workerConfigured}
						onReload={props.onReload}
						onBusyChange={props.onPullBusyChange}
					/>
				</div>
				<V2Modal
					open={expandModal === "pull"}
					title={`${repo.name}: Pull Safety`}
					subtitle={repo.repoKey ?? undefined}
					maxWidthClass="max-w-2xl"
					onClose={() => setExpandModal(null)}
				>
					<PullSafetyPanel
						key={`modal-${repo.localPath ?? repo.repoKey ?? String(repo.id)}`}
						repo={repo}
						machineId={props.machineId}
						machineName={props.machineName}
						machineOs={props.machineOs}
						workerConfigured={props.workerConfigured}
						onReload={props.onReload}
						onBusyChange={props.onPullBusyChange}
					/>
				</V2Modal>
			</div>
		);
	}

	if (props.tab === "git") {
		return (
			<div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
				{isEveryday && (
					<div className="rounded-lg border border-[var(--line)] bg-[var(--well)] px-2.5 py-1.5 text-[11px] leading-relaxed text-[var(--text-2)]">
						Extra Folders (worktrees), Saved Edits (stashes), and Branches for this project.
					</div>
				)}
				<div className="flex items-center justify-between gap-2">
					<div className="rt-sunken grid flex-1 grid-cols-3 gap-0.5 p-0.5">
						{(
							[
								["worktrees", isEveryday ? `Folders (${wtCount})` : `WT (${wtCount})`],
								["stashes", isEveryday ? `Stashes (${stashCount})` : `Stash (${stashCount})`],
								["branches", isEveryday ? `Branches (${branchCount})` : `Br (${branchCount})`],
							] as const
						).map(([id, label]) => (
							<button
								key={id}
								type="button"
								aria-pressed={gitSub === id}
								onClick={() => setGitSub(id)}
								className={cn(
									"rounded-md py-1 font-mono text-[10.5px] font-semibold transition-colors",
									gitSub === id
										? "border border-[var(--accent-dim)] bg-[var(--raised)] text-[var(--accent-ink)]"
										: "border border-transparent text-[var(--text-3)] hover:text-[var(--text)]",
								)}
							>
								{label}
							</button>
						))}
					</div>
					<button
						type="button"
						onClick={() => setExpandModal("git")}
						className="rt-key min-h-[26px] shrink-0 px-2 text-[11px]"
						title="Expand full Git objects list"
					>
						<IconMaximize size={12} />
					</button>
				</div>
				<div className="min-h-0 flex-1 overflow-hidden">
					{gitSub === "worktrees" &&
						(wtCount > 0 ? (
							<RepoWorktreesSection
								worktrees={repo.worktrees ?? []}
								localPath={repo.localPath}
								isRemote={repo.isRemote}
								onReload={props.onReload}
							/>
						) : (
							<div className="rt-sunken p-4 text-center text-xs text-[var(--text-3)]">
								No worktrees recorded.
							</div>
						))}
					{gitSub === "stashes" &&
						(stashCount > 0 ? (
							<RepoStashesSection
								stashes={repo.stashes ?? []}
								localPath={repo.localPath}
								isRemote={repo.isRemote}
								onReload={props.onReload}
							/>
						) : (
							<div className="rt-sunken p-4 text-center text-xs text-[var(--text-3)]">
								No stashes saved.
							</div>
						))}
					{gitSub === "branches" &&
						(branchCount > 0 ? (
							<RepoBranchesSection
								branches={repo.branches ?? []}
								localPath={repo.localPath}
								isRemote={repo.isRemote}
								defaultBranch={repo.defaultBranch}
								currentBranch={repo.currentBranch}
								onReload={props.onReload}
							/>
						) : (
							<div className="rt-sunken p-4 text-center text-xs text-[var(--text-3)]">
								No local branches recorded.
							</div>
						))}
				</div>

				<V2Modal
					open={expandModal === "git"}
					title={`${repo.name}: Git Objects`}
					subtitle={`${wtCount} worktrees, ${stashCount} stashes, ${branchCount} branches`}
					maxWidthClass="max-w-2xl"
					onClose={() => setExpandModal(null)}
				>
					<div className="space-y-5">
						{wtCount > 0 && (
							<RepoWorktreesSection
								worktrees={repo.worktrees ?? []}
								localPath={repo.localPath}
								isRemote={repo.isRemote}
								onReload={props.onReload}
							/>
						)}
						{stashCount > 0 && (
							<RepoStashesSection
								stashes={repo.stashes ?? []}
								localPath={repo.localPath}
								isRemote={repo.isRemote}
								onReload={props.onReload}
							/>
						)}
						{branchCount > 0 && (
							<RepoBranchesSection
								branches={repo.branches ?? []}
								localPath={repo.localPath}
								isRemote={repo.isRemote}
								defaultBranch={repo.defaultBranch}
								currentBranch={repo.currentBranch}
								onReload={props.onReload}
							/>
						)}
					</div>
				</V2Modal>
			</div>
		);
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
			{props.workerConfigured && repo.repoKey && (
				<RepoHistoryChart repoKey={repo.repoKey} machineId={props.machineId} />
			)}
			<div className="min-h-0 flex-1 space-y-3 overflow-hidden">
				<RepoNotesTagsSection repo={repo} onReload={props.onReload} />
			</div>
		</div>
	);
}
