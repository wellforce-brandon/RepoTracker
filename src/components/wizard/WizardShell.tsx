import { useState } from "react";
import type { RepoEntryInfo } from "@/lib/tauri";
import { StepDirectories } from "./StepDirectories";
import { StepDone } from "./StepDone";
import { StepGitHub } from "./StepGitHub";
import { StepWelcome } from "./StepWelcome";
import { StepWorker } from "./StepWorker";

interface WizardShellProps {
	onComplete: () => void;
}

const STEPS = ["Welcome", "Directories", "GitHub", "Worker Sync", "Done"] as const;

export function WizardShell({ onComplete }: WizardShellProps) {
	const [step, setStep] = useState(0);
	const [directories, setDirectories] = useState<string[]>([]);
	const [excludedLocal, setExcludedLocal] = useState<string[]>([]);
	const [excludedGithub, setExcludedGithub] = useState<string[]>([]);
	const [localRepos, setLocalRepos] = useState<RepoEntryInfo[]>([]);

	function next() {
		if (step < STEPS.length - 1) {
			setStep(step + 1);
		}
	}

	function back() {
		if (step > 0) {
			setStep(step - 1);
		}
	}

	return (
		<div className="flex h-screen flex-col items-center justify-center bg-background">
			{/* Step indicator */}
			<div className="mb-8 flex gap-2">
				{STEPS.map((name, i) => (
					<div key={name} className="flex items-center gap-2">
						<div
							className={`h-2.5 w-2.5 rounded-full transition-colors ${
								i <= step ? "bg-primary" : "bg-muted"
							}`}
						/>
						{i < STEPS.length - 1 && (
							<div
								className={`h-0.5 w-8 transition-colors ${i < step ? "bg-primary" : "bg-muted"}`}
							/>
						)}
					</div>
				))}
			</div>

			{/* Step content */}
			<div className="w-full max-w-lg px-6">
				{step === 0 && <StepWelcome onNext={next} />}
				{step === 1 && (
					<StepDirectories
						directories={directories}
						setDirectories={setDirectories}
						setExcludedLocal={setExcludedLocal}
						setLocalRepos={setLocalRepos}
						onNext={next}
						onBack={back}
					/>
				)}
				{step === 2 && (
					<StepGitHub
						onNext={next}
						onBack={back}
						setExcludedGithub={setExcludedGithub}
						localRepos={localRepos}
					/>
				)}
				{step === 3 && <StepWorker onNext={next} onBack={back} />}
				{step === 4 && (
					<StepDone
						directories={directories}
						excludedLocal={excludedLocal}
						excludedGithub={excludedGithub}
						onComplete={onComplete}
					/>
				)}
			</div>
		</div>
	);
}
