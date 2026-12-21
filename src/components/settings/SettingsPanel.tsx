import {
	IconBrandGithub,
	IconChevronDown,
	IconChevronRight,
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
import { ViewIntroHeader } from "@/components/ui/ViewIntroHeader";
import { WorkspaceFrame } from "@/components/ui/WorkspaceFrame";
import { useExperienceMode } from "@/hooks/useExperienceMode";
import type { UseUpdaterResult } from "@/hooks/useUpdater";
import { getWorkspaceCopy } from "@/lib/ui-copy";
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

interface SectionEntry {
	id: SettingsSection;
	everydayLabel: string;
	advancedLabel: string;
	title: string;
	group: "everyday" | "advanced";
	icon: typeof IconSettings;
}

const SECTION_META: readonly SectionEntry[] = [
	{
		id: "appearance",
		everydayLabel: "Appearance & Mode",
		advancedLabel: "Appearance",
		title: "Appearance & Experience Mode",
		group: "everyday",
		icon: IconPalette,
	},
	{
		id: "directories",
		everydayLabel: "Project Folders",
		advancedLabel: "Directories",
		title: "Project Folders",
		group: "everyday",
		icon: IconFolder,
	},
	{
		id: "general",
		everydayLabel: "General & Saved Files",
		advancedLabel: "General",
		title: "General & Saved Files",
		group: "everyday",
		icon: IconSettings,
	},
	{
		id: "github",
		everydayLabel: "GitHub Account",
		advancedLabel: "GitHub",
		title: "GitHub Connection",
		group: "everyday",
		icon: IconBrandGithub,
	},
	{
		id: "updates",
		everydayLabel: "App Updates",
		advancedLabel: "Updates",
		title: "App Updates",
		group: "everyday",
		icon: IconDownload,
	},
	{
		id: "worker",
		everydayLabel: "Computers & Sync",
		advancedLabel: "Worker & Privacy",
		title: "Multi-Computer Sync (Worker)",
		group: "advanced",
		icon: IconCloud,
	},
	{
		id: "autofetch",
		everydayLabel: "Auto-Fetch Rules",
		advancedLabel: "Auto-Fetch",
		title: "Auto-Fetch Policy",
		group: "advanced",
		icon: IconRefresh,
	},
	{
		id: "ai",
		everydayLabel: "AI Launcher",
		advancedLabel: "AI Launcher",
		title: "AI Launcher & Handoff",
		group: "advanced",
		icon: IconSparkles,
	},
	{
		id: "mcp",
		everydayLabel: "MCP Tokens",
		advancedLabel: "MCP Tokens",
		title: "MCP Tokens",
		group: "advanced",
		icon: IconKey,
	},
];

const EVERYDAY_SECTIONS = SECTION_META.filter((s) => s.group === "everyday");
const ADVANCED_SECTIONS = SECTION_META.filter((s) => s.group === "advanced");

export function SettingsPanel({
	updater,
	railOpen,
	onReload,
	onWorkerChanged,
	onRerunWizard,
}: SettingsPanelProps) {
	const { mode, isEveryday } = useExperienceMode();
	const copy = getWorkspaceCopy("settings", mode);
	const [section, setSection] = useState<SettingsSection>("appearance");
	const [manualAdvancedOpen, setManualAdvancedOpen] = useState(false);

	const activeMeta = SECTION_META.find((s) => s.id === section) ?? SECTION_META[0];
	const activeTitle = activeMeta?.title ?? "Settings";
	const isAdvancedSectionSelected = activeMeta?.group === "advanced";
	const showAdvancedGroup = !isEveryday || manualAdvancedOpen || isAdvancedSectionSelected;

	function renderSectionItem(item: SectionEntry) {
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
					<span className="truncate">{isEveryday ? item.everydayLabel : item.advancedLabel}</span>
				</span>
				{showUpd && (
					<span className="rounded-full bg-[var(--accent)] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[var(--on-accent)]">
						Upd
					</span>
				)}
			</button>
		);
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col overflow-hidden">
			<ViewIntroHeader
				title={copy.title}
				subtitle={copy.subtitle}
				helpTitle={copy.helpTitle}
				helpBody={copy.helpBody}
				helpBullets={copy.helpBullets}
			/>
			<WorkspaceFrame
				leftRailOpen={railOpen}
				leftRailWidthClass="w-[216px]"
				leftRail={
					<div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto">
						<div className="space-y-0.5">
							<div className="px-2 pb-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-3)]">
								{isEveryday ? "Everyday Settings" : "General"}
							</div>
							{EVERYDAY_SECTIONS.map(renderSectionItem)}
						</div>

						<div className="space-y-0.5 border-t border-[var(--line)] pt-2">
							{isEveryday ? (
								<button
									type="button"
									aria-expanded={showAdvancedGroup}
									onClick={() => setManualAdvancedOpen((prev) => !prev)}
									className="rt-rail-item min-h-[28px] text-xs font-semibold text-[var(--text-2)]"
								>
									<span className="flex items-center gap-1">
										{showAdvancedGroup ? (
											<IconChevronDown size={13} />
										) : (
											<IconChevronRight size={13} />
										)}
										<span>Advanced & Developer</span>
									</span>
								</button>
							) : (
								<div className="px-2 pb-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-3)]">
									Advanced & Developer
								</div>
							)}
							{showAdvancedGroup && ADVANCED_SECTIONS.map(renderSectionItem)}
						</div>
					</div>
				}
				header={
					<h2 className="rt-display text-[26px] leading-none text-[var(--text)]">{activeTitle}</h2>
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
		</div>
	);
}
