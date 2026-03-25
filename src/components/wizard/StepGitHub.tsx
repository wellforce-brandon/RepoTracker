import { IconBrandGithub, IconCheck, IconX } from "@tabler/icons-react";
import { useGitHub } from "@/hooks/useGitHub";
import { setConfig } from "@/hooks/useConfig";

interface StepGitHubProps {
	onNext: () => void;
	onBack: () => void;
}

export function StepGitHub({ onNext, onBack }: StepGitHubProps) {
	const { status, loading, refresh } = useGitHub();

	async function confirmAndContinue() {
		if (status?.username) {
			await setConfig("gh_username", status.username);
		}
		onNext();
	}

	function skipGitHub() {
		onNext();
	}

	return (
		<div className="flex flex-col">
			<h2 className="mb-2 text-xl font-bold">Connect to GitHub</h2>
			<p className="mb-6 text-sm text-muted-foreground">
				RepoTracker uses the GitHub CLI (gh) to fetch your remote repositories.
			</p>

			{loading ? (
				<div className="mb-6 flex items-center gap-2 rounded-lg border border-border bg-card p-4">
					<div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
					<span className="text-sm text-muted-foreground">Checking GitHub CLI...</span>
				</div>
			) : status?.authenticated ? (
				<div className="mb-6 rounded-lg border border-success/30 bg-success/10 p-4">
					<div className="mb-2 flex items-center gap-2">
						<IconCheck size={18} className="text-success" />
						<span className="font-medium">GitHub CLI is connected</span>
					</div>
					<p className="text-sm text-muted-foreground">
						Logged in as <span className="font-mono font-medium text-foreground">{status.username}</span>
					</p>
				</div>
			) : status?.installed ? (
				<div className="mb-6 rounded-lg border border-warning/30 bg-warning/10 p-4">
					<div className="mb-2 flex items-center gap-2">
						<IconX size={18} className="text-warning" />
						<span className="font-medium">GitHub CLI not authenticated</span>
					</div>
					<p className="mb-3 text-sm text-muted-foreground">
						Run <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">gh auth login</code> in
						your terminal, then click refresh.
					</p>
					<button
						type="button"
						onClick={refresh}
						className="rounded-lg bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
					>
						Refresh Status
					</button>
				</div>
			) : (
				<div className="mb-6 rounded-lg border border-border bg-card p-4">
					<div className="mb-2 flex items-center gap-2">
						<IconBrandGithub size={18} className="text-muted-foreground" />
						<span className="font-medium">GitHub CLI not found</span>
					</div>
					<p className="text-sm text-muted-foreground">
						Install the GitHub CLI to sync remote repositories. You can skip this step
						and use local repos only.
					</p>
				</div>
			)}

			<div className="flex justify-between">
				<button
					type="button"
					onClick={onBack}
					className="rounded-lg px-4 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
				>
					Back
				</button>
				<div className="flex gap-2">
					<button
						type="button"
						onClick={skipGitHub}
						className="rounded-lg px-4 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
					>
						Skip
					</button>
					{status?.authenticated && (
						<button
							type="button"
							onClick={confirmAndContinue}
							className="rounded-lg bg-primary px-6 py-2 font-medium text-primary-foreground transition-colors hover:bg-primary/90"
						>
							Continue
						</button>
					)}
				</div>
			</div>
		</div>
	);
}
