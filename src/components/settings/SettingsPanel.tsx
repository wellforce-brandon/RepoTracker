import {
	IconBrandGithub,
	IconCloud,
	IconDownload,
	IconFolder,
	IconKey,
	IconPalette,
	IconRefresh,
	IconSettings,
	IconSparkles,
} from "@tabler/icons-react";
import { useState } from "react";
import { WorkspaceFrame } from "@/components/ui/WorkspaceFrame";
import type { UseUpdaterResult } from "@/hooks/useUpdater";
import { AiLauncherSettings } from "./AiLauncherSettings";
import { AppearanceSettings } from "./AppearanceSettings";
import { AutoFetchSettingsSection } from "./AutoFetchSettingsSection";
import { DirectorySettings } from "./DirectorySettings";
import { GeneralSettings } from "./GeneralSettings";
import { GitHubSettings } from "./GitHubSettings";
import { McpTokensSection } from "./McpTokensSection";
import { UpdateSettings } from "./UpdateSettings";
import { WorkerSettings } from "./WorkerSettings";

type SettingsSection =
	| "appearance"
	| "general"
	| "directories"
	| "worker"
	| "autofetch"
	| "ai"
	| "mcp"
	| "github"
	| "updates";

interface SettingsPanelProps {
	updater: UseUpdaterResult;
	railOpen: boolean;
	onReload: () => Promise<void>;
	onWorkerChanged?: () => Promise<void>;
	onRerunWizard?: () => void;
}

const SECTION_META: Array<{
	id: SettingsSection;
	label: string;
	title: string;
	icon: typeof IconSettings;
}> = [
	{ id: "appearance", label: "Appearance", title: "Appearance", icon: IconPalette },
	{ id: "general", label: "General", title: "General Preferences", icon: IconSettings },
	{ id: "directories", label: "Directories", title: "Scan Directories", icon: IconFolder },
	{ id: "worker", label: "Worker & Privacy", title: "Cloudflare Worker Sync", icon: IconCloud },
	{ id: "autofetch", label: "Auto-Fetch", title: "Auto-Fetch Policy", icon: IconRefresh },
	{ id: "ai", label: "AI Launcher", title: "AI Launcher & Handoff", icon: IconSparkles },
	{ id: "mcp", label: "MCP Tokens", title: "MCP Tokens", icon: IconKey },
	{ id: "github", label: "GitHub", title: "GitHub Connection", icon: IconBrandGithub },
	{ id: "updates", label: "Updates", title: "App Updates", icon: IconDownload },
];

export function SettingsPanel({
	updater,
	railOpen,
	onReload,
	onWorkerChanged,
	onRerunWizard,
}: SettingsPanelProps) {
	const [section, setSection] = useState<SettingsSection>("appearance");
	const activeMeta = SECTION_META.find((s) => s.id === section) ?? SECTION_META[0];
	const activeTitle = activeMeta?.title ?? "Settings";

	return (
		<WorkspaceFrame
			leftRailOpen={railOpen}
			leftRail={
				<div className="space-y-0.5">
					<div className="px-2 pb-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-3)]">
						Settings
					</div>
					{SECTION_META.map((item) => {
						const Icon = item.icon;
						const showUpd = item.id === "updates" && updater.status === "available";
						return (
							<button
								key={item.id}
								type="button"
								aria-current={section === item.id ? "true" : undefined}
								onClick={() => setSection(item.id)}
								className="rt-rail-item"
							>
								<span className="flex min-w-0 items-center gap-2">
									<Icon size={14} className="shrink-0 text-[var(--text-3)]" />
									<span className="truncate">{item.label}</span>
								</span>
								{showUpd && (
									<span className="rounded-full bg-[var(--accent)] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[var(--on-accent)]">
										Upd
									</span>
								)}
							</button>
						);
					})}
				</div>
			}
			header={
				<>
					<h1 className="rt-display text-[28px] leading-none text-[var(--text)]">{activeTitle}</h1>
					<div className="flex-1" />
					<span className="rounded-full border border-[var(--line)] bg-[var(--well)] px-2.5 py-1 font-mono text-[10.5px] text-[var(--text-3)]">
						Zero-scroll pane
					</span>
				</>
			}
			center={
				<div className="rt-panel flex min-h-0 flex-1 flex-col overflow-hidden p-5">
					<div className="min-h-0 flex-1 overflow-y-auto pr-1">
						{section === "appearance" && <AppearanceSettings />}
						{section === "general" && <GeneralSettings onRerunWizard={onRerunWizard} />}
						{section === "directories" && <DirectorySettings onReload={onReload} />}
						{section === "worker" && <WorkerSettings onWorkerChanged={onWorkerChanged} />}
						{section === "autofetch" && (
							<AutoFetchSettingsSection onWorkerChanged={onWorkerChanged} />
						)}
						{section === "ai" && <AiLauncherSettings />}
						{section === "mcp" && <McpTokensSection />}
						{section === "github" && <GitHubSettings />}
						{section === "updates" && <UpdateSettings updater={updater} />}
					</div>
				</div>
			}
		/>
	);
}
