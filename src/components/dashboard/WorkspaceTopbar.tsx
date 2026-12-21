import {
	IconChecklist,
	IconGitBranch,
	IconHome,
	IconKeyboard,
	IconLayoutSidebarLeftCollapse,
	IconLayoutSidebarLeftExpand,
	IconLoader2,
	IconRadar,
	IconServer,
	IconSettings,
	IconShieldCheck,
	IconSparkles,
	IconTerminal2,
} from "@tabler/icons-react";
import { useExperienceMode } from "@/hooks/useExperienceMode";
import { cn } from "@/lib/cn";
import { getChromeCopy, getWorkspaceCopy } from "@/lib/ui-copy";

export type DashboardView =
	| "home"
	| "dashboard"
	| "pull-review"
	| "plans"
	| "radar"
	| "machines"
	| "settings";

interface WorkspaceTopbarProps {
	view: DashboardView;
	onChangeView: (view: DashboardView) => void;
	repoCount: number;
	pullReviewCount: number;
	openPlansCount: number;
	attentionCount: number;
	machineCount: number;
	updateAvailable: boolean;
	pendingRestartVersion?: string | null;
	onOpenRestartPrompt?: () => void;
	railOpen: boolean;
	onToggleRail: () => void;
	onOpenShortcuts: () => void;
	activityLabel: string | null;
}

