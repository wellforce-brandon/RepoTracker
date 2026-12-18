import { IconCheck, IconPlus, IconRefresh, IconTrash } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { workerGetConfig, workerSaveConfig } from "@/lib/tauri";
import type { WorkerConfig } from "@/types/worker";

interface AutoFetchSettingsSectionProps {
	onWorkerChanged?: () => Promise<void>;
}

export function AutoFetchSettingsSection({ onWorkerChanged }: AutoFetchSettingsSectionProps) {
	const [config, setConfig] = useState<WorkerConfig | null>(null);
	const [repos, setRepos] = useState<string[]>([]);
	const [intervalHours, setIntervalHours] = useState<number>(24);
	const [draftRepo, setDraftRepo] = useState("");
	const [saving, setSaving] = useState(false);
	const [saved, setSaved] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		void workerGetConfig()
			.then((cfg) => {
				setConfig(cfg);
				setRepos(cfg.auto_fetch_repos ?? []);
				setIntervalHours(cfg.auto_fetch_interval_hours ?? 24);
			})
			.catch((err) => setError(err instanceof Error ? err.message : String(err)));
	}, []);

	async function persist(nextRepos: string[], nextHours: number) {
		if (!config) return;
		setSaving(true);
		setError(null);
		setSaved(false);
		try {
			const updated = await workerSaveConfig({
				serverUrl: config.server_url,
				machineId: config.machine_id,
				displayName: config.display_name,
				redactSubjects: config.redact_subjects,
				redactedRepos: config.redacted_repos,
				allowRemoteActions: config.allow_remote_actions,
				autoFetchRepos: nextRepos,
				autoFetchIntervalHours: nextHours,
			});
			setConfig(updated);
			setRepos(updated.auto_fetch_repos ?? []);
			setIntervalHours(updated.auto_fetch_interval_hours ?? 24);
			setSaved(true);
			setTimeout(() => setSaved(false), 2000);
			await onWorkerChanged?.();
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setSaving(false);
		}
	}

	function handleAdd() {
		const clean = draftRepo.trim().toLowerCase();
		if (!clean || repos.includes(clean)) return;
		const next = [...repos, clean];
		setDraftRepo("");
		void persist(next, intervalHours);
	}

	function handleRemove(entry: string) {
		const next = repos.filter((r) => r !== entry);
		void persist(next, intervalHours);
	}

	return (
		<section className="space-y-3 rounded-lg border border-border bg-card p-5">
			<div className="flex items-center justify-between gap-2">
				<div>
					<h3 className="flex items-center gap-2 text-sm font-semibold">
						<IconRefresh size={16} className="text-primary" />
						Scheduled Light Fetch (Opt-In per Repo)
					</h3>
					<p className="mt-0.5 text-xs text-muted-foreground">
						Run a quiet git fetch during scans for chosen repositories once their last fetch is
						older than the interval below. Off by default for all other repos.
					</p>
				</div>
				{saved && (
					<span className="inline-flex items-center gap-1 text-xs text-success">
						<IconCheck size={14} />
						Saved
					</span>
				)}
			</div>

			{error && (
				<div className="rounded border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">
					{error}
				</div>
			)}

			<div className="flex items-center gap-3 text-xs">
				<label htmlFor="auto-fetch-hours" className="text-muted-foreground">
					Fetch interval (hours):
				</label>
				<select
					id="auto-fetch-hours"
					value={intervalHours}
					disabled={saving || !config}
					onChange={(e) => {
						const next = Number(e.target.value);
						setIntervalHours(next);
						void persist(repos, next);
					}}
					className="rounded border border-border bg-background px-2 py-1 text-xs text-foreground"
				>
					<option value={6}>Every 6 hours</option>
					<option value={12}>Every 12 hours</option>
					<option value={24}>Every 24 hours (Recommended)</option>
					<option value={72}>Every 3 days</option>
					<option value={168}>Weekly</option>
				</select>
			</div>

			<div className="flex gap-2">
				<input
					type="text"
					value={draftRepo}
					onChange={(e) => setDraftRepo(e.target.value)}
					onKeyDown={(e) => {
						if (e.key === "Enter") {
							e.preventDefault();
							handleAdd();
						}
					}}
					placeholder="repo_key or repo name (e.g. github.com/boardpandas/tcg)"
					className="flex-1 rounded border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-primary"
				/>
				<button
					type="button"
					disabled={saving || !draftRepo.trim()}
					onClick={handleAdd}
					className="inline-flex items-center gap-1 rounded bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
				>
					<IconPlus size={14} />
					Add
				</button>
			</div>

			{repos.length === 0 ? (
				<div className="text-xs text-muted-foreground">
					No repositories opted into scheduled light fetch yet.
				</div>
			) : (
				<div className="space-y-1">
					{repos.map((entry) => (
						<div
							key={entry}
							className="flex items-center justify-between rounded border border-border bg-background/60 px-2.5 py-1.5 font-mono text-xs"
						>
							<span className="truncate">{entry}</span>
							<button
								type="button"
								disabled={saving}
								onClick={() => handleRemove(entry)}
								aria-label={`Remove ${entry}`}
								className="rounded p-1 text-muted-foreground hover:text-destructive"
							>
								<IconTrash size={13} />
							</button>
						</div>
					))}
				</div>
			)}
		</section>
	);
}
