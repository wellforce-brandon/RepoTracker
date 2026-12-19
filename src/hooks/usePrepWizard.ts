import { useCallback, useEffect, useMemo, useState } from "react";
import { getConfig } from "@/hooks/useConfig";
import {
	prepBuildHandoff,
	prepLaunchT3,
	prepScanRepo,
	prepSetLocalOnly,
	workerFetchPrepStatus,
	workerUpdatePrepState,
} from "@/lib/tauri-prep";
import type {
	PrepHandoffBundle,
	PrepHandoffMode,
	PrepScanReport,
	WorkerPrepStateItem,
} from "@/types/prep";
import { type RepoState, workingTreeDirtyCount } from "@/types/snapshot";

export interface PrepRepoQueueItem {
	repo: RepoState;
	dirty: boolean;
	isSharedOrg: boolean;
	tier: 0 | 1 | 2;
	prepState: string;
	conventionVersion: number | null;
}

function isSharedOrgRepo(repo: RepoState, personalOwners: Set<string>): boolean {
	if (personalOwners.size === 0) return false;
	const key = repo.repo_key.toLowerCase();
	if (!key.startsWith("github.com/")) return false;
	const owner = key.slice("github.com/".length).split("/")[0] ?? "";
	return owner.length > 0 && !personalOwners.has(owner);
}

function defaultStateFromRepo(repo: RepoState, targetVersion: number): string {
	const prep = repo.prep_summary;
	if (!prep) return "not_started";
	if (prep.local_only) return "local_only";
	if (prep.config_present && (prep.convention_version ?? 0) >= targetVersion) {
		return "done_verified";
	}
	if (prep.config_present) return "upgrade_available";
	return "not_started";
}

