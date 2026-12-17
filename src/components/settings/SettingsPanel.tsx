import { DirectorySettings } from "./DirectorySettings";
import { GeneralSettings } from "./GeneralSettings";
import { GitHubSettings } from "./GitHubSettings";
import { WorkerSettings } from "./WorkerSettings";

interface SettingsPanelProps {
	onReload: () => Promise<void>;
	onWorkerChanged?: () => Promise<void>;
}

export function SettingsPanel({ onReload, onWorkerChanged }: SettingsPanelProps) {
	return (
		<div className="mx-auto max-w-2xl space-y-8 overflow-auto">
			<DirectorySettings onReload={onReload} />
			<WorkerSettings onWorkerChanged={onWorkerChanged} />
			<GitHubSettings />
			<GeneralSettings />
		</div>
	);
}
