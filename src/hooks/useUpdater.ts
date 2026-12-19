import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type DownloadEvent, type Update } from "@tauri-apps/plugin-updater";
import { useCallback, useEffect, useRef, useState } from "react";
import { getConfig, setConfig } from "@/hooks/useConfig";
import {
	computeProgressPercent,
	DEFAULT_RESTART_COUNTDOWN_SECS,
	friendlyUpdaterError,
	shouldAutoInstallUpdate,
} from "@/lib/updater-format";

export type UpdateStatus =
	| "idle"
	| "checking"
	| "up_to_date"
	| "available"
	| "downloading"
	| "ready_to_restart"
	| "installing"
	| "error";

export type RestartSource = "auto" | "remote" | "manual";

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

export interface PendingRestartInfo {
	id: string;
	version: string;
	previousVersion: string | null;
	source: RestartSource;
	mode: "local" | "remote";
	countdownSecs: number;
	releaseNotes?: string;
	jobId?: string;
}

interface RustPendingRestartPayload {
	id: string;
	version: string;
	previous_version: string;
	source: string;
	job_id?: string;
	countdown_secs: number;
	delayed_until_ms?: number;
	postponed: boolean;
}

export interface UseUpdaterResult {
	currentVersion: string;
	status: UpdateStatus;
	availableUpdate: AvailableUpdateInfo | null;
	downloadProgress: UpdateProgress | null;
	lastCheckedAt: number | null;
	error: string | null;
	enforceAutoUpdate: boolean;
	pendingRestart: PendingRestartInfo | null;
	restartPromptOpen: boolean;
	restartSecondsLeft: number;
	restartDelayedUntil: number | null;
	setEnforceAutoUpdate: (enabled: boolean) => Promise<void>;
	checkForUpdates: (silent?: boolean) => Promise<void>;
	installUpdate: (source?: RestartSource) => Promise<void>;
	confirmRestartNow: () => Promise<void>;
	delayRestart: (delaySecs: number) => Promise<void>;
	postponeRestart: () => void;
	openRestartPrompt: () => void;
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
	const [pendingRestart, setPendingRestart] = useState<PendingRestartInfo | null>(null);
	const [restartPromptOpen, setRestartPromptOpen] = useState(false);
	const [restartSecondsLeft, setRestartSecondsLeft] = useState(DEFAULT_RESTART_COUNTDOWN_SECS);
	const [restartDelayedUntil, setRestartDelayedUntil] = useState<number | null>(null);

	const updateRef = useRef<Update | null>(null);
	const busyRef = useRef(false);
	const confirmingRef = useRef(false);
	const attemptedVersionRef = useRef<string | null>(null);
	const pendingRestartRef = useRef<PendingRestartInfo | null>(null);
	const delayTimerRef = useRef<number | null>(null);
	const currentVersionRef = useRef("");

	useEffect(() => {
		pendingRestartRef.current = pendingRestart;
	}, [pendingRestart]);

	useEffect(() => {
		currentVersionRef.current = currentVersion;
	}, [currentVersion]);

	const clearDelayTimer = useCallback(() => {
		if (delayTimerRef.current !== null) {
			window.clearTimeout(delayTimerRef.current);
			delayTimerRef.current = null;
		}
	}, []);

	const releaseUpdateHandle = useCallback(async () => {
		const prev = updateRef.current;
		updateRef.current = null;
		if (prev) {
			await prev.close().catch(() => {});
		}
	}, []);

	const scheduleReopenPrompt = useCallback(
		(expectedId: string, untilMs: number, countdownSecs: number) => {
			clearDelayTimer();
			const waitMs = Math.max(0, untilMs - Date.now());
			delayTimerRef.current = window.setTimeout(() => {
				delayTimerRef.current = null;
				if (pendingRestartRef.current?.id !== expectedId || confirmingRef.current) return;
				setRestartDelayedUntil(null);
				setRestartSecondsLeft(countdownSecs);
				setRestartPromptOpen(true);
			}, waitMs);
		},
		[clearDelayTimer],
	);

