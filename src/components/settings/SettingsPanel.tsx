import { DirectorySettings } from "./DirectorySettings";
import { GeneralSettings } from "./GeneralSettings";
import { GitHubSettings } from "./GitHubSettings";

interface SettingsPanelProps {
	onReload: () => Promise<void>;
}

export function SettingsPanel({ onReload }: SettingsPanelProps) {
	return (
		<div className="mx-auto max-w-2xl space-y-8 overflow-auto">
			<DirectorySettings onReload={onReload} />
			<GitHubSettings />
			<GeneralSettings />
		</div>
	);
}
