import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getConfig } from "@/hooks/useConfig";
import {
	buildHostOptions,
	formatRemotePlanError,
	isGitHubBackedRepoKey,
	pickDefaultRemoteHost,
	type RemotePlanHostOption,
} from "@/lib/remote-plan-helpers";
import { type FetchedPlanPayload, fetchRemotePlanTransport } from "@/lib/remote-plan-transport";
import { workerCancelRemoteJob } from "@/lib/tauri-jobs";
import {
	getDefaultSavedFilesDir,
	openSavedPlanFile,
	type RemotePlanLocalCopy,
	readRemotePlanCopy,
	revealSavedPlanFolder,
	saveRemotePlanCopy,
} from "@/lib/tauri-remote-plans";
import type { GroupedPlanItem } from "@/types/plans";
import type { WorkerMachineSummary } from "@/types/worker";

export interface RemotePlanFetchState {
	viewerCopy: RemotePlanLocalCopy | null;
	savedCopy: RemotePlanLocalCopy | null;
	isSavedLocally: boolean;
	isStale: boolean;
	busy: boolean;
	busyAction: "view" | "save" | "refresh" | null;
	statusText: string | null;
	notice: string | null;
	error: string | null;
	openingApp: boolean;
	revealingFolder: boolean;
	selectedMachineId: string | null;
	selectedMachineName: string;
	hostOptions: RemotePlanHostOption[];
	canUseGitHubFastPath: boolean;
	setSelectedMachineId: (machineId: string) => void;
	fetchAndView: () => Promise<void>;
	saveLocally: () => Promise<void>;
	refreshCopy: (opts?: { forceRemoteHost?: boolean }) => Promise<void>;
	openSavedInApp: () => Promise<void>;
	revealInFolder: () => Promise<void>;
	cancelFetch: () => Promise<void>;
}