	const applyRemotePending = useCallback(
		(payload: RustPendingRestartPayload) => {
			void releaseUpdateHandle();
			clearDelayTimer();
			confirmingRef.current = false;
			const countdownSecs =
				payload.countdown_secs > 0 ? payload.countdown_secs : DEFAULT_RESTART_COUNTDOWN_SECS;
			const info: PendingRestartInfo = {
				id: payload.id,
				version: payload.version,
				previousVersion: payload.previous_version || currentVersionRef.current || null,
				source: "remote",
				mode: "remote",
				countdownSecs,
				jobId: payload.job_id,
			};
			pendingRestartRef.current = info;
			setPendingRestart(info);
			setAvailableUpdate(null);
			setDownloadProgress(null);
			setError(null);
			setStatus("ready_to_restart");
			setRestartSecondsLeft(countdownSecs);

			if (payload.postponed) {
				setRestartDelayedUntil(null);
				setRestartPromptOpen(false);
				return;
			}

			if (typeof payload.delayed_until_ms === "number" && payload.delayed_until_ms > Date.now()) {
				setRestartDelayedUntil(payload.delayed_until_ms);
				setRestartPromptOpen(false);
				scheduleReopenPrompt(info.id, payload.delayed_until_ms, countdownSecs);
				return;
			}

			setRestartDelayedUntil(null);
			setRestartPromptOpen(true);
		},
		[clearDelayTimer, releaseUpdateHandle, scheduleReopenPrompt],
	);

	const openRestartPrompt = useCallback(() => {
		const pending = pendingRestartRef.current;
		if (!pending || confirmingRef.current) return;
		clearDelayTimer();
		setRestartDelayedUntil(null);
		setRestartSecondsLeft(pending.countdownSecs);
		setRestartPromptOpen(true);
	}, [clearDelayTimer]);

