import { getVersion } from "@tauri-apps/api/app";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type DownloadEvent, type Update } from "@tauri-apps/plugin-updater";
import { useCallback, useEffect, useRef, useState } from "react";
import { computeProgressPercent, friendlyUpdaterError } from "@/lib/updater-format";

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
	checkForUpdates: (silent?: boolean) => Promise<void>;
	installUpdate: () => Promise<void>;
}

export function useUpdater(): UseUpdaterResult {
	const [currentVersion, setCurrentVersion] = useState("");
	const [status, setStatus] = useState<UpdateStatus>("idle");
	const [availableUpdate, setAvailableUpdate] = useState<AvailableUpdateInfo | null>(null);
	const [downloadProgress, setDownloadProgress] = useState<UpdateProgress | null>(null);
	const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
	const [error, setError] = useState<string | null>(null);

	const updateRef = useRef<Update | null>(null);
	const busyRef = useRef(false);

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
					// Do not surface startup 404 or offline noise before user explicitly checks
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
			// On Windows passive NSIS exits/restarts cleanly; on macOS/Linux relaunch explicitly
			await relaunch();
		} catch (err) {
			setStatus("error");
			setError(friendlyUpdaterError(err));
		} finally {
			busyRef.current = false;
		}
	}, []);

	useEffect(() => {
		getVersion()
			.then((v) => setCurrentVersion(v))
			.catch(() => {});
		void checkForUpdates(true);
		return () => {
			void releaseUpdateHandle();
		};
	}, [checkForUpdates, releaseUpdateHandle]);

	return {
		currentVersion,
		status,
		availableUpdate,
		downloadProgress,
		lastCheckedAt,
		error,
		checkForUpdates,
		installUpdate,
	};
}
