import { useCallback, useRef, useState } from "react";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
	SyncDiscoveredPayload,
	SyncRepoStatusPayload,
	SyncCompletePayload,
} from "@/lib/tauri";

export type RepoSyncStatus =
	| "waiting"
	| "fetching"
	| "checking"
	| "complete"
	| "error";

export interface SyncRepoState {
	path: string;
	name: string;
	status: RepoSyncStatus;
	errorMessage?: string;
}

export interface SyncState {
	phase: "idle" | "discovering" | "syncing" | "complete";
	repos: SyncRepoState[];
	completedCount: number;
	errorCount: number;
}

const INITIAL_STATE: SyncState = {
	phase: "idle",
	repos: [],
	completedCount: 0,
	errorCount: 0,
};

export function useSync() {
	const [state, setState] = useState<SyncState>(INITIAL_STATE);
	const unlisteners = useRef<UnlistenFn[]>([]);

	const startListening = useCallback(async () => {
		setState({ ...INITIAL_STATE, phase: "discovering" });

		const u1 = await listen<SyncDiscoveredPayload>(
			"sync:discovered",
			(event) => {
				const repos: SyncRepoState[] = event.payload.repos.map((r) => ({
					path: r.path,
					name: r.name,
					status: "waiting" as const,
				}));
				setState((prev) => ({
					...prev,
					phase: "syncing",
					repos,
					completedCount: 0,
					errorCount: 0,
				}));
			},
		);

		const u2 = await listen<SyncRepoStatusPayload>(
			"sync:repo_status",
			(event) => {
				const { path, status, error_message } = event.payload;
				setState((prev) => {
					const repos = prev.repos.map((r) =>
						r.path === path
							? {
									...r,
									status: status as RepoSyncStatus,
									errorMessage: error_message ?? undefined,
								}
							: r,
					);
					const completedCount = repos.filter(
						(r) => r.status === "complete",
					).length;
					const errorCount = repos.filter(
						(r) => r.status === "error",
					).length;
					return { ...prev, repos, completedCount, errorCount };
				});
			},
		);

		const u3 = await listen<SyncCompletePayload>(
			"sync:complete",
			() => {
				setState((prev) => ({ ...prev, phase: "complete" }));
			},
		);

		unlisteners.current = [u1, u2, u3];
	}, []);

	const stopListening = useCallback(() => {
		for (const unlisten of unlisteners.current) {
			unlisten();
		}
		unlisteners.current = [];
	}, []);

	const reset = useCallback(() => {
		stopListening();
		setState(INITIAL_STATE);
	}, [stopListening]);

	return { sync: state, startListening, stopListening, reset };
}
