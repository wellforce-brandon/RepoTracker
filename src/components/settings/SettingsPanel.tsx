import type { UseUpdaterResult } from "@/hooks/useUpdater";
import { AiLauncherSettings } from "./AiLauncherSettings";
import { AutoFetchSettingsSection } from "./AutoFetchSettingsSection";
import { DirectorySettings } from "./DirectorySettings";
import { GeneralSettings } from "./GeneralSettings";
import { GitHubSettings } from "./GitHubSettings";
import { McpTokensSection } from "./McpTokensSection";
import { UpdateSettings } from "./UpdateSettings";
import { WorkerSettings } from "./WorkerSettings";

interface SettingsPanelProps {
	updater: UseUpdaterResult;
	onReload: () => Promise<void>;
	onWorkerChanged?: () => Promise<void>;
}

export function SettingsPanel({ updater, onReload, onWorkerChanged }: SettingsPanelProps) {
	return (
		<div className="h-full overflow-y-auto pr-2">
			<div className="mx-auto max-w-2xl space-y-8 pb-8">
				<UpdateSettings updater={updater} />
				<DirectorySettings onReload={onReload} />
				<WorkerSettings onWorkerChanged={onWorkerChanged} />
				<AutoFetchSettingsSection onWorkerChanged={onWorkerChanged} />
				<AiLauncherSettings />
				<McpTokensSection />
				<GitHubSettings />
				<GeneralSettings />
			</div>
		</div>
	);
}
