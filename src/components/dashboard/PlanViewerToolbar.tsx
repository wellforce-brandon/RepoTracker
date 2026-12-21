import {
	IconCheck,
	IconCode,
	IconCopy,
	IconExternalLink,
	IconFileText,
	IconLayoutDashboard,
	IconLoader2,
	IconRefresh,
	IconTerminal2,
} from "@tabler/icons-react";
import type { PlanReviewActions } from "@/hooks/usePlanReviewLaunch";
import { cn } from "@/lib/cn";
import type { PlanViewerMode } from "@/lib/plan-visual-model";

interface PlanViewerToolbarProps {
	viewMode: PlanViewerMode;
	isRemoteMode: boolean;
	planRootPath: string | null;
	loading: boolean;
	copiedPath: boolean;
	reviewActions: PlanReviewActions;
	onChangeViewMode: (next: PlanViewerMode) => void;
	onReload: () => void;
	onCopyPath: () => void;
}

const VIEW_MODES: Array<{
	id: PlanViewerMode;
	label: string;
	title: string;
	icon: typeof IconFileText;
}> = [
	{ id: "rendered", label: "Rendered", title: "Read formatted plan document", icon: IconFileText },
	{
		id: "visual",
		label: "Visual",
		title: "View phases as Timeline, Pipeline, Board, or Focus",
		icon: IconLayoutDashboard,
	},
	{
		id: "raw",
		label: "Raw",
		title: "Read-only raw Markdown source text",
		icon: IconCode,
	},
];

export function PlanViewerToolbar({
	viewMode,
	isRemoteMode,
	planRootPath,
	loading,
	copiedPath,
	reviewActions,
	onChangeViewMode,
	onReload,
	onCopyPath,
}: PlanViewerToolbarProps) {
	return (
		<div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
			<div
				className="rt-sunken inline-flex items-center gap-0.5 p-0.5"
				role="tablist"
				aria-label="Plan view mode"
			>
				{VIEW_MODES.map((mode) => {
					const Icon = mode.icon;
					const active = viewMode === mode.id;
					return (
						<button
							key={mode.id}
							type="button"
							role="tab"
							aria-selected={active}
							title={mode.title}
							onClick={() => onChangeViewMode(mode.id)}
							className={cn(
								"inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition-colors",
								active
									? "border border-[var(--accent-dim)] bg-[var(--raised)] text-[var(--accent-ink)]"
									: "border border-transparent text-[var(--text-3)] hover:text-[var(--text)]",
							)}
						>
							<Icon size={13} />
							{mode.label}
						</button>
					);
				})}
			</div>

			<div className="flex flex-wrap items-center gap-1.5">
				{!isRemoteMode && (
					<button
						type="button"
						onClick={onReload}
						disabled={loading}
						title="Reload plan from disk"
						className="rt-key min-h-[28px] px-2 text-xs"
					>
						<IconRefresh size={13} className={loading ? "animate-spin" : ""} />
					</button>
				)}
				<button
					type="button"
					onClick={onCopyPath}
					title={isRemoteMode ? "Copy plan path" : "Copy full file path"}
					className="rt-key min-h-[28px] px-2.5 text-xs"
				>
					{copiedPath ? <IconCheck size={13} /> : <IconCopy size={13} />}
					{copiedPath ? "Copied" : "Copy Path"}
				</button>
				{!isRemoteMode && (
					<>
						<button
							type="button"
							disabled={!planRootPath || reviewActions.openingApp}
							onClick={() => void reviewActions.openInDefaultApp()}
							className="rt-key min-h-[28px] px-2.5 text-xs"
						>
							{reviewActions.openingApp ? (
								<IconLoader2 size={13} className="animate-spin" />
							) : (
								<IconExternalLink size={13} />
							)}
							Open in App
						</button>
						<button
							type="button"
							disabled={!planRootPath || reviewActions.launchingT3}
							title="Opens a new T3 Code review thread for this local project"
							onClick={() => void reviewActions.reviewInT3()}
							className="rt-key-primary min-h-[28px] px-2.5 text-xs"
						>
							{reviewActions.launchingT3 ? (
								<IconLoader2 size={13} className="animate-spin" />
							) : (
								<IconTerminal2 size={13} />
							)}
							{reviewActions.launchingT3 ? "Launching..." : "Review in T3 Code"}
						</button>
					</>
				)}
			</div>
		</div>
	);
}
