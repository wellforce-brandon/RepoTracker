import { IconBrandGithub, IconCheck, IconX } from "@tabler/icons-react";
import { useGitHub } from "@/hooks/useGitHub";

export function GitHubSettings() {
	const { status, loading, refresh } = useGitHub();

	return (
		<section>
			<h3 className="mb-1 text-lg font-semibold">GitHub</h3>
			<p className="mb-4 text-sm text-muted-foreground">
				GitHub CLI (gh) connection status.
			</p>

			<div className="rounded-lg border border-border bg-card p-4">
				{loading ? (
					<div className="flex items-center gap-2 text-sm text-muted-foreground">
						<div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
						Checking...
					</div>
				) : status?.authenticated ? (
					<div className="flex items-center justify-between">
						<div className="flex items-center gap-2">
							<IconCheck size={18} className="text-success" />
							<span className="text-sm">
								Connected as{" "}
								<span className="font-mono font-medium">{status.username}</span>
							</span>
						</div>
						<button
							type="button"
							onClick={refresh}
							className="rounded px-3 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
						>
							Refresh
						</button>
					</div>
				) : status?.installed ? (
					<div>
						<div className="mb-2 flex items-center gap-2">
							<IconX size={18} className="text-warning" />
							<span className="text-sm">Not authenticated</span>
						</div>
						<p className="text-xs text-muted-foreground">
							Run{" "}
							<code className="rounded bg-muted px-1 py-0.5 font-mono">
								gh auth login
							</code>{" "}
							in your terminal.
						</p>
					</div>
				) : (
					<div className="flex items-center gap-2">
						<IconBrandGithub size={18} className="text-muted-foreground" />
						<span className="text-sm text-muted-foreground">GitHub CLI not installed</span>
					</div>
				)}
			</div>
		</section>
	);
}
