import { eq } from "drizzle-orm";
import { useCallback, useEffect, useState } from "react";
import { remoteCache, scanDirectory } from "@/db/schema";
import { getConfig } from "@/hooks/useConfig";
import type { RepoRow } from "@/hooks/useRepos";
import { db } from "@/lib/drizzle-bridge";
import {
	pullSshSnapshot,
	scanLocalSnapshot,
	workerFetchMachines,
	workerFetchRepos,
	workerGetConfig,
} from "@/lib/tauri";
import { repoStateToRepoRow, type Snapshot } from "@/types/snapshot";
import {
	isWorkerMachinesResponse,
	isWorkerReposResponse,
	type WorkerConfig,
	type WorkerMachineSummary,
	type WorkerRepoEntry,
	workerRepoEntryToRepoRow,
} from "@/types/worker";

export type MachineTab = "local" | string;

const EMPTY_REMOTE_REPOS: RepoRow[] = [];
const EMPTY_MACHINES: WorkerMachineSummary[] = [];

async function saveCache(cacheKey: string, payload: unknown): Promise<void> {
	const nowSecs = Math.floor(Date.now() / 1000);
	const payloadJson = JSON.stringify(payload);
	await db
		.insert(remoteCache)
		.values({ cacheKey, payloadJson, fetchedAt: nowSecs })
		.onConflictDoUpdate({
			target: remoteCache.cacheKey,
			set: { payloadJson, fetchedAt: nowSecs },
		});
}

async function readCache<T>(
	cacheKey: string,
	guard: (v: unknown) => v is T,
): Promise<{ data: T; fetchedAt: number } | null> {
	try {
		const rows = await db.select().from(remoteCache).where(eq(remoteCache.cacheKey, cacheKey));
		const row = rows[0];
		if (!row) return null;
		const parsed: unknown = JSON.parse(row.payloadJson);
		if (!guard(parsed)) return null;
		return { data: parsed, fetchedAt: row.fetchedAt };
	} catch {
		return null;
	}
}

export function useMachineSnapshots() {
	const [activeMachine, setActiveMachine] = useState<MachineTab>("local");
	const [localSnapshot, setLocalSnapshot] = useState<Snapshot | null>(null);
	const [localSnapshotLoading, setLocalSnapshotLoading] = useState(false);

	const [workerConfig, setWorkerConfig] = useState<WorkerConfig | null>(null);
	const [workerMachines, setWorkerMachines] = useState<WorkerMachineSummary[]>(EMPTY_MACHINES);

	const [remoteSnapshot, setRemoteSnapshot] = useState<Snapshot | null>(null);
	const [workerRemoteRepos, setWorkerRemoteRepos] = useState<RepoRow[]>(EMPTY_REMOTE_REPOS);
	const [remoteLoading, setRemoteLoading] = useState(false);
	const [remoteError, setRemoteError] = useState<string | null>(null);
	const [remoteCacheFetchedAt, setRemoteCacheFetchedAt] = useState<number | null>(null);
	const [sshHost, setSshHost] = useState("pendragon");

	const workerConfigured = Boolean(workerConfig?.server_url && workerConfig.has_token);

	const refreshWorkerMeta = useCallback(async () => {
		try {
			const cfg = await workerGetConfig();
			setWorkerConfig(cfg);
			if (cfg.server_url && cfg.has_token) {
				try {
					const res = await workerFetchMachines();
					setWorkerMachines(res.machines);
					await saveCache("machines", res);
				} catch {
					const cached = await readCache("machines", isWorkerMachinesResponse);
					if (cached) {
						setWorkerMachines(cached.data.machines);
					}
				}
			} else {
				setWorkerMachines(EMPTY_MACHINES);
			}
		} catch (err) {
			console.warn("[useMachineSnapshots] worker config check failed:", err);
		}
	}, []);

	useEffect(() => {
		getConfig("ssh_remote_host").then((host) => {
			if (host) setSshHost(host);
		});
		void refreshWorkerMeta();
	}, [refreshWorkerMeta]);

	const refreshLocalSnapshot = useCallback(async () => {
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
			const snap = await scanLocalSnapshot(activeDirs, excludedList, false);
			setLocalSnapshot(snap);
		} catch (err) {
			console.warn("[useMachineSnapshots] local snapshot probe failed:", err);
		} finally {
			setLocalSnapshotLoading(false);
		}
	}, []);

	const loadRemoteForMachine = useCallback(
		async (machineId: string) => {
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
					await saveCache("machines", machinesRes);
					await saveCache(`repos:${machineId}`, reposRes);
					const mapped =
						reposRes.repos.length > 0
							? reposRes.repos.map((e: WorkerRepoEntry, i: number) =>
									workerRepoEntryToRepoRow(e, i),
								)
							: EMPTY_REMOTE_REPOS;
					setWorkerRemoteRepos(mapped);
				} catch (err) {
					const message = err instanceof Error ? err.message : String(err);
					const cached = await readCache(`repos:${machineId}`, isWorkerReposResponse);
					if (cached) {
						const mapped =
							cached.data.repos.length > 0
								? cached.data.repos.map((e: WorkerRepoEntry, i: number) =>
										workerRepoEntryToRepoRow(e, i),
									)
								: EMPTY_REMOTE_REPOS;
						setWorkerRemoteRepos(mapped);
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
				const configured = await getConfig("ssh_remote_host");
				const targetHost = configured ?? sshHost;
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
		[workerConfigured, sshHost],
	);

	const pullRemote = useCallback(
		async (hostOverride?: string) => {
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
		[workerConfigured, activeMachine, loadRemoteForMachine, sshHost],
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
		remoteLoading,
		remoteError,
		remoteCacheFetchedAt,
		sshHost,
		pullRemote,
	};
}
