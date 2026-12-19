import {
	IconCopy,
	IconExternalLink,
	IconFileText,
	IconLoader2,
	IconTerminal2,
} from "@tabler/icons-react";
import type { PlanReviewActions } from "@/hooks/usePlanReviewLaunch";
import type { RemotePlanFetchState } from "@/hooks/useRemotePlanFetch";
import { cn } from "@/lib/cn";
import { openT3Link } from "@/lib/tauri-t3";
import { RemotePlanActionBar } from "./RemotePlanActionBar";

interface PlanReviewActionBarProps {
	canOpenLocal: boolean;
	reviewActions: PlanReviewActions;
	remoteFetch?: RemotePlanFetchState;
	onOpenViewer: () => void;
}

export function PlanReviewActionBar({
	canOpenLocal,
	reviewActions,
	remoteFetch,
	onOpenViewer,
}: PlanReviewActionBarProps) {
	if (!canOpenLocal) {
		if (remoteFetch) {
			return <RemotePlanActionBar remoteFetch={remoteFetch} />;
		}
		return (
			<div className="rt-sunken px-2.5 py-1.5 text-center text-[11px] text-[var(--text-3)]">
				Clone locally to view, open in default app, or review in T3 Code.
			</div>
		);
	}

	return (
		<>
			<div className="grid grid-cols-2 gap-1.5">
				<button
					type="button"
					onClick={onOpenViewer}
					className="rt-key-primary min-h-[30px] justify-center text-xs"
				>
					<IconFileText size={13} />
					View Plan
				</button>
				<button
					type="button"
					disabled={reviewActions.openingApp}
					onClick={() => void reviewActions.openInDefaultApp()}
					title="Open Markdown file in default OS app (e.g. Typora)"
					className="rt-key min-h-[30px] justify-center text-xs"
				>
					{reviewActions.openingApp ? (
						<IconLoader2 size={13} className="animate-spin" />
					) : (
						<IconExternalLink size={13} />
					)}
					Open in App
				</button>
			</div>
			<button
				type="button"
				disabled={reviewActions.launchingT3}
				onClick={() => void reviewActions.reviewInT3()}
				title="Launch a T3 Code thread to audit this plan against the codebase"
				className="rt-key min-h-[30px] w-full justify-center border-[var(--success)]/45 text-xs text-[var(--success)] hover:border-[var(--success)]"
			>
				{reviewActions.launchingT3 ? (
					<IconLoader2 size={13} className="animate-spin" />
				) : (
					<IconTerminal2 size={13} />
				)}
				{reviewActions.launchingT3 ? "Launching T3..." : "Review in T3 Code"}
			</button>
			{(reviewActions.notice || reviewActions.error) && (
				<div
					className={cn(
						"flex flex-wrap items-center justify-between gap-1.5 rounded-md border px-2 py-1 text-[11px]",
						reviewActions.error
							? "border-[var(--danger)]/40 bg-[var(--danger)]/10 text-[var(--danger)]"
							: "border-[var(--success)]/40 bg-[var(--success)]/10 text-[var(--success)]",
					)}
				>
					<span className="min-w-0 flex-1 truncate">
						{reviewActions.error ?? reviewActions.notice}
					</span>
					{reviewActions.threadLink && (
						<button
							type="button"
							onClick={() => void openT3Link(reviewActions.threadLink ?? "")}
							className="inline-flex shrink-0 items-center gap-1 font-medium text-[var(--accent-ink)] hover:underline"
						>
							<IconExternalLink size={11} />
							Open
						</button>
					)}
					{reviewActions.error && (
						<button
							type="button"
							onClick={() => void reviewActions.copyReviewPrompt()}
							className="inline-flex shrink-0 items-center gap-1 font-medium text-[var(--text)] hover:underline"
						>
							<IconCopy size={11} />
							{reviewActions.copiedPrompt ? "Copied" : "Copy prompt"}
						</button>
					)}
				</div>
			)}
		</>
	);
}
