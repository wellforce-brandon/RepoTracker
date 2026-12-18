import { IconCheck, IconRefresh, IconTerminal2 } from "@tabler/icons-react";
import { useCallback, useEffect, useState } from "react";
import { useT3LauncherSettings } from "@/hooks/useT3LauncherSettings";
import { detectT3Launcher, type T3Status } from "@/lib/tauri-t3";

export function AiLauncherSettings() {
	const { settings, save } = useT3LauncherSettings();
	const [status, setStatus] = useState<T3Status | null>(null);
	const [checking, setChecking] = useState(false);
	const [provider, setProvider] = useState(settings.provider);
	const [model, setModel] = useState(settings.model);
	const [autoSave, setAutoSave] = useState(settings.autoSaveHandoff);
	const [saved, setSaved] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		setProvider(settings.provider);
		setModel(settings.model);
		setAutoSave(settings.autoSaveHandoff);
	}, [settings]);

	const checkT3 = useCallback(async () => {
		setChecking(true);
		try {
			setStatus(await detectT3Launcher());
		} catch (err) {
			setStatus({ available: false, binary_path: null, version: null, source: "error" });
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setChecking(false);
		}
	}, []);

	useEffect(() => {
		void checkT3();
	}, [checkT3]);

	async function handleSave(nextAutoSave = autoSave) {
		setError(null);
		setSaved(false);
		try {
			await save({ provider, model, autoSaveHandoff: nextAutoSave });
			setSaved(true);
			window.setTimeout(() => setSaved(false), 2000);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		}
	}

	return (
		<section className="space-y-4">
			<div className="flex items-start justify-between gap-3">
				<div>
					<h3 className="flex items-center gap-2 text-lg font-semibold">
						<IconTerminal2 size={18} className="text-primary" />
						AI Launcher (T3 Code)
					</h3>
					<p className="text-sm text-muted-foreground">
						Launch resolution handoffs directly into T3 Code on Colt-Shine and Pendragon.
					</p>
				</div>
				<button
					type="button"
					disabled={checking}
					onClick={() => void checkT3()}
					className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
				>
					<IconRefresh size={13} className={checking ? "animate-spin" : ""} />
					Re-detect
				</button>
			</div>

			<div className="rounded-lg border border-border bg-card p-3.5 text-xs">
				{status === null ? (
					<span className="text-muted-foreground">Checking for local T3 Code CLI...</span>
				) : status.available ? (
					<div className="space-y-1">
						<div className="flex items-center gap-1.5 font-medium text-success">
							<IconCheck size={14} />
							T3 Code detected ({status.source})
							{status.version && (
								<span className="font-mono text-[11px] text-muted-foreground">
									{status.version}
								</span>
							)}
						</div>
						{status.binary_path && (
							<div className="truncate font-mono text-[11px] text-muted-foreground">
								{status.binary_path}
							</div>
						)}
					</div>
				) : (
					<span className="text-warning">
						T3 Code CLI (`t3`) not found locally. Install T3 Code or set `T3_BIN` in your
						environment.
					</span>
				)}
			</div>

			<div className="space-y-3 rounded-lg border border-border bg-card p-4 text-xs">
				<label className="flex items-center gap-2 font-medium text-foreground">
					<input
						type="checkbox"
						checked={autoSave}
						onChange={(e) => {
							const next = e.target.checked;
							setAutoSave(next);
							void handleSave(next);
						}}
						className="h-3.5 w-3.5 rounded border-border accent-primary"
					/>
					Auto-save handoff markdown into the designated handoff folder before launching
				</label>

				<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
					<div>
						<label htmlFor="t3-provider" className="mb-1 block font-medium text-foreground">
							Provider override (optional)
						</label>
						<input
							id="t3-provider"
							type="text"
							value={provider}
							onChange={(e) => setProvider(e.target.value)}
							onBlur={() => void handleSave()}
							placeholder="Leave blank for T3 default"
							className="w-full rounded-lg border border-border bg-background px-3 py-1.5 font-mono text-xs text-foreground outline-none focus:border-primary"
						/>
					</div>
					<div>
						<label htmlFor="t3-model" className="mb-1 block font-medium text-foreground">
							Model override (optional)
						</label>
						<input
							id="t3-model"
							type="text"
							value={model}
							onChange={(e) => setModel(e.target.value)}
							onBlur={() => void handleSave()}
							placeholder="Leave blank for T3 default"
							className="w-full rounded-lg border border-border bg-background px-3 py-1.5 font-mono text-xs text-foreground outline-none focus:border-primary"
						/>
					</div>
				</div>

				<div className="flex items-center justify-between">
					<span className="text-[11px] text-muted-foreground">
						Leave both blank to use each project's default T3 Code model.
					</span>
					<button
						type="button"
						onClick={() => void handleSave()}
						className="rounded-lg bg-primary px-3 py-1 text-xs font-medium text-primary-foreground hover:bg-primary/90"
					>
						{saved ? "Saved" : "Save"}
					</button>
				</div>
				{error && <p className="text-xs text-destructive">{error}</p>}
			</div>
		</section>
	);
}
