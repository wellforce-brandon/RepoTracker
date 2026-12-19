import {
	IconAlertTriangle,
	IconBrandGithub,
	IconCheck,
	IconCloud,
	IconDeviceDesktop,
	IconGitBranch,
	IconLoader2,
	IconTerminal2,
} from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { checkEnvironmentStatus, type EnvironmentStatus } from "@/lib/tauri";

export type SetupMode = "local" | "worker";

interface StepWelcomeProps {
	mode: SetupMode;
	onChangeMode: (mode: SetupMode) => void;
	onNext: () => void;
	onCancel?: () => void;
}

export function StepWelcome({ mode, onChangeMode, onNext, onCancel }: StepWelcomeProps) {
	const [envStatus, setEnvStatus] = useState<EnvironmentStatus | null>(null);
	const [checking, setChecking] = useState(true);

	useEffect(() => {
		let cancelled = false;
		checkEnvironmentStatus()
			.then((res) => {
				if (!cancelled) setEnvStatus(res);
			})
			.catch(() => {
				// Best-effort environment preflight
			})
			.finally(() => {
				if (!cancelled) setChecking(false);
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const gitMissing = !checking && envStatus !== null && !envStatus.git_installed;

	return (
		<div className="flex flex-col">
			<div className="mb-5 flex flex-col items-center text-center">
				<IconGitBranch size={40} className="mb-3 text-primary" />
				<h1 className="mb-1.5 text-2xl font-bold">Welcome to RepoTracker</h1>
				<p className="text-sm text-muted-foreground">
					Track local Git repositories, pull safety, and plans across one or multiple machines.
				</p>
			</div>

			{/* Environment preflight */}
			<div className="mb-5 rounded-lg border border-border bg-card p-3">
				<div className="mb-2 flex items-center justify-between text-xs font-medium text-muted-foreground">
					<span>Environment Check</span>
					{envStatus && (
						<span className="font-mono text-[11px] text-foreground">
							{envStatus.display_name} ({envStatus.os})
						</span>
					)}
				</div>
				{checking ? (
					<div className="flex items-center gap-2 text-xs text-muted-foreground">
						<IconLoader2 size={14} className="animate-spin" />
						Checking Git, GitHub CLI, and optional tools...
					</div>
				) : envStatus ? (
					<div className="grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-3">
						<div className="flex items-center gap-1.5">
							{envStatus.git_installed ? (
								<IconCheck size={14} className="shrink-0 text-success" />
							) : (
								<IconAlertTriangle size={14} className="shrink-0 text-destructive" />
							)}
							<span className="truncate">
								{envStatus.git_installed
									? `Git ${envStatus.git_version ?? "ready"}`
									: "Git not found"}
							</span>
						</div>
						<div className="flex items-center gap-1.5">
							<IconBrandGithub
								size={14}
								className={
									envStatus.gh_authenticated
										? "shrink-0 text-success"
										: "shrink-0 text-muted-foreground"
								}
							/>
							<span className="truncate">
								{envStatus.gh_authenticated
									? `gh @${envStatus.gh_username ?? "logged in"}`
									: envStatus.gh_installed
										? "gh (not logged in)"
										: "gh CLI (optional)"}
							</span>
						</div>
						<div className="flex items-center gap-1.5">
							<IconTerminal2
								size={14}
								className={
									envStatus.t3_available
										? "shrink-0 text-success"
										: "shrink-0 text-muted-foreground"
								}
							/>
							<span className="truncate">
								{envStatus.t3_available ? "T3 Code detected" : "T3 Code (optional)"}
							</span>
						</div>
					</div>
				) : (
					<p className="text-xs text-muted-foreground">
						Ready to configure directories and connections.
					</p>
				)}
				{gitMissing && (
					<p className="mt-2 rounded bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
						Git is required to scan repositories. Install Git from git-scm.com and restart
						RepoTracker.
					</p>
				)}
			</div>

			{/* Setup Mode Selector */}
			<div className="mb-6 space-y-2">
				<div className="text-xs font-medium text-muted-foreground">
					How will you use RepoTracker?
				</div>
				<div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
					<button
						type="button"
						onClick={() => onChangeMode("local")}
						className={`flex flex-col items-start rounded-lg border p-3.5 text-left transition-colors ${
							mode === "local"
								? "border-primary bg-primary/10"
								: "border-border bg-card hover:border-primary/50"
						}`}
					>
						<div className="mb-1.5 flex items-center gap-2 font-medium">
							<IconDeviceDesktop size={18} className="text-primary" />
							<span className="text-sm">Single Machine</span>
						</div>
						<p className="text-xs text-muted-foreground">
							Local-only dashboard with optional GitHub sync. Zero cloud setup required.
						</p>
					</button>

					<button
						type="button"
						onClick={() => onChangeMode("worker")}
						className={`flex flex-col items-start rounded-lg border p-3.5 text-left transition-colors ${
							mode === "worker"
								? "border-primary bg-primary/10"
								: "border-border bg-card hover:border-primary/50"
						}`}
					>
						<div className="mb-1.5 flex items-center gap-2 font-medium">
							<IconCloud size={18} className="text-primary" />
							<span className="text-sm">Multi-Machine Sync</span>
						</div>
						<p className="text-xs text-muted-foreground">
							Pair with your Cloudflare Worker to compare hosts, run remote jobs, and use MCP.
						</p>
					</button>
				</div>
			</div>

			<div className="flex items-center justify-between">
				{onCancel ? (
					<button
						type="button"
						onClick={onCancel}
						className="rounded-lg px-4 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
					>
						Cancel
					</button>
				) : (
					<div />
				)}
				<button
					type="button"
					onClick={onNext}
					disabled={gitMissing}
					className="rounded-lg bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
				>
					Get Started
				</button>
			</div>
		</div>
	);
}
