import { open } from "@tauri-apps/plugin-dialog";
import {
	IconChevronDown,
	IconChevronRight,
	IconFolder,
	IconPlus,
	IconTrash,
} from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { type RepoEntryInfo, listReposWithRemotes } from "@/lib/tauri";

interface StepDirectoriesProps {
	directories: string[];
	setDirectories: (dirs: string[]) => void;
	setExcludedLocal: (excluded: string[]) => void;
	setLocalRepos: (repos: RepoEntryInfo[]) => void;
	onNext: () => void;
	onBack: () => void;
}

interface DirInfo {
	path: string;
	repos: RepoEntryInfo[];
	excluded: Set<string>;
	loading: boolean;
	expanded: boolean;
}

export function StepDirectories({
	directories,
	setDirectories,
	setExcludedLocal,
	setLocalRepos,
	onNext,
	onBack,
}: StepDirectoriesProps) {
	const [dirInfos, setDirInfos] = useState<DirInfo[]>(
		directories.map((path) => ({
			path,
			repos: [],
			excluded: new Set(),
			loading: true,
			expanded: false,
		})),
	);
	const fetchedPaths = useRef(new Set<string>());

	useEffect(() => {
		for (const info of dirInfos) {
			if (info.loading && !fetchedPaths.current.has(info.path)) {
				fetchedPaths.current.add(info.path);
				listReposWithRemotes(info.path).then((repos) => {
					setDirInfos((prev) =>
						prev.map((d) =>
							d.path === info.path ? { ...d, repos, loading: false } : d,
						),
					);
				});
			}
		}
	}, [dirInfos]);

	// Sync exclusions and local repo list up to parent
	useEffect(() => {
		const allExcluded: string[] = [];
		const allLocal: RepoEntryInfo[] = [];
		for (const info of dirInfos) {
			for (const repo of info.repos) {
				if (info.excluded.has(repo.name)) {
					// Use OS path separator (backslash on Windows) to match Rust scanner paths
					const sep = info.path.includes("\\") ? "\\" : "/";
					allExcluded.push(`${info.path}${sep}${repo.name}`);
				} else {
					allLocal.push(repo);
				}
			}
		}
		setExcludedLocal(allExcluded);
		setLocalRepos(allLocal);
	}, [dirInfos, setExcludedLocal, setLocalRepos]);

	async function addDirectory() {
		const selected = await open({ directory: true, multiple: false });
		if (selected && typeof selected === "string") {
			if (directories.includes(selected)) return;
			setDirectories([...directories, selected]);
			setDirInfos((prev) => [
				...prev,
				{ path: selected, repos: [], excluded: new Set(), loading: true, expanded: false },
			]);
		}
	}

	function removeDirectory(path: string) {
		setDirectories(directories.filter((d) => d !== path));
		setDirInfos((prev) => prev.filter((d) => d.path !== path));
	}

	function toggleExpand(path: string) {
		setDirInfos((prev) =>
			prev.map((d) => (d.path === path ? { ...d, expanded: !d.expanded } : d)),
		);
	}

	function toggleRepo(dirPath: string, repoName: string) {
		setDirInfos((prev) =>
			prev.map((d) => {
				if (d.path !== dirPath) return d;
				const excluded = new Set(d.excluded);
				if (excluded.has(repoName)) {
					excluded.delete(repoName);
				} else {
					excluded.add(repoName);
				}
				return { ...d, excluded };
			}),
		);
	}

	function toggleAll(dirPath: string, selectAll: boolean) {
		setDirInfos((prev) =>
			prev.map((d) => {
				if (d.path !== dirPath) return d;
				return {
					...d,
					excluded: selectAll
						? new Set<string>()
						: new Set(d.repos.map((r) => r.name)),
				};
			}),
		);
	}

	return (
		<div className="flex flex-col">
			<h2 className="mb-2 text-xl font-bold">Where are your repos stored?</h2>
			<p className="mb-6 text-sm text-muted-foreground">
				Add directories that contain your Git repositories. Expand to
				selectively include or exclude repos.
			</p>

			<div className="mb-4 space-y-2">
				{dirInfos.map((info) => {
					const selectedCount = info.repos.length - info.excluded.size;
					return (
						<div
							key={info.path}
							className="rounded-lg border border-border bg-card"
						>
							{/* Directory header */}
							<div className="flex items-center gap-3 p-3">
								<IconFolder size={20} className="shrink-0 text-muted-foreground" />
								<div className="min-w-0 flex-1">
									<div className="truncate font-mono text-sm">{info.path}</div>
									<button
										type="button"
										onClick={() => toggleExpand(info.path)}
										className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
									>
										{info.loading ? (
											"Scanning..."
										) : (
											<>
												{info.expanded ? (
													<IconChevronDown size={12} />
												) : (
													<IconChevronRight size={12} />
												)}
												{selectedCount} of {info.repos.length} repo
												{info.repos.length === 1 ? "" : "s"} selected
											</>
										)}
									</button>
								</div>
								<button
									type="button"
									onClick={() => removeDirectory(info.path)}
									className="shrink-0 rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-destructive"
								>
									<IconTrash size={16} />
								</button>
							</div>

							{/* Expanded repo list */}
							{info.expanded && !info.loading && (
								<div className="border-t border-border">
									<div className="flex items-center justify-between px-4 py-1.5">
										<button
											type="button"
											onClick={() => toggleAll(info.path, info.excluded.size > 0)}
											className="text-xs text-primary hover:underline"
										>
											{info.excluded.size > 0 ? "Select All" : "Deselect All"}
										</button>
									</div>
									<div className="max-h-48 overflow-auto px-2 pb-2">
										{info.repos.map((repo) => (
											<label
												key={repo.name}
												className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-muted"
											>
												<input
													type="checkbox"
													checked={!info.excluded.has(repo.name)}
													onChange={() => toggleRepo(info.path, repo.name)}
													className="h-3.5 w-3.5 rounded border-border"
												/>
												<span className="truncate font-mono text-xs">
													{repo.name}
												</span>
											</label>
										))}
									</div>
								</div>
							)}
						</div>
					);
				})}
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
