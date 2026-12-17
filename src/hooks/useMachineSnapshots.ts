import { useCallback, useEffect, useState } from "react";
import { scanDirectory } from "@/db/schema";
import { getConfig } from "@/hooks/useConfig";
import { db } from "@/lib/drizzle-bridge";
import { pullSshSnapshot, scanLocalSnapshot } from "@/lib/tauri";
import type { Snapshot } from "@/types/snapshot";

export type MachineTab = "local" | "pendragon";

export function useMachineSnapshots() {
	const [activeMachine, setActiveMachine] = useState<MachineTab>("local");
	const [localSnapshot, setLocalSnapshot] = useState<Snapshot | null>(null);
	const [localSnapshotLoading, setLocalSnapshotLoading] = useState(false);
	const [remoteSnapshot, setRemoteSnapshot] = useState<Snapshot | null>(null);
	const [remoteLoading, setRemoteLoading] = useState(false);
	const [remoteError, setRemoteError] = useState<string | null>(null);
	const [sshHost, setSshHost] = useState("pendragon");

	useEffect(() => {
		getConfig("ssh_remote_host").then((host) => {
			if (host) setSshHost(host);
		});
	}, []);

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

	const pullRemote = useCallback(
		async (hostOverride?: string) => {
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
		[sshHost],
	);

	const selectMachine = useCallback(
		(machine: MachineTab) => {
			setActiveMachine(machine);
			if (machine === "pendragon" && !remoteSnapshot && !remoteLoading && !remoteError) {
				void pullRemote();
			}
		},
		[remoteSnapshot, remoteLoading, remoteError, pullRemote],
	);

	return {
		activeMachine,
		selectMachine,
		localSnapshot,
		localSnapshotLoading,
		refreshLocalSnapshot,
		remoteSnapshot,
		remoteLoading,
		remoteError,
		sshHost,
		pullRemote,
	};
}