export function usePrepWizard(params: {
	open: boolean;
	repos: RepoState[];
	workerConfigured: boolean;
	onRefreshLocalPlans?: () => Promise<void>;
}) {
	const { open, repos, workerConfigured, onRefreshLocalPlans } = params;
	const [workerStates, setWorkerStates] = useState<Map<string, WorkerPrepStateItem>>(new Map());
	const [personalOwners, setPersonalOwners] = useState<Set<string>>(() => new Set());
	const [targetVersion, setTargetVersion] = useState(1);
	const [selectedKey, setSelectedKey] = useState<string | null>(null);
	const [mode, setMode] = useState<PrepHandoffMode>("initial");
	const [scanReport, setScanReport] = useState<PrepScanReport | null>(null);
	const [bundle, setBundle] = useState<PrepHandoffBundle | null>(null);
	const [promptText, setPromptText] = useState("");
	const [loadingRepo, setLoadingRepo] = useState(false);
	const [actionBusy, setActionBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);

	const queue = useMemo<PrepRepoQueueItem[]>(() => {
		const items: PrepRepoQueueItem[] = repos
			.filter((r) => Boolean(r.path) && !r.error)
			.map((repo) => {
				const dirty = workingTreeDirtyCount(repo.working_tree) > 0 || repo.detached;
				const isSharedOrg = isSharedOrgRepo(repo, personalOwners);
				const tier: 0 | 1 | 2 = dirty ? 2 : isSharedOrg ? 1 : 0;
				const remote = workerStates.get(repo.repo_key.toLowerCase());
				const prepState = remote?.state ?? defaultStateFromRepo(repo, targetVersion);
				const conventionVersion =
					remote?.convention_version ?? repo.prep_summary?.convention_version ?? null;
				return { repo, dirty, isSharedOrg, tier, prepState, conventionVersion };
			});
		items.sort(
			(a, b) =>
				a.tier - b.tier ||
				a.repo.name.localeCompare(b.repo.name, undefined, { sensitivity: "base" }),
		);
		return items;
	}, [repos, workerStates, targetVersion, personalOwners]);

	const selectedItem = useMemo(
		() => queue.find((item) => item.repo.repo_key === selectedKey) ?? queue[0] ?? null,
		[queue, selectedKey],
	);

	// Load configured personal owners (gh_username + optional personal_owners)
	useEffect(() => {
		if (!open) return;
		let cancelled = false;
		void Promise.all([getConfig("gh_username"), getConfig("personal_owners")]).then(
			([ghUser, extra]) => {
				if (cancelled) return;
				const next = new Set<string>();
				if (ghUser?.trim()) next.add(ghUser.trim().toLowerCase());
				if (extra) {
					for (const part of extra.split(",")) {
						const clean = part.trim().toLowerCase();
						if (clean) next.add(clean);
					}
				}
				setPersonalOwners(next);
			},
		);
		return () => {
			cancelled = true;
		};
	}, [open]);

	// Load worker prep states on open and resume at next unprepped repo
	useEffect(() => {
		if (!open) return;
		let cancelled = false;
		async function init() {
			setError(null);
			setNotice(null);
			let remoteMap = new Map<string, WorkerPrepStateItem>();
			let target = 1;
			if (workerConfigured) {
				try {
					const res = await workerFetchPrepStatus();
					target = res.target_convention_version;
					remoteMap = new Map(res.repos.map((r) => [r.repo_key.toLowerCase(), r]));
				} catch {
					// Keep offline fallback silently
				}
			}
			if (cancelled) return;
			const [ghUser, extraOwners] = await Promise.all([
				getConfig("gh_username"),
				getConfig("personal_owners"),
			]);
			if (cancelled) return;
			const ownersSet = new Set<string>();
			if (ghUser?.trim()) ownersSet.add(ghUser.trim().toLowerCase());
			if (extraOwners) {
				for (const part of extraOwners.split(",")) {
					const clean = part.trim().toLowerCase();
					if (clean) ownersSet.add(clean);
				}
			}
			setPersonalOwners(ownersSet);
			setTargetVersion(target);
			setWorkerStates(remoteMap);

			const sorted = [...repos]
				.filter((r) => Boolean(r.path) && !r.error)
				.map((repo) => {
					const dirty = workingTreeDirtyCount(repo.working_tree) > 0 || repo.detached;
					const tier = dirty ? 2 : isSharedOrgRepo(repo, ownersSet) ? 1 : 0;
					const st =
						remoteMap.get(repo.repo_key.toLowerCase())?.state ?? defaultStateFromRepo(repo, target);
					return { repo, tier, st };
				})
				.sort(
					(a, b) =>
						a.tier - b.tier ||
						a.repo.name.localeCompare(b.repo.name, undefined, { sensitivity: "base" }),
				);

			const nextUnprepped =
				sorted.find((x) => x.st === "not_started" || x.st === "upgrade_available") ??
				sorted.find((x) => x.st === "skipped") ??
				sorted[0];
			if (nextUnprepped) {
				setSelectedKey(nextUnprepped.repo.repo_key);
				setMode(nextUnprepped.st === "upgrade_available" ? "upgrade" : "initial");
			}
		}
		void init();
		return () => {
			cancelled = true;
		};
	}, [open, repos, workerConfigured]);

	// Scan and build handoff whenever selected repo or mode changes
	useEffect(() => {
		if (!open || !selectedItem) return;
		let cancelled = false;
		const repoPath = selectedItem.repo.path;
		const fromVersion = selectedItem.conventionVersion ?? undefined;

		async function loadRepo() {
			setLoadingRepo(true);
			setError(null);
			try {
				const [report, built] = await Promise.all([
					prepScanRepo(repoPath),
					prepBuildHandoff(repoPath, mode, fromVersion),
				]);
				if (cancelled) return;
				setScanReport(report);
				setBundle(built);
				setPromptText(built.prompt);
			} catch (err) {
				if (cancelled) return;
				setError(err instanceof Error ? err.message : String(err));
			} finally {
				if (!cancelled) setLoadingRepo(false);
			}
		}
		void loadRepo();
		return () => {
			cancelled = true;
		};
	}, [open, selectedItem, mode]);

	const selectRepo = useCallback(
		(repoKey: string) => {
			setSelectedKey(repoKey);
			setNotice(null);
			const found = queue.find((q) => q.repo.repo_key === repoKey);
			if (found) {
				setMode(found.prepState === "upgrade_available" ? "upgrade" : "initial");
			}
		},
		[queue],
	);

	const advanceToNext = useCallback(() => {
		if (!selectedItem || queue.length === 0) return;
		const idx = queue.findIndex((q) => q.repo.repo_key === selectedItem.repo.repo_key);
		const next =
			queue
				.slice(idx + 1)
				.find((q) => q.prepState === "not_started" || q.prepState === "upgrade_available") ??
			queue[idx + 1] ??
			queue[0];
		if (next) selectRepo(next.repo.repo_key);
	}, [queue, selectedItem, selectRepo]);

	const persistState = useCallback(
		async (state: string, sentVia?: string, notes?: string) => {
			if (!selectedItem) return;
			const repoKey = selectedItem.repo.repo_key;
			const nowSecs = Math.floor(Date.now() / 1000);
			setWorkerStates((prev) => {
				const next = new Map(prev);
				next.set(repoKey.toLowerCase(), {
					repo_key: repoKey,
					state,
					convention_version: selectedItem.conventionVersion ?? 0,
					target_version: targetVersion,
					branch: bundle?.branch_name ?? null,
					sent_at: state === "handoff_sent" ? nowSecs : null,
					sent_via: sentVia ?? null,
					updated_at: nowSecs,
					notes: notes ?? null,
				});
				return next;
			});
			if (!workerConfigured) return;
			try {
				const saved = await workerUpdatePrepState({
					repoKey,
					state,
					branch: bundle?.branch_name,
					sentVia,
					conventionVersion: selectedItem.conventionVersion ?? 0,
					notes,
					questionsJson: scanReport ? JSON.stringify(scanReport.key_questions) : undefined,
				});
				setWorkerStates((prev) => {
					const next = new Map(prev);
					next.set(repoKey.toLowerCase(), saved);
					return next;
				});
			} catch (err) {
				setError(err instanceof Error ? err.message : String(err));
			}
		},
		[selectedItem, targetVersion, bundle, workerConfigured, scanReport],
	);

	const handleSendToT3 = useCallback(async () => {
		if (!selectedItem || !promptText.trim()) return;
		setActionBusy(true);
		setError(null);
		setNotice(null);
		try {
			const title = `Prep ${selectedItem.repo.name} (conventions v${targetVersion})`;
			const res = await prepLaunchT3(
				selectedItem.repo.path,
				selectedItem.repo.name,
				promptText,
				title,
			);
			if (res.clipboard_required) {
				await navigator.clipboard.writeText(promptText);
			}
			if (res.fallback_url) {
				window.open(res.fallback_url, "_blank", "noopener,noreferrer");
			}
			await persistState("handoff_sent", res.launched_via);
			setNotice(res.message);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setActionBusy(false);
		}
	}, [selectedItem, promptText, targetVersion, persistState]);

	const handleCopyHandoff = useCallback(async () => {
		if (!selectedItem || !promptText.trim()) return;
		setActionBusy(true);
		setError(null);
		try {
			await navigator.clipboard.writeText(promptText);
			await persistState("handoff_sent", "copy");
			setNotice("Handoff copied to clipboard and marked handoff_sent.");
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setActionBusy(false);
		}
	}, [selectedItem, promptText, persistState]);

	const handleLocalOnly = useCallback(async () => {
		if (!selectedItem) return;
		setActionBusy(true);
		setError(null);
		try {
			await prepSetLocalOnly(selectedItem.repo.repo_key, true);
			await persistState(
				"local_only",
				"desktop",
				"Configured local-only mode without editing repo files.",
			);
			setNotice(`Marked ${selectedItem.repo.name} as local-only (zero repo files touched).`);
			if (onRefreshLocalPlans) await onRefreshLocalPlans();
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setActionBusy(false);
		}
	}, [selectedItem, persistState, onRefreshLocalPlans]);

	const handleSkip = useCallback(async () => {
		setActionBusy(true);
		setError(null);
		try {
			await persistState("skipped", "desktop");
			advanceToNext();
		} finally {
			setActionBusy(false);
		}
	}, [persistState, advanceToNext]);

	return {
		queue,
		selectedItem,
		selectRepo,
		mode,
		setMode,
		scanReport,
		bundle,
		promptText,
		setPromptText,
		loadingRepo,
		actionBusy,
		error,
		notice,
		advanceToNext,
		handleSendToT3,
		handleCopyHandoff,
		handleLocalOnly,
		handleSkip,
	};
}
