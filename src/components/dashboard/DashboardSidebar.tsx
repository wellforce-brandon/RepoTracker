import {
	IconChecklist,
	IconGitBranch,
	IconRadar,
	IconServer,
	IconSettings,
	IconShieldCheck,
} from "@tabler/icons-react";
import { cn } from "@/lib/cn";
import type { DashboardView } from "./DashboardHeader";

interface DashboardSidebarProps {
	view: DashboardView;
	onChangeView: (view: DashboardView) => void;
	pullReviewCount: number;
	openPlansCount: number;
	attentionCount: number;
	machineCount: number;
	updateAvailable: boolean;
	footerLabel: string;
}

export function DashboardSidebar({
	view,
	onChangeView,
	pullReviewCount,
	openPlansCount,
	attentionCount,
	machineCount,
	updateAvailable,
	footerLabel,
}: DashboardSidebarProps) {
	return (
		<aside className="flex w-48 flex-col border-r border-border bg-card">
			<div className="flex items-center gap-2 border-b border-border px-4 py-4">
				<IconGitBranch size={20} className="text-primary" />
				<span className="font-bold">RepoTracker</span>
			</div>

			<nav className="flex-1 space-y-0.5 p-2">
				<button
					type="button"
					onClick={() => onChangeView("dashboard")}
					className={cn(
						"flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors",
						view === "dashboard"
							? "bg-primary/10 font-medium text-primary"
							: "text-muted-foreground hover:bg-muted hover:text-foreground",
					)}
				>
					<IconGitBranch size={16} />
					Dashboard
				</button>
				<button
					type="button"
					onClick={() => onChangeView("pull-review")}
					className={cn(
						"flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition-colors",
						view === "pull-review"
							? "bg-primary/10 font-medium text-primary"
							: "text-muted-foreground hover:bg-muted hover:text-foreground",
					)}
				>
					<span className="flex items-center gap-2">
						<IconShieldCheck size={16} />
						Pull Review
					</span>
					{pullReviewCount > 0 && (
						<span className="rounded-full bg-warning/20 px-1.5 py-0.5 font-mono text-[10px] text-warning">
							{pullReviewCount}
						</span>
					)}
				</button>
				<button
					type="button"
					onClick={() => onChangeView("plans")}
					className={cn(
						"flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition-colors",
						view === "plans"
							? "bg-primary/10 font-medium text-primary"
							: "text-muted-foreground hover:bg-muted hover:text-foreground",
					)}
				>
					<span className="flex items-center gap-2">
						<IconChecklist size={16} />
						Plans
					</span>
					{openPlansCount > 0 && (
						<span className="rounded-full bg-primary/20 px-1.5 py-0.5 font-mono text-[10px] text-primary">
							{openPlansCount}
						</span>
					)}
				</button>
				<button
					type="button"
					onClick={() => onChangeView("radar")}
					className={cn(
						"flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition-colors",
						view === "radar"
							? "bg-primary/10 font-medium text-primary"
							: "text-muted-foreground hover:bg-muted hover:text-foreground",
					)}
				>
					<span className="flex items-center gap-2">
						<IconRadar size={16} />
						Radar
					</span>
					{attentionCount > 0 && (
						<span className="rounded-full bg-warning/20 px-1.5 py-0.5 font-mono text-[10px] text-warning">
							{attentionCount}
						</span>
					)}
				</button>
				<button
					type="button"
					onClick={() => onChangeView("machines")}
					className={cn(
						"flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition-colors",
						view === "machines"
							? "bg-primary/10 font-medium text-primary"
							: "text-muted-foreground hover:bg-muted hover:text-foreground",
					)}
				>
					<span className="flex items-center gap-2">
						<IconServer size={16} />
						Machines
					</span>
					{machineCount > 0 && (
						<span className="rounded-full bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
							{machineCount}
						</span>
					)}
				</button>
				<button
					type="button"
					onClick={() => onChangeView("settings")}
					className={cn(
						"flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition-colors",
						view === "settings"
							? "bg-primary/10 font-medium text-primary"
							: "text-muted-foreground hover:bg-muted hover:text-foreground",
					)}
				>
					<span className="flex items-center gap-2">
						<IconSettings size={16} />
						Settings
					</span>
					{updateAvailable && (
						<span className="rounded-full bg-primary/20 px-1.5 py-0.5 text-[10px] font-medium text-primary">
							Update
						</span>
					)}
				</button>
			</nav>

			<div className="border-t border-border p-2 text-center text-xs text-muted-foreground">
				{footerLabel}
			</div>
		</aside>
	);
}
