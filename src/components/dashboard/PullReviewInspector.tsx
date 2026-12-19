import { IconChevronLeft, IconChevronRight, IconExternalLink, IconX } from "@tabler/icons-react";
import type { RepoRow } from "@/hooks/useRepos";
import type { QueueRemoteT3HandoffArgs } from "@/hooks/useT3HandoffLaunch";
import type { PullReviewItem } from "@/types/pull-review";
import { getVerdictMeta } from "@/types/pull-safety";
import { PullHandoffBar } from "./PullHandoffBar";
import { PullSafetyPanel } from "./PullSafetyPanel";

interface PullReviewInspectorProps {
	item: PullReviewItem | null;
	positionLabel?: string;
	canQueueRemote: boolean;
	workerConfigured: boolean;
	onPrev?: () => void;
	onNext?: () => void;
	onClose: () => void;
	onInspectRepo: (repo: RepoRow, machineId: string) => void;
	onReload?: () => Promise<void> | void;
	onBusyChange?: (label: string | null) => void;
	onQueueRemoteT3Handoff?: (args: QueueRemoteT3HandoffArgs) => Promise<unknown>;
}

export function PullReviewInspector({
	item,
	positionLabel,
	canQueueRemote,
	workerConfigured,
	onPrev,
	onNext,
	onClose,
	onInspectRepo,
	onReload,
	onBusyChange,
	onQueueRemoteT3Handoff,
}: PullReviewInspectorProps) {
	if (!item) {
		return (
			<div className="flex h-full flex-col items-center justify-center gap-2 text-center text-xs text-[var(--text-3)]">
				<p className="rt-display text-2xl text-[var(--text-2)]">Pull Review</p>
				<p>Select a behind repository to review incoming changes and fast-forward safety.</p>
			</div>
		);
	}

	const meta = getVerdictMeta(item.verdict);
	const toneColor =
		meta.tone === "success"
			? "var(--success)"
			: meta.tone === "warning"
				? "var(--warning)"
				: meta.tone === "destructive"
					? "var(--danger)"
					: "var(--text-3)";

	return (
		<div className="flex h-full min-h-0 flex-col gap-2.5 overflow-hidden">
			<div className="flex shrink-0 items-center justify-between gap-2">
				<div className="flex items-center gap-1">
					<button
						type="button"
						aria-label="Previous pull item"
						disabled={!onPrev}
						onClick={onPrev}
						className="rt-key min-h-[26px] px-1.5"
					>
						<IconChevronLeft size={14} />
					</button>
					<button
						type="button"
						aria-label="Next pull item"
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
				<button
					type="button"
					aria-label="Close inspector"
					onClick={onClose}
					className="rt-key min-h-[26px] px-1.5"
				>
					<IconX size={14} />
				</button>
			</div>

			<div className="shrink-0">
				<h2 className="rt-display truncate text-[26px] leading-tight text-[var(--text)]">
					{item.repo.name}
				</h2>
				<div className="flex items-center gap-2 font-mono text-[11px] text-[var(--text-3)]">
					<span>{item.machineName}</span>
					<span>·</span>
					<span>{item.repo.currentBranch ?? "HEAD"}</span>
					<span style={{ color: toneColor }}>-{item.behindCount} behind</span>
					{item.aheadCount > 0 && (
						<span className="text-[var(--info)]">+{item.aheadCount} ahead</span>
					)}
				</div>
			</div>

			<div
				className="shrink-0 rounded-lg border px-3 py-2 text-xs"
				style={{
					borderColor: toneColor,
					background: "var(--well)",
				}}
			>
				<div className="font-semibold" style={{ color: toneColor }}>
					{meta.label}
				</div>
				<p className="mt-0.5 text-[11.5px] text-[var(--text-2)]">{item.reason}</p>
			</div>

			<div className="min-h-0 flex-1 overflow-hidden">
				<PullSafetyPanel
					key={`${item.machineId}:${item.repo.localPath ?? item.repo.repoKey ?? item.repo.id}`}
					repo={item.repo}
					machineId={item.machineId}
					machineName={item.machineName}
					workerConfigured={workerConfigured}
					onReload={onReload}
					onBusyChange={onBusyChange}
				/>
			</div>

			<div className="shrink-0 space-y-2 border-t border-[var(--line)] pt-2">
				<PullHandoffBar
					repo={item.repo}
					machineId={item.machineId}
					machineName={item.machineName}
					compact
					onQueueRemoteT3Handoff={canQueueRemote ? onQueueRemoteT3Handoff : undefined}
				/>
				<button
					type="button"
					onClick={() => onInspectRepo(item.repo, item.machineId)}
					className="rt-key w-full justify-center"
				>
					<IconExternalLink size={14} />
					Open in Repos
				</button>
			</div>
		</div>
	);
}