export function useRemotePlanFetch(args: {
	group: GroupedPlanItem | null;
	canOpenLocal: boolean;
	machines: WorkerMachineSummary[];
	onOpenViewer?: () => void;
}): RemotePlanFetchState {
	const { group, canOpenLocal, machines, onOpenViewer } = args;
	const [savedCopy, setSavedCopy] = useState<RemotePlanLocalCopy | null>(null);
	const [cachedCopy, setCachedCopy] = useState<RemotePlanLocalCopy | null>(null);
	const [defaultSavedDir, setDefaultSavedDir] = useState<string>("");
	const [selectedMachineId, setSelectedMachineId] = useState<string | null>(null);
	const [busyAction, setBusyAction] = useState<"view" | "save" | "refresh" | null>(null);
	const [statusText, setStatusText] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [openingApp, setOpeningApp] = useState(false);
	const [revealingFolder, setRevealingFolder] = useState(false);

	const abortRef = useRef<AbortController | null>(null);
	const activeJobIdRef = useRef<string | null>(null);

	const hostOptions = useMemo(
		() => (group ? buildHostOptions(group, machines) : []),
		[group, machines],
	);
	const defaultHost = useMemo(
		() => (group ? pickDefaultRemoteHost(hostOptions, group.primaryMachineId) : null),
		[group, hostOptions],
	);
	const activeHost = useMemo(() => {
		if (hostOptions.length === 0) return null;
		if (selectedMachineId) {
			const exact = hostOptions.find((h) => h.machineId === selectedMachineId);
			if (exact) return exact;
		}
		return defaultHost ?? hostOptions[0] ?? null;
	}, [defaultHost, hostOptions, selectedMachineId]);

	const activeMachineId = activeHost?.machineId ?? group?.primaryMachineId ?? null;
	const activeMachineName = activeHost?.displayName ?? activeMachineId ?? "remote host";

	// Reset selection & abort any running fetch when switching plans
	const resetKey = `${group?.groupKey ?? ""}|${canOpenLocal ? "1" : "0"}|${defaultHost?.machineId ?? ""}`;
	useEffect(() => {
		if (!resetKey) return;
		abortRef.current?.abort();
		abortRef.current = null;
		activeJobIdRef.current = null;
		setBusyAction(null);
		setStatusText(null);
		setNotice(null);
		setError(null);
		setSavedCopy(null);
		setCachedCopy(null);
		setSelectedMachineId(defaultHost?.machineId ?? null);
	}, [resetKey, defaultHost?.machineId]);

	useEffect(() => {
		return () => {
			abortRef.current?.abort();
		};
	}, []);

	useEffect(() => {
		if (!group || canOpenLocal || !activeMachineId) {
			setSavedCopy(null);
			setCachedCopy(null);
			return;
		}
		let cancelled = false;
		void (async () => {
			const [savedDirCfg, defaultDirVal] = await Promise.all([
				getConfig("saved_files_dir").catch(() => null),
				getDefaultSavedFilesDir().catch(() => ""),
			]);
			if (cancelled) return;
			const cleanCustom = savedDirCfg?.trim() ?? "";
			setDefaultSavedDir(defaultDirVal);

			const [saved, cached] = await Promise.all([
				readRemotePlanCopy({
					targetKind: "saved",
					customSavedDir: cleanCustom || null,
					machineId: activeMachineId,
					repoName: group.repoName,
					relPath: group.path,
				}).catch(() => null),
				readRemotePlanCopy({
					targetKind: "cache",
					machineId: activeMachineId,
					repoName: group.repoName,
					relPath: group.path,
				}).catch(() => null),
			]);
			if (cancelled) return;
			setSavedCopy(saved);
			setCachedCopy(cached);
		})();
		return () => {
			cancelled = true;
		};
	}, [group, canOpenLocal, activeMachineId]);

	const viewerCopy = useMemo(() => {
		if (savedCopy && cachedCopy) {
			return savedCopy.meta.fetched_at >= cachedCopy.meta.fetched_at ? savedCopy : cachedCopy;
		}
		return savedCopy ?? cachedCopy;
	}, [savedCopy, cachedCopy]);

	const targetRemoteModifiedAt = activeHost?.modifiedAt ?? group?.modifiedAt ?? 0;

	const isStale = useMemo(() => {
		if (!viewerCopy || targetRemoteModifiedAt <= 0) return false;
		const copyModified = viewerCopy.meta.remote_modified_at;
		return copyModified !== null && targetRemoteModifiedAt > copyModified;
	}, [viewerCopy, targetRemoteModifiedAt]);

	const canUseGitHubFastPath = Boolean(
		group && !group.allUncommitted && isGitHubBackedRepoKey(group.repoKey),
	);

	const resolveAllowedSavedDir = useCallback(async (): Promise<string> => {
		const latest = (await getConfig("saved_files_dir").catch(() => null))?.trim() ?? "";
		if (latest) return latest;
		if (defaultSavedDir) return defaultSavedDir;
		const resolved = await getDefaultSavedFilesDir();
		setDefaultSavedDir(resolved);
		return resolved;
	}, [defaultSavedDir]);

	const fetchRemoteContent = useCallback(
		async (signal: AbortSignal, forceRemoteHost: boolean): Promise<FetchedPlanPayload | null> => {
			if (!group || !activeMachineId) {
				throw new Error("No remote machine available for this plan.");
			}
			return fetchRemotePlanTransport({
				group,
				machineId: activeMachineId,
				machineName: activeMachineName,
				targetRemoteModifiedAt,
				forceRemoteHost,
				signal,
				onStatus: setStatusText,
				onJobCreated: (id) => {
					activeJobIdRef.current = id;
				},
			});
		},
		[group, activeMachineId, activeMachineName, targetRemoteModifiedAt],
	);

	const runWithAbort = useCallback(
		async (action: "view" | "save" | "refresh", fn: (signal: AbortSignal) => Promise<void>) => {
			abortRef.current?.abort();
			const controller = new AbortController();
			abortRef.current = controller;
			activeJobIdRef.current = null;
			setBusyAction(action);
			setError(null);
			setNotice(null);
			try {
				await fn(controller.signal);
			} catch (err) {
				if (!controller.signal.aborted) {
					const raw = err instanceof Error ? err.message : String(err);
					setError(formatRemotePlanError(raw, activeMachineName));
				}
			} finally {
				if (abortRef.current === controller) {
					abortRef.current = null;
					activeJobIdRef.current = null;
					setBusyAction(null);
					setStatusText(null);
				}
			}
		},
		[activeMachineName],
	);

	const fetchAndView = useCallback(async () => {
		if (!group || canOpenLocal) return;
		if (viewerCopy && !isStale) {
			onOpenViewer?.();
			return;
		}
		await runWithAbort("view", async (signal) => {
			const fetched = await fetchRemoteContent(signal, false);
			if (!fetched || signal.aborted) return;
			const meta = await saveRemotePlanCopy({
				targetKind: "cache",
				machineId: fetched.machineId,
				machineName: fetched.machineName,
				repoKey: group.repoKey,
				repoName: group.repoName,
				relPath: group.path,
				content: fetched.content,
				sourceKind: fetched.sourceKind,
				remoteModifiedAt: fetched.remoteModifiedAt,
				truncated: fetched.truncated,
			});
			if (signal.aborted) return;
			setCachedCopy({ meta, content: fetched.content });
			onOpenViewer?.();
		});
	}, [group, canOpenLocal, viewerCopy, isStale, onOpenViewer, runWithAbort, fetchRemoteContent]);

	const saveLocally = useCallback(async () => {
		if (!group || canOpenLocal || !activeMachineId) return;
		await runWithAbort("save", async (signal) => {
			const customDir = (await getConfig("saved_files_dir").catch(() => null))?.trim() ?? "";
			let payload: FetchedPlanPayload;
			if (viewerCopy && !isStale) {
				payload = {
					content: viewerCopy.content,
					sourceKind: viewerCopy.meta.source_kind === "github_api" ? "github_api" : "remote_job",
					remoteModifiedAt: viewerCopy.meta.remote_modified_at,
					truncated: viewerCopy.meta.truncated,
					machineId: activeMachineId,
					machineName: activeMachineName,
				};
			} else {
				const fetched = await fetchRemoteContent(signal, false);
				if (!fetched || signal.aborted) return;
				payload = fetched;
			}
			const meta = await saveRemotePlanCopy({
				targetKind: "saved",
				customSavedDir: customDir || null,
				machineId: payload.machineId,
				machineName: payload.machineName,
				repoKey: group.repoKey,
				repoName: group.repoName,
				relPath: group.path,
				content: payload.content,
				sourceKind: payload.sourceKind,
				remoteModifiedAt: payload.remoteModifiedAt,
				truncated: payload.truncated,
			});
			if (signal.aborted) return;
			setSavedCopy({ meta, content: payload.content });
			setNotice(`Saved to ${meta.saved_path}`);
		});
	}, [
		group,
		canOpenLocal,
		activeMachineId,
		activeMachineName,
		viewerCopy,
		isStale,
		runWithAbort,
		fetchRemoteContent,
	]);

	const refreshCopy = useCallback(
		async (opts?: { forceRemoteHost?: boolean }) => {
			if (!group || canOpenLocal) return;
			await runWithAbort("refresh", async (signal) => {
				const fetched = await fetchRemoteContent(signal, Boolean(opts?.forceRemoteHost));
				if (!fetched || signal.aborted) return;
				const targetKind = savedCopy ? "saved" : "cache";
				const customDir =
					targetKind === "saved"
						? ((await getConfig("saved_files_dir").catch(() => null))?.trim() ?? "")
						: "";
				const meta = await saveRemotePlanCopy({
					targetKind,
					customSavedDir: targetKind === "saved" ? customDir || null : null,
					machineId: fetched.machineId,
					machineName: fetched.machineName,
					repoKey: group.repoKey,
					repoName: group.repoName,
					relPath: group.path,
					content: fetched.content,
					sourceKind: fetched.sourceKind,
					remoteModifiedAt: fetched.remoteModifiedAt,
					truncated: fetched.truncated,
				});
				if (signal.aborted) return;
				const updated = { meta, content: fetched.content };
				if (targetKind === "saved") {
					setSavedCopy(updated);
					setNotice(
						fetched.sourceKind === "github_api"
							? "Refreshed saved copy from GitHub."
							: `Refreshed saved copy from ${fetched.machineName}.`,
					);
				} else {
					setCachedCopy(updated);
					setNotice(
						fetched.sourceKind === "github_api"
							? "Refreshed preview from GitHub."
							: `Refreshed preview from ${fetched.machineName}.`,
					);
				}
			});
		},
		[group, canOpenLocal, savedCopy, runWithAbort, fetchRemoteContent],
	);

	const openSavedInApp = useCallback(async () => {
		if (!savedCopy) return;
		setOpeningApp(true);
		setError(null);
		try {
			const allowed = await resolveAllowedSavedDir();
			await openSavedPlanFile(savedCopy.meta.saved_path, allowed);
			setNotice("Opened saved copy in default Markdown app.");
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setOpeningApp(false);
		}
	}, [savedCopy, resolveAllowedSavedDir]);

	const revealInFolder = useCallback(async () => {
		if (!savedCopy) return;
		setRevealingFolder(true);
		setError(null);
		try {
			const allowed = await resolveAllowedSavedDir();
			await revealSavedPlanFolder(savedCopy.meta.saved_path, allowed);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setRevealingFolder(false);
		}
	}, [savedCopy, resolveAllowedSavedDir]);

	const cancelFetch = useCallback(async () => {
		const jobId = activeJobIdRef.current;
		abortRef.current?.abort();
		abortRef.current = null;
		activeJobIdRef.current = null;
		setBusyAction(null);
		setStatusText(null);
		setNotice("Fetch cancelled.");
		if (jobId) {
			await workerCancelRemoteJob(jobId).catch(() => {});
		}
	}, []);

	return {
		viewerCopy,
		savedCopy,
		isSavedLocally: Boolean(savedCopy),
		isStale,
		busy: busyAction !== null,
		busyAction,
		statusText,
		notice,
		error,
		openingApp,
		revealingFolder,
		selectedMachineId: activeMachineId,
		selectedMachineName: activeMachineName,
		hostOptions,
		canUseGitHubFastPath,
		setSelectedMachineId,
		fetchAndView,
		saveLocally,
		refreshCopy,
		openSavedInApp,
		revealInFolder,
		cancelFetch,
	};
}