	const checkForUpdates = useCallback(
		async (silent = false) => {
			if (busyRef.current || pendingRestartRef.current !== null) return;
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

	const installUpdate = useCallback(
		async (source: RestartSource = "manual") => {
			if (pendingRestartRef.current !== null) {
				openRestartPrompt();
				return;
			}
			const target = updateRef.current;
			if (!target || busyRef.current) return;
			busyRef.current = true;
			setStatus("downloading");
			setError(null);

			let downloaded = 0;
			let total: number | null = null;
			setDownloadProgress({ downloaded: 0, total: null, percent: null });

			try {
				await target.download((event: DownloadEvent) => {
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
						setDownloadProgress({
							downloaded: total ?? downloaded,
							total,
							percent: 100,
						});
					}
				});

				clearDelayTimer();
				const info: PendingRestartInfo = {
					id: `local:${target.version}`,
					version: target.version,
					previousVersion: target.currentVersion || currentVersionRef.current || null,
					source,
					mode: "local",
					countdownSecs: DEFAULT_RESTART_COUNTDOWN_SECS,
					releaseNotes: target.body,
				};
				pendingRestartRef.current = info;
				setPendingRestart(info);
				setStatus("ready_to_restart");
				setRestartDelayedUntil(null);
				setRestartSecondsLeft(DEFAULT_RESTART_COUNTDOWN_SECS);
				setRestartPromptOpen(true);
			} catch (err) {
				setStatus("error");
				setError(friendlyUpdaterError(err));
			} finally {
				busyRef.current = false;
			}
		},
		[clearDelayTimer, openRestartPrompt],
	);

	const confirmRestartNow = useCallback(async () => {
		const pending = pendingRestartRef.current;
		if (!pending || confirmingRef.current) return;
		confirmingRef.current = true;
		clearDelayTimer();
		setRestartDelayedUntil(null);
		setStatus("installing");
		setError(null);

		try {
			if (pending.mode === "remote") {
				const started = await invoke<boolean>("updater_confirm_restart", { id: pending.id });
				if (!started) {
					confirmingRef.current = false;
					pendingRestartRef.current = null;
					setPendingRestart(null);
					setRestartPromptOpen(false);
					setStatus("idle");
				}
				return;
			}

			const target = updateRef.current;
			if (!target) {
				throw new Error("Downloaded update bundle is no longer available.");
			}
			await target.install({ restartAfterInstall: true });
			await relaunch();
		} catch (err) {
			confirmingRef.current = false;
			setRestartPromptOpen(false);
			setStatus("error");
			setError(friendlyUpdaterError(err));
		}
	}, [clearDelayTimer]);

	const delayRestart = useCallback(
		async (delaySecs: number) => {
			const pending = pendingRestartRef.current;
			if (!pending || confirmingRef.current) return;
			clearDelayTimer();
			let nextUntilMs = Date.now() + delaySecs * 1000;
			setRestartPromptOpen(false);
			setRestartDelayedUntil(nextUntilMs);

			if (pending.mode === "remote") {
				try {
					const updated = await invoke<RustPendingRestartPayload | null>("updater_delay_restart", {
						id: pending.id,
						delaySecs,
					});
					if (!updated) {
						pendingRestartRef.current = null;
						setPendingRestart(null);
						setRestartDelayedUntil(null);
						setStatus("idle");
						return;
					}
					if (typeof updated.delayed_until_ms === "number") {
						nextUntilMs = updated.delayed_until_ms;
						setRestartDelayedUntil(nextUntilMs);
					}
				} catch (err) {
					setError(friendlyUpdaterError(err));
				}
			}

			scheduleReopenPrompt(pending.id, nextUntilMs, pending.countdownSecs);
		},
		[clearDelayTimer, scheduleReopenPrompt],
	);

	const postponeRestart = useCallback(() => {
		const pending = pendingRestartRef.current;
		if (!pending || confirmingRef.current) return;
		clearDelayTimer();
		setRestartPromptOpen(false);
		setRestartDelayedUntil(null);
		if (pending.mode === "remote") {
			void invoke("updater_postpone_restart", { id: pending.id }).catch(() => {});
		}
	}, [clearDelayTimer]);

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
				if (!updateRef.current && pendingRestartRef.current === null) {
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
			clearDelayTimer();
			void releaseUpdateHandle();
		};
	}, [checkForUpdates, clearDelayTimer, releaseUpdateHandle]);

	useEffect(() => {
		let active = true;
		let unlistenPending: (() => void) | undefined;
		let unlistenError: (() => void) | undefined;

		void invoke<RustPendingRestartPayload | null>("updater_get_pending_restart")
			.then((pending) => {
				if (!active || !pending) return;
				applyRemotePending(pending);
			})
			.catch(() => {});

		void listen<RustPendingRestartPayload>("updater:restart_pending", (event) => {
			if (!active) return;
			applyRemotePending(event.payload);
		}).then((fn) => {
			if (active) unlistenPending = fn;
			else fn();
		});

		void listen<string>("updater:restart_error", (event) => {
			if (!active) return;
			confirmingRef.current = false;
			clearDelayTimer();
			pendingRestartRef.current = null;
			setPendingRestart(null);
			setRestartPromptOpen(false);
			setRestartDelayedUntil(null);
			setStatus("error");
			setError(friendlyUpdaterError(event.payload));
		}).then((fn) => {
			if (active) unlistenError = fn;
			else fn();
		});

		return () => {
			active = false;
			unlistenPending?.();
			unlistenError?.();
		};
	}, [applyRemotePending, clearDelayTimer]);

	useEffect(() => {
		if (!restartPromptOpen || !pendingRestart || status !== "ready_to_restart") return;
		if (restartSecondsLeft <= 0) {
			void confirmRestartNow();
			return;
		}
		const id = window.setTimeout(() => {
			setRestartSecondsLeft((prev) => Math.max(0, prev - 1));
		}, 1000);
		return () => window.clearTimeout(id);
	}, [restartPromptOpen, pendingRestart, status, restartSecondsLeft, confirmRestartNow]);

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
				hasPendingRestart: pendingRestart !== null,
			})
		) {
			attemptedVersionRef.current = availableUpdate?.version ?? null;
			void installUpdate("auto");
		}
	}, [enforceAutoUpdate, status, availableUpdate?.version, pendingRestart, installUpdate]);

	return {
		currentVersion,
		status,
		availableUpdate,
		downloadProgress,
		lastCheckedAt,
		error,
		enforceAutoUpdate,
		pendingRestart,
		restartPromptOpen,
		restartSecondsLeft,
		restartDelayedUntil,
		setEnforceAutoUpdate,
		checkForUpdates,
		installUpdate,
		confirmRestartNow,
		delayRestart,
		postponeRestart,
		openRestartPrompt,
	};
}
