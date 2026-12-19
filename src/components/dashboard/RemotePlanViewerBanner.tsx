import {
	IconDownload,
	IconExternalLink,
	IconFolder,
	IconInfoCircle,
	IconLoader2,
	IconRefresh,
	IconServer,
} from "@tabler/icons-react";
import type { RemotePlanFetchState } from "@/hooks/useRemotePlanFetch";
import { formatCacheAge } from "@/types/worker";

interface RemotePlanViewerBannerProps {
	remoteFetch: RemotePlanFetchState;
}

export function RemotePlanViewerBanner({ remoteFetch }: RemotePlanViewerBannerProps) {
	const copy = remoteFetch.viewerCopy;
	if (!copy) return null;

	const sourceLabel =
		copy.meta.source_kind === "github_api"
			? `GitHub (${copy.meta.machine_name})`
			: copy.meta.machine_name;
	const fetchedAgo = formatCacheAge(copy.meta.fetched_at);

	return (
		<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--well)] px-3 py-2 text-xs">
			<div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[var(--text-2)]">
				<IconInfoCircle size={14} className="shrink-0 text-[var(--accent-ink)]" />
				<span>
					Read-only copy from <strong className="text-[var(--text)]">{sourceLabel}</strong> ·
					fetched {fetchedAgo}
				</span>
				{remoteFetch.isStale && (
					<span className="rounded border border-[var(--warning)]/40 bg-[var(--warning)]/12 px-1.5 py-0.5 text-[10px] font-medium text-[var(--warning)]">
						Newer on remote
					</span>
				)}
			</div>

			<div className="flex flex-wrap items-center gap-1.5">
				{!remoteFetch.isSavedLocally ? (
					<button
						type="button"
						disabled={remoteFetch.busy}
						onClick={() => void remoteFetch.saveLocally()}
						className="rt-key min-h-[26px] px-2 text-xs"
					>
						{remoteFetch.busyAction === "save" ? (
							<IconLoader2 size={12} className="animate-spin" />
						) : (
							<IconDownload size={12} />
						)}
						Save Locally
					</button>
				) : (
					<>
						<button
							type="button"
							disabled={remoteFetch.openingApp}
							onClick={() => void remoteFetch.openSavedInApp()}
							className="rt-key min-h-[26px] px-2 text-xs"
						>
							{remoteFetch.openingApp ? (
								<IconLoader2 size={12} className="animate-spin" />
							) : (
								<IconExternalLink size={12} />
							)}
							Open in App
						</button>
						<button
							type="button"
							disabled={remoteFetch.revealingFolder}
							onClick={() => void remoteFetch.revealInFolder()}
							className="rt-key min-h-[26px] px-2 text-xs"
						>
							<IconFolder size={12} />
							Folder
						</button>
					</>
				)}

				<button
					type="button"
					disabled={remoteFetch.busy}
					onClick={() => void remoteFetch.refreshCopy()}
					className="rt-key min-h-[26px] px-2 text-xs"
				>
					<IconRefresh
						size={12}
						className={remoteFetch.busyAction === "refresh" ? "animate-spin" : ""}
					/>
					Refresh from Remote
				</button>

				{remoteFetch.canUseGitHubFastPath && (
					<button
						type="button"
						disabled={remoteFetch.busy}
						onClick={() => void remoteFetch.refreshCopy({ forceRemoteHost: true })}
						title={`Fetch the live working-tree copy directly from ${remoteFetch.selectedMachineName}`}
						className="rt-key min-h-[26px] px-2 text-xs"
					>
						<IconServer size={12} />
						Live from {remoteFetch.selectedMachineName}
					</button>
				)}
			</div>
		</div>
	);
}
