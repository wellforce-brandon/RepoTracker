import { useCallback, useEffect, useState } from "react";
import { useT3LauncherSettings } from "@/hooks/useT3LauncherSettings";
import { buildPlanAuditPrompt, buildPlanAuditTitle } from "@/lib/plan-review-handoff";
import { openLocalPlanFile } from "@/lib/tauri-cleanup";
import { launchT3Handoff } from "@/lib/tauri-t3";
import type { GroupedPlanItem } from "@/types/plans";

export interface PlanReviewActions {
	openingApp: boolean;
	launchingT3: boolean;
	copiedPrompt: boolean;
	notice: string | null;
	threadLink: string | null;
	error: string | null;
	openInDefaultApp: () => Promise<void>;
	reviewInT3: () => Promise<void>;
	copyReviewPrompt: () => Promise<void>;
}

export function usePlanReviewLaunch(
	group: GroupedPlanItem | null,
	planRootPath: string | null,
): PlanReviewActions {
	const { settings } = useT3LauncherSettings();
	const [openingApp, setOpeningApp] = useState(false);
	const [launchingT3, setLaunchingT3] = useState(false);
	const [copiedPrompt, setCopiedPrompt] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	const [threadLink, setThreadLink] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const groupKey = group?.groupKey ?? null;
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset feedback when the selected plan changes
	useEffect(() => {
		setNotice(null);
		setThreadLink(null);
		setError(null);
		setCopiedPrompt(false);
	}, [groupKey]);

	const openInDefaultApp = useCallback(async () => {
		if (!group || !planRootPath || openingApp) return;
		setOpeningApp(true);
		setError(null);
		setNotice(null);
		try {
			await openLocalPlanFile(planRootPath, group.path);
			setNotice("Opened in default Markdown app");
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setOpeningApp(false);
		}
	}, [group, planRootPath, openingApp]);

	const reviewInT3 = useCallback(async () => {
		if (!group || !planRootPath || launchingT3) return;
		setLaunchingT3(true);
		setError(null);
		setNotice(null);
		setThreadLink(null);
		try {
			const prompt = buildPlanAuditPrompt(group);
			const title = buildPlanAuditTitle(group);
			const res = await launchT3Handoff({
				path: planRootPath,
				repoName: group.repoName,
				prompt,
				title,
				saveHandoffFile: false,
				provider: settings.provider || undefined,
				model: settings.model || undefined,
				focusApp: true,
			});
			setNotice("Opened plan audit in T3 Code");
			setThreadLink(res.link);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setLaunchingT3(false);
		}
	}, [group, planRootPath, launchingT3, settings.provider, settings.model]);

	const copyReviewPrompt = useCallback(async () => {
		if (!group) return;
		setError(null);
		try {
			await navigator.clipboard.writeText(buildPlanAuditPrompt(group));
			setCopiedPrompt(true);
			window.setTimeout(() => setCopiedPrompt(false), 2200);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		}
	}, [group]);

	return {
		openingApp,
		launchingT3,
		copiedPrompt,
		notice,
		threadLink,
		error,
		openInDefaultApp,
		reviewInT3,
		copyReviewPrompt,
	};
}
