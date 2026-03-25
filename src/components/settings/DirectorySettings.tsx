import { open } from "@tauri-apps/plugin-dialog";
import { eq } from "drizzle-orm";
import { IconFolder, IconPlus, IconTrash } from "@tabler/icons-react";
import { useCallback, useEffect, useState } from "react";
import { db } from "@/lib/drizzle-bridge";
import { scanDirectory } from "@/db/schema";

interface DirectorySettingsProps {
	onReload: () => Promise<void>;
}

interface DirEntry {
	id: number;
	path: string;
	enabled: boolean;
}

export function DirectorySettings({ onReload }: DirectorySettingsProps) {
	const [dirs, setDirs] = useState<DirEntry[]>([]);

	const loadDirs = useCallback(async () => {
		const rows = await db.select().from(scanDirectory);
		setDirs(rows.map((r) => ({ id: r.id, path: r.path, enabled: r.enabled })));
	}, []);

	useEffect(() => {
		loadDirs();
	}, [loadDirs]);

	async function addDirectory() {
		const selected = await open({ directory: true, multiple: false });
		if (selected && typeof selected === "string") {
			await db.insert(scanDirectory).values({
				path: selected,
				addedAt: new Date().toISOString(),
			});
			await loadDirs();
		}
	}

	async function removeDirectory(id: number) {
		await db.delete(scanDirectory).where(eq(scanDirectory.id, id));
		await loadDirs();
		await onReload();
	}

	return (
		<section>
			<h3 className="mb-1 text-lg font-semibold">Scan Directories</h3>
			<p className="mb-4 text-sm text-muted-foreground">
				Directories containing your Git repositories.
			</p>

			<div className="space-y-2">
				{dirs.map((dir) => (
					<div
						key={dir.id}
						className="flex items-center gap-3 rounded-lg border border-border bg-card p-3"
					>
						<IconFolder size={18} className="shrink-0 text-muted-foreground" />
						<span className="flex-1 truncate font-mono text-sm">{dir.path}</span>
						<button
							type="button"
							onClick={() => removeDirectory(dir.id)}
							className="shrink-0 rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-destructive"
						>
							<IconTrash size={16} />
						</button>
					</div>
				))}
			</div>

			<button
				type="button"
				onClick={addDirectory}
				className="mt-3 flex items-center gap-2 rounded-lg border border-dashed border-border px-4 py-2 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
			>
				<IconPlus size={16} />
				Add Directory
			</button>
		</section>
	);
}
