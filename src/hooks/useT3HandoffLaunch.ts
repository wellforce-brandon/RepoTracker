import { useState } from "react";
import type { RepoRow } from "@/hooks/useRepos";
import { useT3LauncherSettings } from "@/hooks/useT3LauncherSettings";
import { buildRepoHandoffMarkdown } from "@/lib/repo-handoff";
import { workerCreateRemoteJob } from "@/lib/tauri-jobs";
import { launchT3Handoff } from "@/lib/tauri-t3";

export interface QueueRemoteT3HandoffArgs {
	targetMachineId: string;
	repoKey: string;
	title?: string;
	handoffDir?: string;
	saveHandoffFile?: boolean;
	provider?: string;
	model?: string;
}

interface UseT3HandoffLaunchArgs {
	repo: RepoRow;
	machineId?: string;
	machineName?: string;
	machineOs?: string;
	effectiveDir: string;
	onQueueRemoteT3Handoff?: (args: QueueRemoteT3HandoffArgs) => Promise<unknown>;
}

export function useT3HandoffLaunch({
	repo,
	machineId,
	machineName,
	machineOs,
	effectiveDir,
	onQueueRemoteT3Handoff,
}: UseT3HandoffLaunchArgs) {
	const { settings } = useT3LauncherSettings();
	const [launching, setLaunching] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	const [threadLink, setThreadLink] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const canLaunchLocal = !repo.isRemote && Boolean(repo.localPath);
	const canLaunchRemote = Boolean(repo.isRemote && machineId && repo.repoKey);
	const canLaunch = canLaunchLocal || canLaunchRemote;

	async function launch(event?: React.MouseEvent<HTMLButtonElement>) {
		event?.stopPropagation();
		if (!canLaunch || launching) return;
		setLaunching(true);
		setError(null);
		setNotice(null);
		setThreadLink(null);

		const title = `Resolve pull blockers: ${repo.name}`;
		const provider = settings.provider || undefined;
		const model = settings.model || undefined;

		try {
			if (canLaunchLocal && repo.localPath) {
				const prompt = buildRepoHandoffMarkdown({
					repo,
					machineId,
					machineName,
					machineOs,
					handoffDir: effectiveDir,
				});
				const res = await launchT3Handoff({
					path: repo.localPath,
					repoName: repo.name,
					prompt,
					title,
					saveHandoffFile: settings.autoSaveHandoff,
					handoffDir: effectiveDir,
					provider,
					model,
					focusApp: true,
				});
				setNotice(
					res.saved_relative_path
						? `Opened in T3 (saved ${res.saved_relative_path})`
						: "Opened in T3 Code",
				);
				setThreadLink(res.link);
			} else if (canLaunchRemote && machineId && repo.repoKey) {
				const payload: QueueRemoteT3HandoffArgs = {
					targetMachineId: machineId,
					repoKey: repo.repoKey,
					title,
					handoffDir: effectiveDir,
					saveHandoffFile: settings.autoSaveHandoff,
					provider,
					model,
				};
				if (onQueueRemoteT3Handoff) {
					await onQueueRemoteT3Handoff(payload);
				} else {
					await workerCreateRemoteJob({
						machineId: payload.targetMachineId,
						action: "launch_t3_handoff",
						repoKey: payload.repoKey,
						title: payload.title,
						handoffDir: payload.handoffDir,
						saveHandoffFile: payload.saveHandoffFile,
						provider: payload.provider,
						model: payload.model,
					});
				}
				setNotice(`Queued in T3 on ${machineName ?? machineId}`);
			}
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setLaunching(false);
		}
	}

	return { canLaunch, launching, notice, threadLink, error, launch };
}
