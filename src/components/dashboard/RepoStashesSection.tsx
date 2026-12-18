import {
	IconArchive,
	IconCheck,
	IconChevronDown,
	IconChevronUp,
	IconEye,
	IconLoader2,
	IconTrash,
} from "@tabler/icons-react";
import { useState } from "react";
import { dropStash, inspectStash } from "@/lib/tauri-cleanup";
import type { StashInspection } from "@/types/cleanup";
import type { StashEntry } from "@/types/snapshot";

interface RepoStashesSectionProps {
	stashes: StashEntry[];
	localPath?: string | null;
	isRemote?: boolean;
	onReload?: () => Promise<void> | void;
}

function formatStashAge(unixSeconds: number): string {
	if (unixSeconds <= 0) return "";
	const diffSeconds = Math.max(0, Math.floor(Date.now() / 1000) - unixSeconds);
	const days = Math.floor(diffSeconds / 86400);
	if (days >= 1) return `${days}d ago`;
	const hours = Math.floor(diffSeconds / 3600);
	if (hours >= 1) return `${hours}h ago`;
	const minutes = Math.floor(diffSeconds / 60);
	return `${minutes}m ago`;
}

export function RepoStashesSection({
	stashes,
	localPath,
	isRemote = false,
	onReload,
}: RepoStashesSectionProps) {
	const [previews, setPreviews] = useState<Record<string, StashInspection>>({});
	const [openRef, setOpenRef] = useState<string | null>(null);
	const [loadingRef, setLoadingRef] = useState<string | null>(null);
	const [confirmDropRef, setConfirmDropRef] = useState<string | null>(null);
	const [droppingRef, setDroppingRef] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	if (stashes.length === 0) return null;

	const canActLocally = !isRemote && Boolean(localPath);

	async function handleTogglePreview(refName: string) {
		if (!localPath) return;
		if (openRef === refName) {
			setOpenRef(null);
			return;
		}
		setOpenRef(refName);
		if (previews[refName]) return;
		setLoadingRef(refName);
		setError(null);
		try {
			const info = await inspectStash(localPath, refName);
			setPreviews((prev) => ({ ...prev, [refName]: info }));
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setLoadingRef(null);
		}
	}

	async function handleConfirmDrop(stash: StashEntry) {
		if (!localPath) return;
		setDroppingRef(stash.ref_name);
		setError(null);
		setNotice(null);
		try {
			let sha = stash.sha ?? previews[stash.ref_name]?.sha ?? null;
			if (!sha) {
				const inspected = await inspectStash(localPath, stash.ref_name);
				sha = inspected.sha;
			}
			const outcome = await dropStash(localPath, stash.ref_name, sha);
			setConfirmDropRef(null);
			setOpenRef(null);
			setNotice(`Dropped ${outcome.ref_name} (${outcome.sha.slice(0, 7)})`);
			await onReload?.();
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setDroppingRef(null);
		}
	}

	return (
		<div>
			<span className="mb-2 flex items-center gap-1.5 text-xs font-medium uppercase text-muted-foreground">
				<IconArchive size={14} />
				Stashes ({stashes.length})
			</span>

			{notice && (
				<div className="mb-2 rounded border border-success/40 bg-success/10 px-2.5 py-1.5 text-[11px] text-success">
					{notice}
				</div>
			)}
			{error && (
				<div className="mb-2 rounded border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-[11px] text-destructive">
					{error}
				</div>
			)}

			<div className="space-y-1.5">
				{stashes.map((stash) => {
					const isOpen = openRef === stash.ref_name;
					const preview = previews[stash.ref_name];
					const isConfirming = confirmDropRef === stash.ref_name;
					const busy = droppingRef === stash.ref_name;

					return (
						<div
							key={stash.ref_name}
							className="rounded border border-border bg-card/60 px-2.5 py-2 text-xs"
						>
							<div className="flex items-center justify-between gap-2">
								<div className="flex items-center gap-1.5">
									<span className="font-mono font-medium">{stash.ref_name}</span>
									{stash.files_changed !== undefined && stash.files_changed !== null && (
										<span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
											{stash.files_changed}f +{stash.insertions ?? 0}/-{stash.deletions ?? 0}
										</span>
									)}
								</div>
								<div className="flex items-center gap-1.5">
									{stash.branch && (
										<span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
											{stash.branch}
										</span>
									)}
									<span className="text-[11px] text-muted-foreground">
										{formatStashAge(stash.created_at)}
									</span>
								</div>
							</div>

							<p className="mt-0.5 truncate text-[11px] text-muted-foreground">
								{stash.subject ?? "(subject redacted)"}
							</p>

							{stash.files && stash.files.length > 0 && (
								<div className="mt-1 flex flex-wrap gap-1">
									{stash.files.slice(0, 4).map((f) => (
										<span
											key={f}
											className="max-w-[180px] truncate rounded bg-muted/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
											title={f}
										>
											{f}
										</span>
									))}
									{stash.files.length > 4 && (
										<span className="text-[10px] text-muted-foreground">
											+{stash.files.length - 4} more
										</span>
									)}
								</div>
							)}

							{canActLocally && (
								<div className="mt-2 flex flex-wrap items-center gap-1.5">
									<button
										type="button"
										onClick={() => {
											void handleTogglePreview(stash.ref_name);
										}}
										className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
									>
										{loadingRef === stash.ref_name ? (
											<IconLoader2 size={12} className="animate-spin" />
										) : (
											<IconEye size={12} />
										)}
										Preview
										{isOpen ? <IconChevronUp size={11} /> : <IconChevronDown size={11} />}
									</button>

									{isConfirming ? (
										<>
											<button
												type="button"
												disabled={busy}
												onClick={() => {
													void handleConfirmDrop(stash);
												}}
												className="inline-flex items-center gap-1 rounded bg-destructive px-2 py-0.5 text-[11px] font-medium text-white hover:bg-destructive/90 disabled:opacity-50"
											>
												<IconCheck size={12} />
												{busy ? "Dropping..." : "Confirm Drop"}
											</button>
											<button
												type="button"
												disabled={busy}
												onClick={() => setConfirmDropRef(null)}
												className="rounded border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
											>
												Cancel
											</button>
										</>
									) : (
										<button
											type="button"
											disabled={droppingRef !== null}
											onClick={() => setConfirmDropRef(stash.ref_name)}
											className="inline-flex items-center gap-1 rounded border border-destructive/40 px-2 py-0.5 text-[11px] text-destructive hover:bg-destructive/10 disabled:opacity-50"
										>
											<IconTrash size={12} />
											Drop
										</button>
									)}
								</div>
							)}

							{isOpen && preview && (
								<div className="mt-2 space-y-1.5 border-t border-border/60 pt-2">
									{preview.stat && (
										<pre className="max-h-28 overflow-auto whitespace-pre-wrap rounded bg-background/80 p-2 font-mono text-[10px] text-muted-foreground">
											{preview.stat}
										</pre>
									)}
									{preview.diff && (
										<pre className="max-h-48 overflow-auto whitespace-pre rounded bg-background/80 p-2 font-mono text-[10px] text-foreground">
											{preview.diff}
										</pre>
									)}
									{preview.diff_truncated && (
										<div className="text-[10px] text-warning">Diff truncated at 64 KiB.</div>
									)}
								</div>
							)}
						</div>
					);
				})}
			</div>
		</div>
	);
}
