import { V2Modal } from "@/components/ui/V2Modal";
import type { WorkerConfig } from "@/types/worker";
import { PairMachineForm } from "./PairMachineForm";
import { RedactedReposList } from "./RedactedReposList";

interface WorkerSettingsModalsProps {
	pairOpen: boolean;
	redactedOpen: boolean;
	serverUrl: string;
	machineId: string;
	displayName: string;
	redactedRepos: string[];
	onClosePair: () => void;
	onCloseRedacted: () => void;
	onPaired: (updated: WorkerConfig, count: number) => void;
	onError: (msg: string | null) => void;
	onToggleRedactedRepo: (repoKey: string, redacted: boolean) => Promise<void>;
}

export function WorkerSettingsModals({
	pairOpen,
	redactedOpen,
	serverUrl,
	machineId,
	displayName,
	redactedRepos,
	onClosePair,
	onCloseRedacted,
	onPaired,
	onError,
	onToggleRedactedRepo,
}: WorkerSettingsModalsProps) {
	return (
		<>
			<V2Modal
				open={pairOpen}
				title="Pair with a Pairing Code"
				subtitle="Enroll this machine using a code issued from Machines."
				maxWidthClass="max-w-lg"
				onClose={onClosePair}
			>
				<PairMachineForm
					initialServerUrl={serverUrl}
					initialMachineId={machineId}
					initialDisplayName={displayName}
					submitLabel="Pair This Machine"
					onPaired={onPaired}
					onError={(msg) => onError(msg || null)}
				/>
			</V2Modal>
			<V2Modal
				open={redactedOpen}
				title="Redacted Repositories"
				subtitle="Per-repo commit and stash subject redaction overrides."
				maxWidthClass="max-w-lg"
				onClose={onCloseRedacted}
			>
				<RedactedReposList repos={redactedRepos} onToggle={onToggleRedactedRepo} />
			</V2Modal>
		</>
	);
}
