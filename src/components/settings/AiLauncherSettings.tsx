import { IconCheck, IconRefresh, IconTerminal2, IconX } from "@tabler/icons-react";
import { useCallback, useEffect, useState } from "react";
import { useT3LauncherSettings } from "@/hooks/useT3LauncherSettings";
import { detectT3Launcher, type T3ModelOption, type T3Status } from "@/lib/tauri-t3";

function optionValue(opt: Pick<T3ModelOption, "provider" | "model">): string {
	return `${opt.provider}::${opt.model}`;
}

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

	async function persist(nextProvider: string, nextModel: string, nextAutoSave: boolean) {
		setError(null);
		setSaved(false);
		try {
			await save({ provider: nextProvider, model: nextModel, autoSaveHandoff: nextAutoSave });
			setSaved(true);
			window.setTimeout(() => setSaved(false), 2000);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		}
	}

	const modelOptions = status?.model_options ?? [];
	const currentSelectionValue =
		provider.trim() && model.trim() ? `${provider.trim()}::${model.trim()}` : "";
	const matchedPreset = modelOptions.some((o) => optionValue(o) === currentSelectionValue)
		? currentSelectionValue
		: "";
	const detectedDefaultLabel =
		status?.default_provider && status?.default_model
			? `${status.default_provider} / ${status.default_model}`
			: null;

	function handleSelectPreset(val: string) {
		if (!val) {
			setProvider("");
			setModel("");
			void persist("", "", autoSave);
			return;
		}
		const [nextProvider, nextModel] = val.split("::");
		if (!nextProvider || !nextModel) return;
		setProvider(nextProvider);
		setModel(nextModel);
		void persist(nextProvider, nextModel, autoSave);
	}

	return (
		<section className="space-y-3.5">
			<div className="flex items-start justify-between gap-3">
				<div>
					<h3 className="flex items-center gap-2 text-base font-semibold text-[var(--text)]">
						<IconTerminal2 size={17} className="text-[var(--accent-ink)]" />
						AI Launcher (T3 Code)
					</h3>
					<p className="text-xs text-[var(--text-2)]">
						Launch plan audits and pull handoffs directly into T3 Code on local or paired computers.
					</p>
				</div>
				<button
					type="button"
					disabled={checking}
					onClick={() => void checkT3()}
					className="rt-key min-h-[28px] shrink-0 px-2.5 text-xs"
				>
					<IconRefresh size={13} className={checking ? "animate-spin" : ""} />
					Re-detect
				</button>
			</div>

			<div className="rt-sunken space-y-1 p-3 text-xs">
				{status === null ? (
					<span className="text-[var(--text-3)]">Checking for local T3 Code CLI...</span>
				) : status.available ? (
					<>
						<div className="flex flex-wrap items-center gap-1.5 font-medium text-[var(--success)]">
							<IconCheck size={14} />
							<span>T3 Code detected ({status.source})</span>
							{status.version && (
								<span className="font-mono text-[11px] text-[var(--text-3)]">{status.version}</span>
							)}
						</div>
						{status.binary_path && (
							<div className="truncate font-mono text-[11px] text-[var(--text-3)]">
								{status.binary_path}
							</div>
						)}
						{detectedDefaultLabel && (
							<div className="pt-0.5 text-[11px] text-[var(--text-2)]">
								T3 global default:{" "}
								<span className="font-mono text-[var(--text)]">{detectedDefaultLabel}</span>
								{" · used automatically when a project has no default model."}
							</div>
						)}
					</>
				) : (
					<span className="text-[var(--warning)]">
						T3 Code CLI (`t3`) not found locally. Install T3 Code or set `T3_BIN` in your
						environment.
					</span>
				)}
			</div>

			<div className="rt-sunken space-y-3 p-3.5 text-xs">
				<label className="flex cursor-pointer items-center gap-2 font-medium text-[var(--text)]">
					<input
						type="checkbox"
						checked={autoSave}
						onChange={(e) => {
							const next = e.target.checked;
							setAutoSave(next);
							void persist(provider, model, next);
						}}
						className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
					/>
					Auto-save handoff markdown into the designated handoff folder before launching
				</label>

				{modelOptions.length > 0 && (
					<div className="space-y-1">
						<div className="flex items-center justify-between gap-2">
							<label htmlFor="t3-model-preset" className="font-medium text-[var(--text)]">
								Quick-pick model (detected from T3 Code)
							</label>
							{(provider || model) && (
								<button
									type="button"
									onClick={() => handleSelectPreset("")}
									className="inline-flex items-center gap-1 text-[11px] text-[var(--text-3)] hover:text-[var(--text)]"
								>
									<IconX size={11} />
									Use T3 default
								</button>
							)}
						</div>
						<select
							id="t3-model-preset"
							value={matchedPreset}
							onChange={(e) => handleSelectPreset(e.target.value)}
							className="rt-input w-full px-2.5 text-xs"
						>
							<option value="">
								{detectedDefaultLabel
									? `Automatic (project default, fallback to ${detectedDefaultLabel})`
									: "Automatic (use each project's T3 default)"}
							</option>
							{modelOptions.map((opt) => {
								const val = optionValue(opt);
								return (
									<option key={val} value={val}>
										{opt.label}
										{opt.is_default ? " [T3 default]" : ""}
									</option>
								);
							})}
						</select>
					</div>
				)}

				<div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
					<div className="space-y-1">
						<label htmlFor="t3-provider" className="block font-medium text-[var(--text)]">
							Provider override (optional)
						</label>
						<input
							id="t3-provider"
							type="text"
							value={provider}
							onChange={(e) => setProvider(e.target.value)}
							onBlur={() => {
								if ((provider.trim() && model.trim()) || (!provider.trim() && !model.trim())) {
									void persist(provider, model, autoSave);
								}
							}}
							placeholder={status?.default_provider ?? "e.g. claudeAgent or antigravity"}
							className="rt-input w-full px-2.5 font-mono text-xs"
						/>
					</div>
					<div className="space-y-1">
						<label htmlFor="t3-model" className="block font-medium text-[var(--text)]">
							Model override (optional)
						</label>
						<input
							id="t3-model"
							type="text"
							value={model}
							onChange={(e) => setModel(e.target.value)}
							onBlur={() => {
								if ((provider.trim() && model.trim()) || (!provider.trim() && !model.trim())) {
									void persist(provider, model, autoSave);
								}
							}}
							placeholder={status?.default_model ?? "e.g. claude-sonnet-5-5"}
							className="rt-input w-full px-2.5 font-mono text-xs"
						/>
					</div>
				</div>

				<div className="flex items-center justify-between gap-2 pt-0.5">
					<span className="text-[11px] text-[var(--text-3)]">
						Leave both blank for automatic detection, or set both to always use one model.
					</span>
					<button
						type="button"
						onClick={() => void persist(provider, model, autoSave)}
						className="rt-key-primary min-h-[28px] shrink-0 px-3 text-xs"
					>
						{saved ? "Saved" : "Save"}
					</button>
				</div>
				{error && <p className="text-xs text-[var(--danger)]">{error}</p>}
			</div>
		</section>
	);
}
