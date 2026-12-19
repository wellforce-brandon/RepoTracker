import { IconEye, IconEyeOff, IconRefresh, IconShieldCheck } from "@tabler/icons-react";
import { useState } from "react";
import type { RepoRow } from "@/hooks/useRepos";
import { cn } from "@/lib/cn";
import { computeLocalConventionHealth } from "@/types/prep";
import { StatusBadge } from "./StatusBadge";

interface RepoDrawerMetaBadgesProps {
	repo: RepoRow;
	globalRedactSubjects: boolean;
	redactedRepos: string[];
	autoFetchRepos: string[];
	onToggleRedaction?: (repoKey: string, redacted: boolean) => Promise<void>;
	onToggleAutoFetch?: (repoKey: string, enabled: boolean) => Promise<void>;
}

export function RepoDrawerMetaBadges({
	repo,
	globalRedactSubjects,
	redactedRepos,
	autoFetchRepos,
	onToggleRedaction,
	onToggleAutoFetch,
}: RepoDrawerMetaBadgesProps) {
	const [redactionBusy, setRedactionBusy] = useState(false);
	const [autoFetchBusy, setAutoFetchBusy] = useState(false);

	const repoKey = repo.repoKey;
	const isPerRepoRedacted = Boolean(
		repoKey &&
			redactedRepos.some(
				(entry) =>
					entry.toLowerCase() === repoKey.toLowerCase() ||
					entry.toLowerCase() === repo.name.toLowerCase(),
			),
	);
	const isRedacted = globalRedactSubjects || isPerRepoRedacted;
	const isAutoFetch = Boolean(
		repoKey &&
			autoFetchRepos.some(
				(entry) =>
					entry.toLowerCase() === repoKey.toLowerCase() ||
					entry.toLowerCase() === repo.name.toLowerCase(),
			),
	);
	const health = repo.prepSummary
		? computeLocalConventionHealth({
				repoKey: repo.repoKey,
				remoteUrl: repo.cloneUrl,
				prepSummary: repo.prepSummary,
				plansTruncated: repo.plansTruncated,
				plans: repo.plans,
			})
		: null;

	async function handleRedactionClick() {
		if (!repoKey || !onToggleRedaction || globalRedactSubjects || redactionBusy) return;
		setRedactionBusy(true);
		try {
			await onToggleRedaction(repoKey, !isPerRepoRedacted);
		} finally {
			setRedactionBusy(false);
		}
	}

	async function handleAutoFetchClick() {
		if (!repoKey || !onToggleAutoFetch || autoFetchBusy) return;
		setAutoFetchBusy(true);
		try {
			await onToggleAutoFetch(repoKey, !isAutoFetch);
		} finally {
			setAutoFetchBusy(false);
		}
	}

	return (
		<div className="flex flex-wrap items-center gap-2">
			<StatusBadge
				status={repo.syncStatus}
				aheadCount={repo.aheadCount}
				behindCount={repo.behindCount}
			/>
			{repo.defaultBehindOrigin !== null &&
				repo.defaultBehindOrigin !== undefined &&
				repo.defaultBehindOrigin > 0 && (
					<span className="rounded-full bg-warning/20 px-2 py-0.5 text-xs text-warning">
						{repo.defaultBranch} {repo.defaultBehindOrigin} behind origin
					</span>
				)}
			{health && (
				<span
					title={
						health.fixes.length > 0
							? `Convention health ${health.score}/100:\n- ${health.fixes.join("\n- ")}`
							: "Convention health 100/100: All checks passing"
					}
					className={cn(
						"inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
						health.score >= 85
							? "bg-success/15 text-success"
							: health.score >= 60
								? "bg-warning/20 text-warning"
								: "bg-muted text-muted-foreground",
					)}
				>
					<IconShieldCheck size={12} />
					Health {health.score}/100
				</span>
			)}
			{repoKey && onToggleRedaction && (
				<button
					type="button"
					disabled={globalRedactSubjects || redactionBusy}
					onClick={() => {
						void handleRedactionClick();
					}}
					title={
						globalRedactSubjects
							? "Global subject redaction is enabled in Settings"
							: "Toggle commit and stash subject redaction for this repository"
					}
					className={cn(
						"inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors",
						isRedacted
							? "border-primary/40 bg-primary/15 text-primary"
							: "border-border text-muted-foreground hover:text-foreground",
					)}
				>
					{isRedacted ? <IconEyeOff size={12} /> : <IconEye size={12} />}
					{isRedacted ? "Subjects redacted" : "Redact subjects"}
				</button>
			)}
			{repoKey && onToggleAutoFetch && (
				<button
					type="button"
					disabled={autoFetchBusy}
					onClick={() => {
						void handleAutoFetchClick();
					}}
					title="Toggle periodic light git fetch during scans for this repository"
					className={cn(
						"inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors",
						isAutoFetch
							? "border-primary/40 bg-primary/15 text-primary"
							: "border-border text-muted-foreground hover:text-foreground",
					)}
				>
					<IconRefresh size={12} />
					{isAutoFetch ? "Auto-fetch on" : "Auto-fetch"}
				</button>
			)}
		</div>
	);
}
