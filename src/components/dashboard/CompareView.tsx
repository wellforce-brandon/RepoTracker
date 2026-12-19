import { IconEye, IconEyeOff, IconStarFilled } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { usePinnedRepos } from "@/hooks/usePinnedRepos";
import type { RepoRow } from "@/hooks/useRepos";
import { cn } from "@/lib/cn";
import {
	buildCompareGroups,
	countGithubOnlyRepos,
	filterMachinesForCompare,
	isCompareGroupPinned,
	type MachineReposInput,
	sortCompareGroupsWithPins,
} from "@/types/compare";
import { CompareTable } from "./CompareTable";

const HIDE_GITHUB_ONLY_KEY = "repotracker:compare:hideGithubOnly";

function readHideGithubOnlyPref(): boolean {
	try {
		return localStorage.getItem(HIDE_GITHUB_ONLY_KEY) !== "false";
	} catch {
		return true;
	}
}

interface CompareViewProps {
	machines: MachineReposInput[];
	query: string;
	loading: boolean;
	selectedRepoKey?: string | null;
	onSelectRepo: (repo: RepoRow, machineId: string) => void;
}

export function CompareView({
	machines,
	query,
	loading,
	selectedRepoKey,
	onSelectRepo,
}: CompareViewProps) {
	const [onlyDiff, setOnlyDiff] = useState(true);
	const [onlyPinned, setOnlyPinned] = useState(false);
	const [hideGithubOnly, setHideGithubOnly] = useState<boolean>(readHideGithubOnlyPref);
	const { pinnedKeys, toggleKeyPin, toggleRepoPin } = usePinnedRepos();

	const githubOnlyCount = useMemo(() => countGithubOnlyRepos(machines), [machines]);
	const effectiveMachines = useMemo(
		() => filterMachinesForCompare(machines, hideGithubOnly),
		[machines, hideGithubOnly],
	);
	const groups = useMemo(() => buildCompareGroups(effectiveMachines), [effectiveMachines]);
	const diffCount = useMemo(() => groups.filter((g) => g.differs).length, [groups]);
	const pinnedInViewCount = useMemo(
		() => groups.filter((g) => isCompareGroupPinned(g, pinnedKeys)).length,
		[groups, pinnedKeys],
	);
	const showOnlyPinned = onlyPinned && pinnedInViewCount > 0;

	function toggleHideGithubOnly() {
		setHideGithubOnly((prev) => {
			const next = !prev;
			try {
				localStorage.setItem(HIDE_GITHUB_ONLY_KEY, String(next));
			} catch {
				// Ignore storage failures
			}
			return next;
		});
	}

	const visible = useMemo(() => {
		const needle = query.trim().toLowerCase();
		const filtered = groups.filter((g) => {
			if (onlyDiff && !g.differs) return false;
			if (showOnlyPinned && !isCompareGroupPinned(g, pinnedKeys)) return false;
			if (!needle) return true;
			return (
				g.name.toLowerCase().includes(needle) ||
				g.repoKey.toLowerCase().includes(needle) ||
				g.entries.some((e) => (e.repo.currentBranch ?? "").toLowerCase().includes(needle))
			);
		});
		return sortCompareGroupsWithPins(filtered, pinnedKeys);
	}, [groups, onlyDiff, showOnlyPinned, query, pinnedKeys]);

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
			<div className="flex shrink-0 flex-wrap items-center gap-2">
				<div className="rt-sunken inline-flex gap-0.5 p-0.5">
					<button
						type="button"
						aria-pressed={onlyDiff}
						onClick={() => setOnlyDiff(true)}
						className={cn(
							"rounded-md px-2.5 py-1 text-xs font-semibold transition-colors",
							onlyDiff
								? "border border-[var(--accent-dim)] bg-[var(--raised)] text-[var(--accent-ink)]"
								: "border border-transparent text-[var(--text-3)] hover:text-[var(--text)]",
						)}
					>
						Diffs ({diffCount})
					</button>
					<button
						type="button"
						aria-pressed={!onlyDiff}
						onClick={() => setOnlyDiff(false)}
						className={cn(
							"rounded-md px-2.5 py-1 text-xs font-semibold transition-colors",
							!onlyDiff
								? "border border-[var(--accent-dim)] bg-[var(--raised)] text-[var(--accent-ink)]"
								: "border border-transparent text-[var(--text-3)] hover:text-[var(--text)]",
						)}
					>
						All ({groups.length})
					</button>
				</div>

				<button
					type="button"
					aria-pressed={hideGithubOnly}
					onClick={toggleHideGithubOnly}
					className={cn("rt-key min-h-[28px] text-xs", hideGithubOnly && "rt-key-active")}
				>
					{hideGithubOnly ? <IconEyeOff size={13} /> : <IconEye size={13} />}
					<span>
						GitHub-only {hideGithubOnly ? "hidden" : "shown"}
						{githubOnlyCount > 0 ? ` (${githubOnlyCount})` : ""}
					</span>
				</button>

				{pinnedInViewCount > 0 && (
					<button
						type="button"
						aria-pressed={showOnlyPinned}
						onClick={() => setOnlyPinned((prev) => !prev)}
						className={cn("rt-key min-h-[28px] text-xs", showOnlyPinned && "rt-key-active")}
					>
						<IconStarFilled size={12} />
						Pinned ({pinnedInViewCount})
					</button>
				)}
			</div>

			<CompareTable
				visible={visible}
				totalGroupCount={groups.length}
				shownMachines={machines.slice(0, 2)}
				loading={loading}
				selectedRepoKey={selectedRepoKey}
				pinnedKeys={pinnedKeys}
				resetKey={`${query}|${onlyDiff}|${showOnlyPinned}|${hideGithubOnly}`}
				onSelectRepo={onSelectRepo}
				onToggleRepoPin={toggleRepoPin}
				onToggleKeyPin={toggleKeyPin}
			/>
		</div>
	);
}
