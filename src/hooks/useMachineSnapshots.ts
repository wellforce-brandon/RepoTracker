import { useCallback, useEffect, useState } from "react";
import { scanDirectory } from "@/db/schema";
import { getConfig } from "@/hooks/useConfig";
import type { RepoRow } from "@/hooks/useRepos";
import { db } from "@/lib/drizzle-bridge";
import { readRemoteCache, saveRemoteCache } from "@/lib/remote-cache";
import {
	pullSshSnapshot,
	scanLocalSnapshot,
	workerFetchAttention,
	workerFetchMachines,
	workerFetchRepos,
	workerGetConfig,
	workerToggleRepoRedaction,
} from "@/lib/tauri";
import { workerToggleRepoAutoFetch } from "@/lib/tauri-cleanup";
import { repoStateToRepoRow, type Snapshot } from "@/types/snapshot";
import {
	isWorkerAttentionResponse,
	isWorkerMachinesResponse,
	isWorkerReposResponse,
	type WorkerAttentionItem,
	type WorkerConfig,
	type WorkerMachineSummary,
	type WorkerRepoEntry,
	workerRepoEntryToRepoRow,
} from "@/types/worker";

export type MachineTab = "local" | "all" | string;

const EMPTY_REMOTE_REPOS: RepoRow[] = [];
const EMPTY_WORKER_ENTRIES: WorkerRepoEntry[] = [];
const EMPTY_MACHINES: WorkerMachineSummary[] = [];
const EMPTY_ATTENTION: WorkerAttentionItem[] = [];

function mapWorkerEntries(entries: WorkerRepoEntry[]): RepoRow[] {
	return entries.length > 0
		? entries.map((e, i) => workerRepoEntryToRepoRow(e, i))
		: EMPTY_REMOTE_REPOS;
}

