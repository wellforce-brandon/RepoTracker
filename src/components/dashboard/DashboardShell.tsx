import {
	IconGitBranch,
	IconRefresh,
	IconSettings,
} from "@tabler/icons-react";
import { useState } from "react";
import type { RepoRow } from "@/hooks/useRepos";
import { SettingsPanel } from "@/components/settings/SettingsPanel";
import { RepoDetailDrawer } from "./RepoDetailDrawer";
import { RepoTable } from "./RepoTable";

interface DashboardShellProps {
	repos: RepoRow[];
	onRescan: () => Promise<void>;
	onReload: () => Promise<void>;
}

type View = "dashboard" | "settings";

export function DashboardShell({ repos, onRescan, onReload }: DashboardShellProps) {
	const [view, setView] = useState<View>("dashboard");
	const [selectedRepo, setSelectedRepo] = useState<RepoRow | null>(null);
	const [rescanning, setRescanning] = useState(false);

	async function handleRescan() {
		setRescanning(true);
		try {
			await onRescan();
		} finally {
			setRescanning(false);
		}
	}

	return (
		<div className="flex h-screen">
			{/* Sidebar */}
			<aside className="flex w-48 flex-col border-r border-border bg-card">
				<div className="flex items-center gap-2 border-b border-border px-4 py-4">
					<IconGitBranch size={20} className="text-primary" />
					<span className="font-bold">RepoTracker</span>
				</div>

				<nav className="flex-1 p-2">
					<button
						type="button"
						onClick={() => setView("dashboard")}
						className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${
							view === "dashboard"
								? "bg-primary/10 font-medium text-primary"
								: "text-muted-foreground hover:bg-muted hover:text-foreground"
						}`}
					>
						<IconGitBranch size={16} />
						Dashboard
					</button>
					<button
						type="button"
						onClick={() => setView("settings")}
						className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${
							view === "settings"
								? "bg-primary/10 font-medium text-primary"
								: "text-muted-foreground hover:bg-muted hover:text-foreground"
						}`}
					>
						<IconSettings size={16} />
						Settings
					</button>
				</nav>

				<div className="border-t border-border p-2 text-center text-xs text-muted-foreground">
					{repos.length} repos
				</div>
			</aside>

			{/* Main content */}
			<main className="flex flex-1 flex-col overflow-hidden">
				{/* Header */}
				<header className="flex items-center justify-between border-b border-border px-6 py-4">
					<h1 className="text-lg font-bold">
						{view === "dashboard" ? "Repositories" : "Settings"}
					</h1>
					{view === "dashboard" && (
						<button
							type="button"
							onClick={handleRescan}
							disabled={rescanning}
							className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
						>
							<IconRefresh size={16} className={rescanning ? "animate-spin" : ""} />
							{rescanning ? "Scanning..." : "Rescan"}
						</button>
					)}
				</header>

				{/* Content */}
				<div className="flex-1 overflow-hidden p-6">
					{view === "dashboard" ? (
						<RepoTable repos={repos} onRowClick={setSelectedRepo} />
					) : (
						<SettingsPanel onReload={onReload} />
					)}
				</div>
			</main>

			{/* Detail drawer */}
			<RepoDetailDrawer repo={selectedRepo} onClose={() => setSelectedRepo(null)} />
		</div>
	);
}
