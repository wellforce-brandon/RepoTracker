import { IconAlertTriangle, IconFolderOpen, IconRestore } from "@tabler/icons-react";
import { open } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useState } from "react";
import { scanDirectory } from "@/db/schema";
import { getConfig, setConfig } from "@/hooks/useConfig";
import { db } from "@/lib/drizzle-bridge";
import { checkSavedFilesDirWarning, getDefaultSavedFilesDir } from "@/lib/tauri-remote-plans";

interface SavedFilesSettingsCardProps {
	onSaved: () => void;
}

export function SavedFilesSettingsCard({ onSaved }: SavedFilesSettingsCardProps) {
	const [customDir, setCustomDir] = useState("");
	const [defaultDir, setDefaultDir] = useState("");
	const [warning, setWarning] = useState<string | null>(null);

	const runWarningCheck = useCallback(async (dirToCheck: string) => {
		try {
			const rows = await db.select().from(scanDirectory);
			const scanRoots = rows.map((r) => r.path);
			const msg = await checkSavedFilesDirWarning(dirToCheck, scanRoots);
			setWarning(msg);
		} catch {
			setWarning(null);
		}
	}, []);

	useEffect(() => {
		let cancelled = false;
		void Promise.all([
			getConfig("saved_files_dir"),
			getDefaultSavedFilesDir().catch(() => ""),
		]).then(([saved, fallback]) => {
			if (cancelled) return;
			const cleanSaved = saved?.trim() ?? "";
			setCustomDir(cleanSaved);
			setDefaultDir(fallback);
			void runWarningCheck(cleanSaved || fallback);
		});
		return () => {
			cancelled = true;
		};
	}, [runWarningCheck]);

	async function persistDir(nextDir: string) {
		const trimmed = nextDir.trim();
		setCustomDir(trimmed);
		await setConfig("saved_files_dir", trimmed);
		onSaved();
		void runWarningCheck(trimmed || defaultDir);
	}

	async function handleBrowse() {
		const selected = await open({
			directory: true,
			multiple: false,
			defaultPath: customDir || defaultDir || undefined,
		});
		if (typeof selected === "string" && selected.trim()) {
			await persistDir(selected);
		}
	}

	async function handleReset() {
		await persistDir("");
	}

	return (
		<div className="rt-sunken space-y-2 p-3 sm:col-span-2">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<label htmlFor="saved-files-dir" className="block text-xs font-semibold text-[var(--text)]">
					Saved remote files folder
				</label>
				{customDir && (
					<button
						type="button"
						onClick={() => void handleReset()}
						className="rt-key min-h-[24px] px-2 text-[11px]"
					>
						<IconRestore size={12} />
						Reset to Default
					</button>
				)}
			</div>

			<div className="flex flex-wrap items-center gap-2">
				<input
					id="saved-files-dir"
					type="text"
					value={customDir}
					onChange={(e) => setCustomDir(e.target.value)}
					onBlur={() => void persistDir(customDir)}
					placeholder={defaultDir || "Documents\\RepoTracker\\Files"}
					className="rt-input min-w-[220px] flex-1 px-2.5 font-mono"
				/>
				<button
					type="button"
					onClick={() => void handleBrowse()}
					className="rt-key shrink-0 px-2.5 text-xs"
				>
					<IconFolderOpen size={14} />
					Choose Folder
				</button>
			</div>

			<p className="text-[11px] text-[var(--text-3)]">
				Default:{" "}
				<span className="font-mono text-[var(--text-2)]">
					{defaultDir || "Documents\\RepoTracker\\Files"}
				</span>
				. Saved remote plans are read-only copies grouped by machine and repo so they never alter
				remote clones.
			</p>

			{warning && (
				<div className="flex items-start gap-2 rounded-md border border-[var(--warning)]/40 bg-[var(--warning)]/10 px-2.5 py-1.5 text-[11px] text-[var(--warning)]">
					<IconAlertTriangle size={14} className="mt-0.5 shrink-0" />
					<span>{warning}</span>
				</div>
			)}
		</div>
	);
}
