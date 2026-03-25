import { IconGitBranch } from "@tabler/icons-react";

interface StepWelcomeProps {
	onNext: () => void;
}

export function StepWelcome({ onNext }: StepWelcomeProps) {
	return (
		<div className="flex flex-col items-center text-center">
			<IconGitBranch size={48} className="mb-4 text-primary" />
			<h1 className="mb-2 text-2xl font-bold">Welcome to RepoTracker</h1>
			<p className="mb-8 text-muted-foreground">
				Track all your Git repositories in one place. See sync status, branches,
				and recent activity at a glance.
			</p>
			<button
				type="button"
				onClick={onNext}
				className="rounded-lg bg-primary px-6 py-2.5 font-medium text-primary-foreground transition-colors hover:bg-primary/90"
			>
				Get Started
			</button>
		</div>
	);
}
