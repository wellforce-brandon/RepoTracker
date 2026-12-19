import { IconGitBranch } from "@tabler/icons-react";
import { useMemo, useRef } from "react";
import { PagerFooter } from "@/components/ui/PagerFooter";
import { usePagedTable } from "@/hooks/usePagedTable";
import type { RepoRow } from "@/hooks/useRepos";
import { buildNamedPageKeys } from "@/lib/pagination";
import {
	type CompareDiffReason,
	type CompareGroup,
	isCompareGroupPinned,
	isGithubOnlyRepo,
	type MachineReposInput,
} from "@/types/compare";
import { PinRepoButton } from "./PinRepoButton";
import { StatusBadge } from "./StatusBadge";

const REASON_LABELS: Record<CompareDiffReason, string> = {
	branch: "branch",
	commit: "commit",
	unpushed: "unpushed",
	dirty: "dirty",
	stashes: "stashes",
	missing: "missing",
};

interface CompareTableProps {
	visible: CompareGroup[];
	totalGroupCount: number;
	shownMachines: MachineReposInput[];
	loading: boolean;
	selectedRepoKey?: string | null;
	pinnedKeys: Set<string>;
	resetKey: string;
	onSelectRepo: (repo: RepoRow, machineId: string) => void;
	onToggleRepoPin: (repo: RepoRow) => void;
	onToggleKeyPin: (repoKey: string) => void;
}

export function CompareTable({
	visible,
	totalGroupCount,
	shownMachines,
	loading,
	selectedRepoKey,
	pinnedKeys,
	resetKey,
	onSelectRepo,
	onToggleRepoPin,
	onToggleKeyPin,
}: CompareTableProps) {
	const wrapRef = useRef<HTMLDivElement>(null);
	const rowHeight =
		typeof document !== "undefined" &&
		document.documentElement.getAttribute("data-density") === "compact"
			? 40
			: 48;
	const pager = usePagedTable({
		containerRef: wrapRef,
		totalItems: visible.length,
		rowHeight,
		resetKey,
	});
	const pageKeys = useMemo(
		() => buildNamedPageKeys(visible, pager.pageSize, (g) => g.name, "alpha"),
		[visible, pager.pageSize],
	);
	const pageRows = visible.slice(pager.startIndex, pager.endIndex);

	return (
		<div className="rt-panel flex min-h-0 flex-1 flex-col overflow-hidden">
			<div ref={wrapRef} onWheel={pager.onWheel} className="min-h-0 flex-1 overflow-hidden">
				<table className="rt-table">
					<thead>
						<tr>
							<th className="rt-sort-active" style={{ width: "32%" }}>
								Repository
							</th>
							{shownMachines.map((m) => (
								<th key={m.machineId} style={{ width: "26%" }}>
									{m.displayName}
								</th>
							))}
							<th style={{ width: "16%" }}>Diff</th>
						</tr>
					</thead>
					<tbody>
						{loading && totalGroupCount === 0 ? (
							<tr>
								<td
									colSpan={2 + shownMachines.length}
									className="py-10 text-center text-[var(--text-3)]"
								>
									Loading cross-machine repository data...
								</td>
							</tr>
						) : pageRows.length === 0 ? (
							<tr>
								<td
									colSpan={2 + shownMachines.length}
									className="py-10 text-center text-[var(--text-3)]"
								>
									No repositories match the current filter.
								</td>
							</tr>
						) : (
							pageRows.map((group) => {
								const pinned = isCompareGroupPinned(group, pinnedKeys);
								const primaryEntry = group.entries[0];
								const spineColor =
									group.missingMachines.length > 0
										? "var(--danger)"
										: group.differs
											? "var(--warning)"
											: "var(--success)";
								return (
									<tr
										key={group.repoKey}
										aria-selected={selectedRepoKey === group.repoKey}
										onClick={() => {
											if (primaryEntry) onSelectRepo(primaryEntry.repo, primaryEntry.machineId);
										}}
									>
										<td>
											<div className="flex min-w-0 items-center gap-2">
												<span
													className="h-6 w-1 shrink-0 rounded-full"
													style={{ background: spineColor }}
												/>
												<PinRepoButton
													pinned={pinned}
													repoName={group.name}
													size={13}
													onToggle={() => {
														const preferredRepo =
															group.entries.find((e) => !isGithubOnlyRepo(e.repo))?.repo ??
															primaryEntry?.repo;
														if (preferredRepo) onToggleRepoPin(preferredRepo);
														else onToggleKeyPin(group.repoKey);
													}}
												/>
												<div className="min-w-0">
													<div className="truncate font-semibold text-[var(--text)]">
														{group.name}
													</div>
													<div className="truncate font-mono text-[10px] text-[var(--text-3)]">
														{group.repoKey}
													</div>
												</div>
											</div>
										</td>
										{shownMachines.map((m) => {
											const entry = group.entries.find((e) => e.machineId === m.machineId);
											if (!entry) {
												return (
													<td key={m.machineId}>
														<span className="font-mono text-[11px] text-[var(--text-3)]">
															absent
														</span>
													</td>
												);
											}
											return (
												<td key={m.machineId}>
													<button
														type="button"
														onClick={(e) => {
															e.stopPropagation();
															onSelectRepo(entry.repo, entry.machineId);
														}}
														className="flex w-full min-w-0 items-center gap-1.5 text-left"
													>
														<IconGitBranch size={11} className="shrink-0 text-[var(--text-3)]" />
														<span className="truncate font-mono text-[11px]">
															{entry.repo.currentBranch ?? "-"}
														</span>
														<StatusBadge
															status={entry.repo.syncStatus}
															aheadCount={entry.repo.aheadCount}
															behindCount={entry.repo.behindCount}
														/>
													</button>
												</td>
											);
										})}
										<td>
											<div className="flex flex-wrap gap-1">
												{group.diffReasons.slice(0, 2).map((reason) => (
													<span
														key={reason}
														className="rounded-full border border-[var(--warning)]/35 bg-[var(--warning)]/15 px-1.5 py-0.5 font-mono text-[10px] text-[var(--warning)]"
													>
														{REASON_LABELS[reason]}
													</span>
												))}
												{!group.differs && (
													<span className="rounded-full border border-[var(--success)]/35 bg-[var(--success)]/15 px-1.5 py-0.5 font-mono text-[10px] text-[var(--success)]">
														match
													</span>
												)}
											</div>
										</td>
									</tr>
								);
							})
						)}
					</tbody>
				</table>
			</div>
			<PagerFooter
				page={pager.page}
				totalPages={pager.totalPages}
				totalItems={visible.length}
				startIndex={pager.startIndex}
				endIndex={pager.endIndex}
				pageKeys={pageKeys}
				onPageChange={pager.setPage}
			/>
		</div>
	);
}