export function useMachineSnapshots() {
	const [activeMachine, setActiveMachine] = useState<MachineTab>("local");
	const [localSnapshot, setLocalSnapshot] = useState<Snapshot | null>(null);
	const [localSnapshotLoading, setLocalSnapshotLoading] = useState(false);

	const [workerConfig, setWorkerConfig] = useState<WorkerConfig | null>(null);
	const [workerMachines, setWorkerMachines] = useState<WorkerMachineSummary[]>(EMPTY_MACHINES);

	const [remoteSnapshot, setRemoteSnapshot] = useState<Snapshot | null>(null);
	const [workerRemoteRepos, setWorkerRemoteRepos] = useState<RepoRow[]>(EMPTY_REMOTE_REPOS);
	const [allMachineEntries, setAllMachineEntries] =
		useState<WorkerRepoEntry[]>(EMPTY_WORKER_ENTRIES);
	const [remoteLoading, setRemoteLoading] = useState(false);
	const [remoteError, setRemoteError] = useState<string | null>(null);
	const [remoteCacheFetchedAt, setRemoteCacheFetchedAt] = useState<number | null>(null);
	const [sshHost, setSshHost] = useState("");

	const [attentionItems, setAttentionItems] = useState<WorkerAttentionItem[]>(EMPTY_ATTENTION);
	const [attentionSnoozedCount, setAttentionSnoozedCount] = useState(0);
	const [showSnoozedAttention, setShowSnoozedAttention] = useState(false);
	const [attentionLoading, setAttentionLoading] = useState(false);
	const [attentionError, setAttentionError] = useState<string | null>(null);
	const [attentionCacheFetchedAt, setAttentionCacheFetchedAt] = useState<number | null>(null);

	const workerConfigured = Boolean(workerConfig?.server_url && workerConfig.has_token);

	const refreshAttention = useCallback(
		async (includeSnoozedOverride?: boolean) => {
			if (!workerConfigured) {
				setAttentionItems(EMPTY_ATTENTION);
				setAttentionSnoozedCount(0);
				setAttentionError(null);
				setAttentionCacheFetchedAt(null);
				return;
			}
			const includeSnoozed = includeSnoozedOverride ?? showSnoozedAttention;
			setAttentionLoading(true);
			setAttentionError(null);
			setAttentionCacheFetchedAt(null);
			try {
				const [machinesRes, attRes] = await Promise.all([
					workerFetchMachines(),
					workerFetchAttention(undefined, includeSnoozed),
				]);
				setWorkerMachines(machinesRes.machines);
				setAttentionItems(attRes.items.length > 0 ? attRes.items : EMPTY_ATTENTION);
				setAttentionSnoozedCount(attRes.snoozed_count ?? 0);
				await Promise.all([
					saveRemoteCache("machines", machinesRes),
					saveRemoteCache("attention", attRes),
				]);
			} catch (err) {
				const message = err instanceof Error ? err.message : String(err);
				const cached = await readRemoteCache("attention", isWorkerAttentionResponse);
				if (cached) {
					setAttentionItems(cached.data.items.length > 0 ? cached.data.items : EMPTY_ATTENTION);
					setAttentionSnoozedCount(cached.data.snoozed_count ?? 0);
					setAttentionCacheFetchedAt(cached.fetchedAt);
					setAttentionError(`Offline (showing cached radar): ${message}`);
				} else {
					setAttentionItems(EMPTY_ATTENTION);
					setAttentionError(message);
				}
			} finally {
				setAttentionLoading(false);
			}
		},
		[workerConfigured, showSnoozedAttention],
	);

	const refreshWorkerMeta = useCallback(async () => {
		try {
			const cfg = await workerGetConfig();
			setWorkerConfig(cfg);
			if (cfg.server_url && cfg.has_token) {
				try {
					const [machinesRes, attRes] = await Promise.all([
						workerFetchMachines(),
						workerFetchAttention(),
					]);
					setWorkerMachines(machinesRes.machines);
					setAttentionItems(attRes.items.length > 0 ? attRes.items : EMPTY_ATTENTION);
					setAttentionSnoozedCount(attRes.snoozed_count ?? 0);
					setAttentionCacheFetchedAt(null);
					setAttentionError(null);
					await Promise.all([
						saveRemoteCache("machines", machinesRes),
						saveRemoteCache("attention", attRes),
					]);
				} catch {
					const [cachedMachines, cachedAtt] = await Promise.all([
						readRemoteCache("machines", isWorkerMachinesResponse),
						readRemoteCache("attention", isWorkerAttentionResponse),
					]);
					if (cachedMachines) setWorkerMachines(cachedMachines.data.machines);
					if (cachedAtt) {
						setAttentionItems(
							cachedAtt.data.items.length > 0 ? cachedAtt.data.items : EMPTY_ATTENTION,
						);
						setAttentionCacheFetchedAt(cachedAtt.fetchedAt);
					}
				}
			} else {
				setWorkerMachines(EMPTY_MACHINES);
				setAttentionItems(EMPTY_ATTENTION);
				setAllMachineEntries(EMPTY_WORKER_ENTRIES);
			}
		} catch (err) {
			console.warn("[useMachineSnapshots] worker config check failed:", err);
		}
	}, []);

	useEffect(() => {
		getConfig("ssh_remote_host").then((host) => {
			setSshHost(host?.trim() ?? "");
		});
		void refreshWorkerMeta();
	}, [refreshWorkerMeta]);

	const refreshLocalSnapshot = useCallback(async (options?: { fetch?: boolean }) => {
		setLocalSnapshotLoading(true);
		try {
			const dirs = await db.select().from(scanDirectory);
			const activeDirs = dirs.filter((d) => d.enabled).map((d) => d.path);
			if (activeDirs.length === 0) {
				setLocalSnapshot(null);
				return;
			}
			const excludedJson = await getConfig("excluded_repos");
			const parsed: unknown = JSON.parse(excludedJson ?? "[]");
			const excludedList = Array.isArray(parsed)
				? parsed.filter((item): item is string => typeof item === "string")
				: [];
			const snap = await scanLocalSnapshot(activeDirs, excludedList, options?.fetch ?? false);
			setLocalSnapshot(snap);
		} catch (err) {
			console.warn("[useMachineSnapshots] local snapshot probe failed:", err);
		} finally {
			setLocalSnapshotLoading(false);
		}
	}, []);

	const loadAllMachinesRepos = useCallback(async () => {
		setRemoteLoading(true);
		setRemoteError(null);
		setRemoteCacheFetchedAt(null);
		try {
			const [machinesRes, reposRes] = await Promise.all([
				workerFetchMachines(),
				workerFetchRepos(),
			]);
			setWorkerMachines(machinesRes.machines);
			setAllMachineEntries(reposRes.repos.length > 0 ? reposRes.repos : EMPTY_WORKER_ENTRIES);
			await Promise.all([
				saveRemoteCache("machines", machinesRes),
				saveRemoteCache("repos:all", reposRes),
			]);
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			const cached = await readRemoteCache("repos:all", isWorkerReposResponse);
			if (cached) {
				setAllMachineEntries(
					cached.data.repos.length > 0 ? cached.data.repos : EMPTY_WORKER_ENTRIES,
				);
				setRemoteCacheFetchedAt(cached.fetchedAt);
				setRemoteError(`Offline (showing cached snapshot): ${message}`);
			} else {
				setAllMachineEntries(EMPTY_WORKER_ENTRIES);
				setRemoteError(message);
			}
		} finally {
			setRemoteLoading(false);
		}
	}, []);

	const loadRemoteForMachine = useCallback(
		async (machineId: string) => {
			if (machineId === "all") {
				if (workerConfigured) await loadAllMachinesRepos();
				return;
			}
			setRemoteLoading(true);
			setRemoteError(null);
			setRemoteCacheFetchedAt(null);

			if (workerConfigured) {
				try {
					const [machinesRes, reposRes] = await Promise.all([
						workerFetchMachines(),
						workerFetchRepos(machineId),
					]);
					setWorkerMachines(machinesRes.machines);
					await Promise.all([
						saveRemoteCache("machines", machinesRes),
						saveRemoteCache(`repos:${machineId}`, reposRes),
					]);
					setWorkerRemoteRepos(mapWorkerEntries(reposRes.repos));
				} catch (err) {
					const message = err instanceof Error ? err.message : String(err);
					const cached = await readRemoteCache(`repos:${machineId}`, isWorkerReposResponse);
					if (cached) {
						setWorkerRemoteRepos(mapWorkerEntries(cached.data.repos));
						setRemoteCacheFetchedAt(cached.fetchedAt);
						setRemoteError(`Offline (showing cached snapshot): ${message}`);
					} else {
						setWorkerRemoteRepos(EMPTY_REMOTE_REPOS);
						setRemoteError(message);
					}
				} finally {
					setRemoteLoading(false);
				}
				return;
			}

			try {
				const configured = (await getConfig("ssh_remote_host"))?.trim() ?? "";
				const targetHost = configured || sshHost.trim();
				setSshHost(targetHost);
				if (!targetHost) {
					setRemoteSnapshot(null);
					setRemoteError("No remote SSH host configured. Add one in Settings -> General.");
					return;
				}
				const snap = await pullSshSnapshot(targetHost);
				setRemoteSnapshot(snap);
			} catch (err) {
				const message = err instanceof Error ? err.message : String(err);
				setRemoteError(message);
			} finally {
				setRemoteLoading(false);
			}
		},
		[workerConfigured, sshHost, loadAllMachinesRepos],
	);

	const pullRemote = useCallback(
		async (hostOverride?: string) => {
			if (activeMachine === "all") {
				if (workerConfigured) {
					await loadAllMachinesRepos();
					return;
				}
			}
			if (workerConfigured && activeMachine !== "local") {
				await loadRemoteForMachine(activeMachine);
				return;
			}
			setRemoteLoading(true);
			setRemoteError(null);
			try {
				const configured = await getConfig("ssh_remote_host");
				const targetHost = hostOverride ?? configured ?? sshHost;
				setSshHost(targetHost);
				const snap = await pullSshSnapshot(targetHost);
				setRemoteSnapshot(snap);
			} catch (err) {
				const message = err instanceof Error ? err.message : String(err);
				setRemoteError(message);
			} finally {
				setRemoteLoading(false);
			}
		},
		[workerConfigured, activeMachine, loadRemoteForMachine, loadAllMachinesRepos, sshHost],
	);

	const selectMachine = useCallback(
		(machine: MachineTab) => {
			setActiveMachine(machine);
			if (machine !== "local") {
				if (workerConfigured) {
					void loadRemoteForMachine(machine);
				} else if (!remoteSnapshot && !remoteLoading && !remoteError) {
					void pullRemote();
				}
			}
		},
		[
			workerConfigured,
			loadRemoteForMachine,
			remoteSnapshot,
			remoteLoading,
			remoteError,
			pullRemote,
		],
	);

	const toggleRepoRedaction = useCallback(
		async (repoKey: string, redacted: boolean) => {
			const updated = await workerToggleRepoRedaction(repoKey, redacted);
			setWorkerConfig(updated);
			await refreshLocalSnapshot();
		},
		[refreshLocalSnapshot],
	);

	const toggleRepoAutoFetch = useCallback(async (repoKey: string, enabled: boolean) => {
		const updated = await workerToggleRepoAutoFetch(repoKey, enabled);
		setWorkerConfig(updated);
	}, []);

	const handleToggleShowSnoozed = useCallback(
		(next: boolean) => {
			setShowSnoozedAttention(next);
			void refreshAttention(next);
		},
		[refreshAttention],
	);

	const remoteRepos = workerConfigured
		? workerRemoteRepos
		: remoteSnapshot && remoteSnapshot.repos.length > 0
			? remoteSnapshot.repos.map(repoStateToRepoRow)
			: EMPTY_REMOTE_REPOS;

	const remoteOtherMachines = workerConfig
		? workerMachines.filter((m) => m.machine_id !== workerConfig.machine_id)
		: workerMachines;

	return {
		activeMachine,
		selectMachine,
		localSnapshot,
		localSnapshotLoading,
		refreshLocalSnapshot,
		workerConfig,
		workerConfigured,
		workerMachines,
		remoteOtherMachines,
		refreshWorkerMeta,
		remoteSnapshot,
		remoteRepos,
		allMachineEntries,
		remoteLoading,
		remoteError,
		remoteCacheFetchedAt,
		sshHost,
		pullRemote,
		loadRemoteForMachine,
		attentionItems,
		attentionSnoozedCount,
		showSnoozedAttention,
		onToggleShowSnoozed: handleToggleShowSnoozed,
		attentionLoading,
		attentionError,
		attentionCacheFetchedAt,
		refreshAttention,
		toggleRepoRedaction,
		toggleRepoAutoFetch,
	};
}
