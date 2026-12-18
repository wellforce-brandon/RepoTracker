import {
	IconCheck,
	IconChevronDown,
	IconChevronUp,
	IconExternalLink,
	IconFolderPlus,
	IconLoader2,
	IconSparkles,
	IconTerminal2,
} from "@tabler/icons-react";
import { useState } from "react";
import { useHandoffDir } from "@/hooks/useHandoffDir";
import type { RepoRow } from "@/hooks/useRepos";
import { type QueueRemoteT3HandoffArgs, useT3HandoffLaunch } from "@/hooks/useT3HandoffLaunch";
import { buildRepoHandoffMarkdown } from "@/lib/repo-handoff";
import { saveRepoHandoffFile } from "@/lib/tauri";
import { openT3Link } from "@/lib/tauri-t3";

interface PullHandoffBarProps {
	repo: RepoRow;
	machineId?: string;
	machineName?: string;
	machineOs?: string;
	handoffDir?: string;
	compact?: boolean;
	onQueueRemoteT3Handoff?: (args: QueueRemoteT3HandoffArgs) => Promise<unknown>;
}

export function PullHandoffBar({
	repo,
	machineId,
	machineName,
	machineOs,
	handoffDir,
	compact = false,
	onQueueRemoteT3Handoff,
}: PullHandoffBarProps) {
	const effectiveDir = useHandoffDir(handoffDir);
	const t3 = useT3HandoffLaunch({
		repo,
		machineId,
		machineName,
		machineOs,
		effectiveDir,
		onQueueRemoteT3Handoff,
	});
	const [copied, setCopied] = useState(false);
	const [saving, setSaving] = useState(false);
	const [savedNotice, setSavedNotice] = useState<string | null>(null);
	const [previewOpen, setPreviewOpen] = useState(false);
	const [actionError, setActionError] = useState<string | null>(null);

	const canSaveLocally = !repo.isRemote && Boolean(repo.localPath);

	async function handleCopy(event: React.MouseEvent<HTMLButtonElement>) {
		event.stopPropagation();
		setActionError(null);
		const markdown = buildRepoHandoffMarkdown({
			repo,
			machineId,
			machineName,
			machineOs,
			handoffDir: effectiveDir,
		});
		try {
			await navigator.clipboard.writeText(markdown);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 2500);
		} catch (err) {
			setActionError(err instanceof Error ? err.message : String(err));
		}
	}

	async function handleSave() {
		if (!repo.localPath || saving) return;
		setSaving(true);
		setActionError(null);
		setSavedNotice(null);
		const markdown = buildRepoHandoffMarkdown({
			repo,
			machineId,
			machineName,
			machineOs,
			handoffDir: effectiveDir,
		});
		try {
			const res = await saveRepoHandoffFile({
				path: repo.localPath,
				repoName: repo.name,
				handoffDir: effectiveDir,
				content: markdown,
			});
			setSavedNotice(
				res.created_dir
					? `Created ${effectiveDir}/ and saved ${res.relative_path}`
					: `Saved ${res.relative_path}`,
			);
		} catch (err) {
			setActionError(err instanceof Error ? err.message : String(err));
		} finally {
			setSaving(false);
		}
	}

	if (compact) {
		return (
			<div className="flex shrink-0 flex-col items-end gap-1">
				<div className="flex items-center gap-1.5">
					{t3.canLaunch && (
						<button
							type="button"
							disabled={t3.launching}
							onClick={(e) => {
								void t3.launch(e);
							}}
							title={
								repo.isRemote
									? `Queue T3 Code handoff on ${machineName ?? machineId}`
									: "Launch a T3 Code handoff thread in this repo"
							}
							className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-success/40 bg-success/10 px-2 py-1 text-[11px] font-medium text-success transition-colors hover:bg-success/20 disabled:opacity-50"
						>
							{t3.launching ? (
								<IconLoader2 size={12} className="animate-spin" />
							) : (
								<IconTerminal2 size={12} />
							)}
							{t3.launching ? "Launching..." : t3.notice ? "Sent to T3" : "Run in T3 Code"}
						</button>
					)}
					<button
						type="button"
						onClick={(e) => {
							void handleCopy(e);
						}}
						title={`Copy AI resolution handoff targeting ${effectiveDir}/`}
						className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-primary/40 bg-primary/10 px-2 py-1 text-[11px] font-medium text-primary transition-colors hover:bg-primary/20"
					>
						{copied ? <IconCheck size={12} /> : <IconSparkles size={12} />}
						{copied ? "Copied!" : "AI handoff to resolve"}
					</button>
				</div>
				{t3.threadLink && (
					<button
						type="button"
						onClick={(e) => {
							e.stopPropagation();
							void openT3Link(t3.threadLink ?? "");
						}}
						className="inline-flex items-center gap-1 text-[10px] text-primary hover:underline"
					>
						<IconExternalLink size={10} />
						Open thread
					</button>
				)}
				{t3.error && (
					<span className="max-w-52 truncate text-[10px] text-destructive">{t3.error}</span>
				)}
				{actionError && <span className="text-[10px] text-destructive">Copy failed</span>}
			</div>
		);
	}

	const previewMarkdown = previewOpen
		? buildRepoHandoffMarkdown({
				repo,
				machineId,
				machineName,
				machineOs,
				handoffDir: effectiveDir,
			})
		: null;

	return (
		<div className="space-y-2 border-t border-border/60 pt-2.5">
			<div className="flex flex-wrap items-center gap-2">
				{t3.canLaunch && (
					<button
						type="button"
						disabled={t3.launching}
						onClick={(e) => {
							void t3.launch(e);
						}}
						className="inline-flex items-center gap-1.5 rounded bg-success px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-success/90 disabled:opacity-50"
					>
						{t3.launching ? (
							<IconLoader2 size={14} className="animate-spin" />
						) : (
							<IconTerminal2 size={14} />
						)}
						{t3.launching ? "Launching..." : "Run in T3 Code"}
					</button>
				)}
				<button
					type="button"
					onClick={(e) => {
						void handleCopy(e);
					}}
					className="inline-flex items-center gap-1.5 rounded bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
				>
					{copied ? <IconCheck size={14} /> : <IconSparkles size={14} />}
					{copied ? "Copied to clipboard!" : "AI handoff to resolve"}
				</button>
				{canSaveLocally && (
					<button
						type="button"
						disabled={saving}
						onClick={() => {
							void handleSave();
						}}
						title={`Create ${effectiveDir}/ if missing and save this handoff file`}
						className="inline-flex items-center gap-1 rounded border border-border px-2.5 py-1.5 text-xs text-foreground transition-colors hover:bg-muted disabled:opacity-50"
					>
						<IconFolderPlus size={13} />
						{saving ? "Saving..." : `Save to ${effectiveDir}`}
					</button>
				)}
				<button
					type="button"
					onClick={() => setPreviewOpen((prev) => !prev)}
					className="inline-flex items-center gap-1 rounded border border-border px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
				>
					{previewOpen ? <IconChevronUp size={13} /> : <IconChevronDown size={13} />}
					{previewOpen ? "Hide preview" : "Preview"}
				</button>
			</div>

			{t3.notice && (
				<div className="flex flex-wrap items-center gap-2 text-[11px] text-success">
					<span>{t3.notice}</span>
					{t3.threadLink && (
						<button
							type="button"
							onClick={() => void openT3Link(t3.threadLink ?? "")}
							className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
						>
							<IconExternalLink size={12} />
							Open thread
						</button>
					)}
				</div>
			)}
			{t3.error && <div className="text-[11px] text-destructive">{t3.error}</div>}
			{savedNotice && <div className="text-[11px] text-success">{savedNotice}</div>}
			{actionError && <div className="text-[11px] text-destructive">{actionError}</div>}

			{previewMarkdown && (
				<pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded border border-border bg-background/80 p-2.5 font-mono text-[10px] leading-relaxed text-muted-foreground">
					{previewMarkdown}
				</pre>
			)}
		</div>
	);
}