export function WorkspaceTopbar({
	view,
	onChangeView,
	repoCount,
	pullReviewCount,
	openPlansCount,
	attentionCount,
	machineCount,
	updateAvailable,
	pendingRestartVersion,
	onOpenRestartPrompt,
	railOpen,
	onToggleRail,
	onOpenShortcuts,
	activityLabel,
}: WorkspaceTopbarProps) {
	const { mode, toggleMode } = useExperienceMode();
	const chrome = getChromeCopy(mode);

	const tabs: Array<{
		id: Exclude<DashboardView, "settings">;
		label: string;
		count: number;
		tone: "neutral" | "warn";
		icon: typeof IconGitBranch;
	}> = [
		{
			id: "home",
			label: getWorkspaceCopy("home", mode).tabLabel,
			count: 0,
			tone: "neutral",
			icon: IconHome,
		},
		{
			id: "dashboard",
			label: getWorkspaceCopy("dashboard", mode).tabLabel,
			count: repoCount,
			tone: "neutral",
			icon: IconGitBranch,
		},
		{
			id: "pull-review",
			label: getWorkspaceCopy("pull-review", mode).tabLabel,
			count: pullReviewCount,
			tone: pullReviewCount > 0 ? "warn" : "neutral",
			icon: IconShieldCheck,
		},
		{
			id: "plans",
			label: getWorkspaceCopy("plans", mode).tabLabel,
			count: openPlansCount,
			tone: "neutral",
			icon: IconChecklist,
		},
		{
			id: "radar",
			label: getWorkspaceCopy("radar", mode).tabLabel,
			count: attentionCount,
			tone: attentionCount > 0 ? "warn" : "neutral",
			icon: IconRadar,
		},
		{
			id: "machines",
			label: getWorkspaceCopy("machines", mode).tabLabel,
			count: machineCount,
			tone: "neutral",
			icon: IconServer,
		},
	];

	const showRailToggle = view !== "machines" && view !== "home";

	return (
		<header
			className="flex h-12 shrink-0 items-center gap-3 border-b-2 px-3"
			style={{
				background: "var(--panel)",
				borderBottomColor: "var(--accent-dim)",
			}}
		>
			<div className="flex shrink-0 items-center gap-2 pr-1">
				<span
					className="grid h-7 w-7 place-items-center rounded-md font-mono text-[11px] font-bold"
					style={{
						background: "linear-gradient(180deg, var(--accent-top), var(--accent))",
						color: "var(--on-accent)",
						boxShadow: "0 2px 0 var(--accent-edge)",
					}}
				>
					RT
				</span>
				<span className="text-sm font-bold tracking-tight text-[var(--text)]">RepoTracker</span>
			</div>

			<nav
				className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto"
				aria-label="Workspaces"
			>
				{tabs.map((tab) => {
					const Icon = tab.icon;
					const active = view === tab.id;
					return (
						<button
							key={tab.id}
							type="button"
							aria-current={active ? "page" : undefined}
							onClick={() => onChangeView(tab.id)}
							className={cn(
								"inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-lg border px-2 text-[12.5px] transition-colors",
								active
									? "border-[var(--line-2)] font-semibold text-[var(--text)]"
									: "border-transparent font-medium text-[var(--text-3)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)]",
							)}
							style={
								active
									? {
											background: "linear-gradient(180deg, var(--float), var(--raised))",
											boxShadow: "var(--depth-tile)",
										}
									: undefined
							}
						>
							<Icon size={15} />
							<span>{tab.label}</span>
							{tab.count > 0 && (
								<span
									className={cn(
										"rounded-full border px-1.5 py-0.5 font-mono text-[10px] leading-none font-semibold",
										tab.tone === "warn"
											? "border-[var(--warning-border,rgba(231,178,79,0.4))] bg-[var(--warning)]/15 text-[var(--warning)]"
											: "border-[var(--line)] bg-[var(--well)] text-[var(--text-2)]",
									)}
								>
									{tab.count}
								</span>
							)}
						</button>
					);
				})}
			</nav>

			<div className="flex shrink-0 items-center gap-1.5">
				{pendingRestartVersion && onOpenRestartPrompt && (
					<button
						type="button"
						onClick={onOpenRestartPrompt}
						className="inline-flex min-h-[30px] shrink-0 items-center gap-1.5 rounded-full border border-[var(--accent-dim)] bg-[var(--accent-soft)] px-2.5 text-[11px] font-semibold text-[var(--accent-ink)] transition-colors hover:brightness-110"
					>
						Restart for v{pendingRestartVersion}
					</button>
				)}
				{activityLabel && (
					<span
						title={activityLabel}
						className="inline-flex max-w-[180px] items-center gap-1.5 truncate rounded-full border border-[var(--accent-dim)] bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-ink)]"
					>
						<IconLoader2 size={12} className="shrink-0 animate-spin" />
						<span className="truncate">{activityLabel}</span>
					</span>
				)}
				<button
					type="button"
					aria-pressed={mode === "advanced"}
					title={chrome.modeToggleTooltip}
					onClick={toggleMode}
					className={cn(
						"inline-flex min-h-[30px] shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-semibold transition-colors",
						mode === "advanced"
							? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
							: "border-[var(--line-2)] bg-[var(--well)] text-[var(--text-2)] hover:border-[var(--accent-dim)] hover:text-[var(--text)]",
					)}
				>
					{mode === "everyday" ? <IconSparkles size={13} /> : <IconTerminal2 size={13} />}
					<span>{chrome.modeToggleLabel}</span>
				</button>
				{showRailToggle && (
					<button
						type="button"
						aria-pressed={railOpen}
						aria-label={railOpen ? chrome.sidebarCollapseAria : chrome.sidebarExpandAria}
						title={chrome.sidebarToggleLabel}
						onClick={onToggleRail}
						className="rt-key min-h-[30px] px-2"
					>
						{railOpen ? (
							<IconLayoutSidebarLeftCollapse size={15} />
						) : (
							<IconLayoutSidebarLeftExpand size={15} />
						)}
					</button>
				)}
				<button
					type="button"
					aria-current={view === "settings" ? "page" : undefined}
					aria-pressed={view === "settings"}
					onClick={() => onChangeView("settings")}
					className={cn(
						"rt-key relative min-h-[30px] px-2.5",
						view === "settings" && "rt-key-active",
					)}
				>
					<IconSettings size={15} />
					<span>Settings</span>
					{updateAvailable && (
						<span
							aria-hidden="true"
							className="h-2 w-2 rounded-full bg-[var(--accent)]"
							title="Update available"
						/>
					)}
				</button>
				<button
					type="button"
					aria-label="Keyboard shortcuts"
					title="Keyboard shortcuts (?)"
					onClick={onOpenShortcuts}
					className="rt-key min-h-[30px] px-2"
				>
					<IconKeyboard size={15} />
				</button>
			</div>
		</header>
	);
}
