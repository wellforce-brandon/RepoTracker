import { open } from "@tauri-apps/plugin-dialog";
import { IconFolder, IconPlus, IconTrash } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { countReposInDirectory } from "@/lib/tauri";

interface StepDirectoriesProps {
	directories: string[];
	setDirectories: (dirs: string[]) => void;
	onNext: () => void;
	onBack: () => void;
}

interface DirInfo {
	path: string;
	repoCount: number | null;
}

export function StepDirectories({
	directories,
	setDirectories,
	onNext,
	onBack,
}: StepDirectoriesProps) {
	const [dirInfos, setDirInfos] = useState<DirInfo[]>(
		directories.map((path) => ({ path, repoCount: null })),
	);
	const fetchedPaths = useRef(new Set<string>());

	useEffect(() => {
		for (const info of dirInfos) {
			if (info.repoCount === null && !fetchedPaths.current.has(info.path)) {
				fetchedPaths.current.add(info.path);
				countReposInDirectory(info.path).then((count) => {
					setDirInfos((prev) =>
						prev.map((d) => (d.path === info.path ? { ...d, repoCount: count } : d)),
					);
				});
			}
		}
	}, [dirInfos]);

	async function addDirectory() {
		const selected = await open({ directory: true, multiple: false });
		if (selected && typeof selected === "string") {
			if (directories.includes(selected)) return;
			setDirectories([...directories, selected]);
			setDirInfos((prev) => [...prev, { path: selected, repoCount: null }]);
		}
	}

	function removeDirectory(path: string) {
		setDirectories(directories.filter((d) => d !== path));
		setDirInfos((prev) => prev.filter((d) => d.path !== path));
	}

	return (
		<div className="flex flex-col">
			<h2 className="mb-2 text-xl font-bold">Where are your repos stored?</h2>
			<p className="mb-6 text-sm text-muted-foreground">
				Add directories that contain your Git repositories. RepoTracker will scan
				for repos in the immediate subdirectories.
			</p>

			<div className="mb-4 space-y-2">
				{dirInfos.map((info) => (
					<div
						key={info.path}
						className="flex items-center gap-3 rounded-lg border border-border bg-card p-3"
					>
						<IconFolder size={20} className="shrink-0 text-muted-foreground" />
						<div className="min-w-0 flex-1">
							<div className="truncate font-mono text-sm">{info.path}</div>
							<div className="text-xs text-muted-foreground">
								{info.repoCount === null
									? "Counting..."
									: `${info.repoCount} repo${info.repoCount === 1 ? "" : "s"} found`}
							</div>
						</div>
						<button
							type="button"
							onClick={() => removeDirectory(info.path)}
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
				className="mb-6 flex items-center gap-2 rounded-lg border border-dashed border-border px-4 py-2.5 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
			>
				<IconPlus size={16} />
				Add Directory
			</button>

			{directories.length === 0 && (
				<p className="mb-4 text-sm text-warning">
					Add at least one directory to continue.
				</p>
			)}

			<div className="flex justify-between">
				<button
					type="button"
					onClick={onBack}
					className="rounded-lg px-4 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
				>
					Back
				</button>
				<button
					type="button"
					onClick={onNext}
					disabled={directories.length === 0}
					className="rounded-lg bg-primary px-6 py-2 font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
				>
					Next
				</button>
			</div>
		</div>
	);
}
