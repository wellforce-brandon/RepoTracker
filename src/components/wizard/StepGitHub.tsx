import { IconBrandGithub, IconCheck, IconLoader2, IconX } from "@tabler/icons-react";
import { useCallback, useMemo, useState } from "react";
import { setConfig } from "@/hooks/useConfig";
import { useGitHub } from "@/hooks/useGitHub";
import { normalizeGitUrl } from "@/lib/git-utils";
import {
	fetchGithubRepos,
	type GitHubRepo,
	type RepoEntryInfo,
	syncScannerSetupConfig,
} from "@/lib/tauri";

interface StepGitHubProps {
	onNext: () => void;
	onBack: () => void;
	setExcludedGithub: (excluded: string[]) => void;
	localRepos: RepoEntryInfo[];
}

export function StepGitHub({ onNext, onBack, setExcludedGithub, localRepos }: StepGitHubProps) {
	const { status, loading, refresh } = useGitHub();
	const [githubRepos, setGithubRepos] = useState<GitHubRepo[]>([]);
	const [excluded, setExcluded] = useState<Set<string>>(new Set());
	const [fetchingRepos, setFetchingRepos] = useState(false);
	const [reposFetched, setReposFetched] = useState(false);

	// Build set of normalized local remote URLs for matching
	const localRemoteUrls = useMemo(() => {
		const urls = new Set<string>();
		for (const repo of localRepos) {
			if (repo.remote_url) {
				urls.add(normalizeGitUrl(repo.remote_url));
			}
		}
		return urls;
	}, [localRepos]);

	const isLocalMatch = useCallback(
		(repo: GitHubRepo): boolean =>
			localRemoteUrls.has(normalizeGitUrl(repo.clone_url)) ||
			localRemoteUrls.has(normalizeGitUrl(repo.ssh_url)),
		[localRemoteUrls],
	);

	// Find the local folder name for a matched repo
	function localFolderName(repo: GitHubRepo): string | null {
		const normalized = normalizeGitUrl(repo.clone_url);
		for (const local of localRepos) {
			if (local.remote_url && normalizeGitUrl(local.remote_url) === normalized) {
				return local.name;
			}
		}
		return null;
	}

	// Sort: local matches first, then GitHub-only alphabetically
	const sortedRepos = useMemo(() => {
		return [...githubRepos].sort((a, b) => {
			const aLocal = isLocalMatch(a);
			const bLocal = isLocalMatch(b);
			if (aLocal && !bLocal) return -1;
			if (!aLocal && bLocal) return 1;
			return a.full_name.localeCompare(b.full_name);
		});
	}, [githubRepos, isLocalMatch]);

	const localMatchCount = githubRepos.filter(isLocalMatch).length;
	const githubOnlyCount = githubRepos.length - localMatchCount;

	async function handleContinue() {
		if (status?.username) {
			await setConfig("gh_username", status.username);
			try {
				await syncScannerSetupConfig({ personalOwners: [status.username] });
			} catch {
				// Best-effort sync to scanner config.json
			}
		}

		// Fetch repos if not already fetched
		if (!reposFetched && status?.authenticated) {
			setFetchingRepos(true);
			try {
				const repos = await fetchGithubRepos();
				setGithubRepos(repos);
				setReposFetched(true);
			} catch {
				// Fetch failed, proceed without GitHub repos
				onNext();
				return;
			} finally {
				setFetchingRepos(false);
			}
			return; // Show the repo list, don't proceed yet
		}

		// Repos already shown, save exclusions and proceed
		setExcludedGithub(githubRepos.filter((r) => excluded.has(r.html_url)).map((r) => r.html_url));
		onNext();
	}

	function skipGitHub() {
		onNext();
	}

	function toggleRepo(url: string) {
		setExcluded((prev) => {
			const next = new Set(prev);
			if (next.has(url)) {
				next.delete(url);
			} else {
				next.add(url);
			}
			return next;
		});
	}

	function toggleAll(selectAll: boolean) {
		if (selectAll) {
			setExcluded(new Set());
		} else {
			setExcluded(new Set(githubRepos.map((r) => r.html_url)));
		}
	}

	const selectedCount = githubRepos.length - excluded.size;

	return (
		<div className="flex flex-col">
			<h2 className="mb-2 text-xl font-bold">Connect to GitHub</h2>
			<p className="mb-6 text-sm text-muted-foreground">
				RepoTracker uses the GitHub CLI (gh) to fetch your remote repositories.
			</p>

			{loading ? (
				<div className="mb-6 flex items-center gap-2 rounded-lg border border-border bg-card p-4">
					<div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
					<span className="text-sm text-muted-foreground">Checking GitHub CLI...</span>
				</div>
			) : status?.authenticated ? (
				<div className="mb-6">
					<div className="rounded-lg border border-success/30 bg-success/10 p-4">
						<div className="mb-2 flex items-center gap-2">
							<IconCheck size={18} className="text-success" />
							<span className="font-medium">GitHub CLI is connected</span>
						</div>
						<p className="text-sm text-muted-foreground">
							Logged in as{" "}
							<span className="font-mono font-medium text-foreground">{status.username}</span>
						</p>
					</div>

					{/* Fetching state */}
					{fetchingRepos && (
						<div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
							<IconLoader2 size={16} className="animate-spin" />
							Fetching your GitHub repositories...
						</div>
					)}

					{/* Repo checklist */}
					{reposFetched && githubRepos.length > 0 && (
						<div className="mt-4 rounded-lg border border-border bg-card">
							<div className="flex items-center justify-between border-b border-border px-4 py-2">
								<span className="text-xs text-muted-foreground">
									{localMatchCount > 0 && <>{localMatchCount} matched to local repos · </>}
									{selectedCount} of {githubOnlyCount} GitHub-only selected
								</span>
								<button
									type="button"
									onClick={() => toggleAll(excluded.size > 0)}
									className="text-xs text-primary hover:underline"
								>
									{excluded.size > 0 ? "Select All" : "Deselect All"}
								</button>
							</div>
							<div className="max-h-56 overflow-auto px-2 py-1">
								{sortedRepos.map((repo) => {
									const matched = isLocalMatch(repo);
									const folder = matched ? localFolderName(repo) : null;
									return (
										<label
											key={repo.html_url}
											className={`flex items-center gap-2 rounded px-2 py-1 text-sm ${
												matched ? "cursor-default opacity-60" : "cursor-pointer hover:bg-muted"
											}`}
										>
											<input
												type="checkbox"
												checked={matched || !excluded.has(repo.html_url)}
												disabled={matched}
												onChange={() => !matched && toggleRepo(repo.html_url)}
												className="h-3.5 w-3.5 rounded border-border"
											/>
											<div className="min-w-0 flex-1">
												<span className="truncate font-mono text-xs">{repo.full_name}</span>
											</div>
											{matched && (
												<span className="shrink-0 rounded-full bg-success/20 px-2 py-0.5 text-[10px] font-medium text-success">
													Local{folder && folder !== repo.name ? ` · ${folder}` : ""}
												</span>
											)}
										</label>
									);
								})}
							</div>
						</div>
					)}
				</div>
			) : status?.installed ? (
				<div className="mb-6 rounded-lg border border-warning/30 bg-warning/10 p-4">
					<div className="mb-2 flex items-center gap-2">
						<IconX size={18} className="text-warning" />
						<span className="font-medium">GitHub CLI not authenticated</span>
					</div>
					<p className="mb-3 text-sm text-muted-foreground">
						Run{" "}
						<code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">gh auth login</code>{" "}
						in your terminal, then click refresh.
					</p>
					<button
						type="button"
						onClick={refresh}
						className="rounded-lg bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
					>
						Refresh Status
					</button>
				</div>
			) : (
				<div className="mb-6 rounded-lg border border-border bg-card p-4">
					<div className="mb-2 flex items-center gap-2">
						<IconBrandGithub size={18} className="text-muted-foreground" />
						<span className="font-medium">GitHub CLI not found</span>
					</div>
					<p className="text-sm text-muted-foreground">
						Install the GitHub CLI to sync remote repositories. You can skip this step and use local
						repos only.
					</p>
				</div>
			)}

			<div className="flex justify-between">
				<button
					type="button"
					onClick={onBack}
					className="rounded-lg px-4 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
				>
					Back
				</button>
				<div className="flex gap-2">
					<button
						type="button"
						onClick={skipGitHub}
						className="rounded-lg px-4 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
					>
						Skip
					</button>
					{status?.authenticated && (
						<button
							type="button"
							onClick={handleContinue}
							disabled={fetchingRepos}
							className="rounded-lg bg-primary px-6 py-2 font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
						>
							{reposFetched ? "Continue" : "Fetch Repos"}
						</button>
					)}
				</div>
			</div>
		</div>
	);
}
