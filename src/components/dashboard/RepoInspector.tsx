import { IconChevronLeft, IconChevronRight, IconX } from "@tabler/icons-react";
import { useState } from "react";
import { useExperienceMode } from "@/hooks/useExperienceMode";
import { usePinnedRepos } from "@/hooks/usePinnedRepos";
import type { RepoRow } from "@/hooks/useRepos";
import { cn } from "@/lib/cn";
import { PinRepoButton } from "./PinRepoButton";
import { type RepoInspectorTab, RepoInspectorTabs } from "./RepoInspectorTabs";

const EMPTY_STRING_LIST: string[] = [];

interface RepoInspectorProps {
	repo: RepoRow | null;
	machineId?: string;
	machineName?: string;
	machineOs?: string;
	positionLabel?: string;
	onPrev?: () => void;
	onNext?: () => void;
	workerConfigured?: boolean;
	globalRedactSubjects?: boolean;
	redactedRepos?: string[];
	autoFetchRepos?: string[];
	onToggleRedaction?: (repoKey: string, redacted: boolean) => Promise<void>;
	onToggleAutoFetch?: (repoKey: string, enabled: boolean) => Promise<void>;
	onClose: () => void;
	onReload?: () => Promise<void> | void;
	onPullBusyChange?: (label: string | null) => void;
	onJumpToPlans?: () => void;
}

export function RepoInspector({
	repo,
	machineId,
	machineName,
	machineOs,
	positionLabel,
	onPrev,
	onNext,
	workerConfigured = false,
	globalRedactSubjects = false,
	redactedRepos = EMPTY_STRING_LIST,
	autoFetchRepos = EMPTY_STRING_LIST,
	onToggleRedaction,
	onToggleAutoFetch,
	onClose,
	onReload,
	onPullBusyChange,
	onJumpToPlans,
}: RepoInspectorProps) {
	const { isEveryday } = useExperienceMode();
	const [tab, setTab] = useState<RepoInspectorTab>("info");
	const { isRepoPinned, toggleRepoPin } = usePinnedRepos();

	if (!repo) {
		return (
			<div className="flex h-full flex-col items-center justify-center gap-2 text-center text-xs text-[var(--text-3)]">
				<p className="rt-display text-2xl text-[var(--text-2)]">
					{isEveryday ? "Project Details" : "Inspector"}
				</p>
				<p>
					{isEveryday
						? "Select a project row to inspect its status, updates, git details, and notes."
						: "Select a repository row to inspect status, pull safety, git objects, and notes."}
				</p>
			</div>
		);
	}

	return (
		<div className="flex h-full min-h-0 flex-col gap-2.5 overflow-hidden">
			<div className="flex shrink-0 items-center justify-between gap-2">
				<div className="flex items-center gap-1">
					<button
						type="button"
						aria-label="Previous repository"
						disabled={!onPrev}
						onClick={onPrev}
						className="rt-key min-h-[26px] px-1.5"
					>
						<IconChevronLeft size={14} />
					</button>
					<button
						type="button"
						aria-label="Next repository"
						disabled={!onNext}
						onClick={onNext}
						className="rt-key min-h-[26px] px-1.5"
					>
						<IconChevronRight size={14} />
					</button>
				</div>
				{positionLabel && (
					<span className="font-mono text-[11px] text-[var(--text-3)]">{positionLabel}</span>
				)}
				<div className="flex items-center gap-1">
					<PinRepoButton
						pinned={isRepoPinned(repo)}
						repoName={repo.name}
						size={16}
						onToggle={() => toggleRepoPin(repo)}
					/>
					<button
						type="button"
						aria-label="Close inspector"
						title="Toggle panel (P)"
						onClick={onClose}
						className="rt-key min-h-[26px] px-1.5"
					>
						<IconX size={14} />
					</button>
				</div>
			</div>

			<div className="shrink-0">
				<h2 className="rt-display truncate text-[28px] leading-tight text-[var(--text)]">
					{repo.name}
				</h2>
				<div className="flex items-center gap-2 truncate font-mono text-[11px] text-[var(--text-3)]">
					<span className="truncate">{repo.repoKey ?? repo.localPath ?? "Local repository"}</span>
					{machineName && (
						<span className="shrink-0 rounded border border-[var(--line)] bg-[var(--well)] px-1.5 py-0.5 text-[10px] text-[var(--text-2)]">
							{machineName}
						</span>
					)}
				</div>
			</div>

			<div className="rt-sunken grid shrink-0 grid-cols-4 gap-0.5 p-0.5" role="tablist">
				{(
					[
						["info", isEveryday ? "Overview" : "Info"],
						["pull", isEveryday ? "Updates" : "Pull"],
						["git", isEveryday ? "Git Details" : "Git"],
						["notes", "Notes"],
					] as const
				).map(([id, label]) => (
					<button
						key={id}
						type="button"
						role="tab"
						aria-selected={tab === id}
						onClick={() => setTab(id)}
						className={cn(
							"rounded-md py-1.5 text-xs font-semibold transition-colors",
							tab === id
								? "border border-[var(--accent-dim)] bg-[var(--raised)] text-[var(--accent-ink)]"
								: "border border-transparent text-[var(--text-3)] hover:text-[var(--text)]",
						)}
					>
						{label}
					</button>
				))}
			</div>

			<RepoInspectorTabs
				tab={tab}
				onChangeTab={setTab}
				repo={repo}
				machineId={machineId}
				machineName={machineName}
				machineOs={machineOs}
				workerConfigured={workerConfigured}
				globalRedactSubjects={globalRedactSubjects}
				redactedRepos={redactedRepos}
				autoFetchRepos={autoFetchRepos}
				onToggleRedaction={onToggleRedaction}
				onToggleAutoFetch={onToggleAutoFetch}
				onReload={onReload}
				onPullBusyChange={onPullBusyChange}
				onJumpToPlans={onJumpToPlans}
			/>
		</div>
	);
}
