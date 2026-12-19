import { useEffect, useMemo, useState } from "react";
import { scanDirectory } from "@/db/schema";
import { db } from "@/lib/drizzle-bridge";
import type { RepoEntryInfo } from "@/lib/tauri";
import { StepDirectories } from "./StepDirectories";
import { StepDone } from "./StepDone";
import { StepGitHub } from "./StepGitHub";
import { type SetupMode, StepWelcome } from "./StepWelcome";
import { StepWorker } from "./StepWorker";

interface WizardShellProps {
	onComplete: () => void;
	onCancel?: () => void;
}

type WizardStepId = "welcome" | "directories" | "github" | "worker" | "done";

export function WizardShell({ onComplete, onCancel }: WizardShellProps) {
	const [setupMode, setSetupMode] = useState<SetupMode>("local");
	const [stepIndex, setStepIndex] = useState(0);
	const [directories, setDirectories] = useState<string[]>([]);
	const [excludedLocal, setExcludedLocal] = useState<string[]>([]);
	const [excludedGithub, setExcludedGithub] = useState<string[]>([]);
	const [localRepos, setLocalRepos] = useState<RepoEntryInfo[]>([]);

	// Pre-populate existing scan directories when re-running the wizard
	useEffect(() => {
		let cancelled = false;
		db.select()
			.from(scanDirectory)
			.then((rows) => {
				if (cancelled || rows.length === 0) return;
				setDirectories((prev) => (prev.length > 0 ? prev : rows.map((r) => r.path)));
			})
			.catch(() => {
				// First run before directories exist
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const steps = useMemo<WizardStepId[]>(
		() =>
			setupMode === "worker"
				? ["welcome", "directories", "github", "worker", "done"]
				: ["welcome", "directories", "github", "done"],
		[setupMode],
	);

	const currentStep = steps[Math.min(stepIndex, steps.length - 1)] ?? "welcome";

	function next() {
		if (stepIndex < steps.length - 1) {
			setStepIndex(stepIndex + 1);
		}
	}

	function back() {
		if (stepIndex > 0) {
			setStepIndex(stepIndex - 1);
		}
	}

	return (
		<div className="flex h-screen flex-col items-center justify-center bg-[var(--bg)] p-6 text-[var(--text)]">
			<div className="mb-6 flex items-center gap-2">
				{steps.map((name, i) => (
					<div key={name} className="flex items-center gap-2">
						<div
							className={`h-2.5 w-2.5 rounded-full transition-colors ${
								i <= stepIndex ? "bg-[var(--accent)]" : "bg-[var(--raised)]"
							}`}
						/>
						{i < steps.length - 1 && (
							<div
								className={`h-0.5 w-8 transition-colors ${i < stepIndex ? "bg-[var(--accent)]" : "bg-[var(--line-2)]"}`}
							/>
						)}
					</div>
				))}
			</div>

			<div className="rt-panel w-full max-w-xl p-6">
				{currentStep === "welcome" && (
					<StepWelcome
						mode={setupMode}
						onChangeMode={setSetupMode}
						onNext={next}
						onCancel={onCancel}
					/>
				)}
				{currentStep === "directories" && (
					<StepDirectories
						directories={directories}
						setDirectories={setDirectories}
						setExcludedLocal={setExcludedLocal}
						setLocalRepos={setLocalRepos}
						onNext={next}
						onBack={back}
					/>
				)}
				{currentStep === "github" && (
					<StepGitHub
						onNext={next}
						onBack={back}
						setExcludedGithub={setExcludedGithub}
						localRepos={localRepos}
					/>
				)}
				{currentStep === "worker" && <StepWorker onNext={next} onBack={back} />}
				{currentStep === "done" && (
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
