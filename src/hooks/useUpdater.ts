import { getVersion } from "@tauri-apps/api/app";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type DownloadEvent, type Update } from "@tauri-apps/plugin-updater";
import { useCallback, useEffect, useRef, useState } from "react";
import { getConfig, setConfig } from "@/hooks/useConfig";
import {
	computeProgressPercent,
	friendlyUpdaterError,
	shouldAutoInstallUpdate,
} from "@/lib/updater-format";

export type UpdateStatus =
	| "idle"
	| "checking"
	| "up_to_date"
	| "available"
	| "downloading"
	| "installing"
	| "error";

export interface AvailableUpdateInfo {
	version: string;
	date?: string;
	body?: string;
}

export interface UpdateProgress {
	downloaded: number;
	total: number | null;
	percent: number | null;
}

export interface UseUpdaterResult {
	currentVersion: string;
	status: UpdateStatus;
	availableUpdate: AvailableUpdateInfo | null;
	downloadProgress: UpdateProgress | null;
	lastCheckedAt: number | null;
	error: string | null;
	enforceAutoUpdate: boolean;
	setEnforceAutoUpdate: (enabled: boolean) => Promise<void>;
	checkForUpdates: (silent?: boolean) => Promise<void>;
	installUpdate: () => Promise<void>;
}

const ENFORCE_STORAGE_KEY = "repotracker:enforce_auto_update";
const ENFORCE_CONFIG_KEY = "enforce_auto_update";
const AUTO_CHECK_INTERVAL_MS = 15 * 60 * 1000;

function readCachedEnforcePref(): boolean {
	try {
		return window.localStorage.getItem(ENFORCE_STORAGE_KEY) === "true";
	} catch {
		return false;
	}
}

export function useUpdater(): UseUpdaterResult {
	const [currentVersion, setCurrentVersion] = useState("");
	const [status, setStatus] = useState<UpdateStatus>("idle");
	const [availableUpdate, setAvailableUpdate] = useState<AvailableUpdateInfo | null>(null);
	const [downloadProgress, setDownloadProgress] = useState<UpdateProgress | null>(null);
	const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [enforceAutoUpdate, setEnforceAutoUpdateState] = useState<boolean>(readCachedEnforcePref);

	const updateRef = useRef<Update | null>(null);
	const busyRef = useRef(false);
	const attemptedVersionRef = useRef<string | null>(null);

	const releaseUpdateHandle = useCallback(async () => {
		const prev = updateRef.current;
		updateRef.current = null;
		if (prev) {
			await prev.close().catch(() => {});
		}
	}, []);

	const checkForUpdates = useCallback(
		async (silent = false) => {
			if (busyRef.current) return;
			busyRef.current = true;
			if (!silent) {
				setStatus("checking");
				setError(null);
			}
			try {
				const found = await check({ timeout: 15_000 });
				setLastCheckedAt(Math.floor(Date.now() / 1000));
				await releaseUpdateHandle();

				if (found) {
					updateRef.current = found;
					setAvailableUpdate({
						version: found.version,
						date: found.date,
						body: found.body,
					});
					setStatus("available");
					setError(null);
				} else {
					setAvailableUpdate(null);
					setStatus("up_to_date");
					setError(null);
				}
			} catch (err) {
				if (silent) {
					setStatus((prev) => (prev === "checking" ? "idle" : prev));
				} else {
					setStatus("error");
					setError(friendlyUpdaterError(err));
				}
			} finally {
				busyRef.current = false;
			}
		},
		[releaseUpdateHandle],
	);

	const installUpdate = useCallback(async () => {
		const target = updateRef.current;
		if (!target || busyRef.current) return;
		busyRef.current = true;
		setStatus("downloading");
		setError(null);

		let downloaded = 0;
		let total: number | null = null;
		setDownloadProgress({ downloaded: 0, total: null, percent: null });

		try {
			await target.downloadAndInstall(
				(event: DownloadEvent) => {
					if (event.event === "Started") {
						total = event.data.contentLength ?? null;
						setDownloadProgress({
							downloaded: 0,
							total,
							percent: computeProgressPercent(0, total),
						});
					} else if (event.event === "Progress") {
						downloaded += event.data.chunkLength;
						setDownloadProgress({
							downloaded,
							total,
							percent: computeProgressPercent(downloaded, total),
						});
					} else if (event.event === "Finished") {
						setStatus("installing");
						setDownloadProgress({
							downloaded: total ?? downloaded,
							total,
							percent: 100,
						});
					}
				},
				{ restartAfterInstall: true },
			);
			await relaunch();
		} catch (err) {
			setStatus("error");
			setError(friendlyUpdaterError(err));
		} finally {
			busyRef.current = false;
		}
	}, []);

	const setEnforceAutoUpdate = useCallback(
		async (enabled: boolean) => {
			setEnforceAutoUpdateState(enabled);
			try {
				window.localStorage.setItem(ENFORCE_STORAGE_KEY, enabled ? "true" : "false");
			} catch {
				// Ignore storage failures
			}
			try {
				await setConfig(ENFORCE_CONFIG_KEY, enabled ? "true" : "false");
			} catch {
				// SQLite config may be unavailable in pure browser previews
			}
			if (enabled) {
				attemptedVersionRef.current = null;
				if (!updateRef.current) {
					void checkForUpdates(true);
				}
			}
		},
		[checkForUpdates],
	);

	useEffect(() => {
		getVersion()
			.then((v) => setCurrentVersion(v))
			.catch(() => {});
		getConfig(ENFORCE_CONFIG_KEY)
			.then((raw) => {
				if (raw === "true" || raw === "false") {
					const enabled = raw === "true";
					setEnforceAutoUpdateState(enabled);
					try {
						window.localStorage.setItem(ENFORCE_STORAGE_KEY, raw);
					} catch {
						// Ignore storage failures
					}
				}
			})
			.catch(() => {});
		void checkForUpdates(true);
		return () => {
			void releaseUpdateHandle();
		};
	}, [checkForUpdates, releaseUpdateHandle]);

	useEffect(() => {
		if (!enforceAutoUpdate) return;
		const id = window.setInterval(() => {
			void checkForUpdates(true);
		}, AUTO_CHECK_INTERVAL_MS);
		return () => window.clearInterval(id);
	}, [enforceAutoUpdate, checkForUpdates]);

	useEffect(() => {
		if (
			shouldAutoInstallUpdate({
				enforceAutoUpdate,
				status,
				availableVersion: availableUpdate?.version ?? null,
				attemptedVersion: attemptedVersionRef.current,
				isBusy: busyRef.current,
			})
		) {
			attemptedVersionRef.current = availableUpdate?.version ?? null;
			void installUpdate();
		}
	}, [enforceAutoUpdate, status, availableUpdate?.version, installUpdate]);

	return {
		currentVersion,
		status,
		availableUpdate,
		downloadProgress,
		lastCheckedAt,
		error,
		enforceAutoUpdate,
		setEnforceAutoUpdate,
		checkForUpdates,
		installUpdate,
	};
}
