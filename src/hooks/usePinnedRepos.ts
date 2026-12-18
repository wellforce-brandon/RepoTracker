import { useCallback, useEffect, useMemo, useState } from "react";
import { getConfig, setConfig } from "@/hooks/useConfig";
import {
	getRepoPinKey,
	PINNED_REPOS_STORAGE_KEY,
	type PinnableRepo,
	parsePinnedReposJson,
	togglePinnedKey,
} from "@/lib/pinned-repos";
import { workerListPinnedRepos, workerPinRepos, workerUnpinRepos } from "@/lib/tauri-pins";

function readInitialPins(): string[] {
	try {
		return parsePinnedReposJson(localStorage.getItem(PINNED_REPOS_STORAGE_KEY));
	} catch {
		return [];
	}
}

let pinnedList: string[] = readInitialPins();
let hydrated = false;
const listeners = new Set<() => void>();

function notifyListeners() {
	for (const listener of listeners) {
		listener();
	}
}

function writeLocalPins(next: string[]) {
	pinnedList = next;
	const serialized = JSON.stringify(next);
	try {
		localStorage.setItem(PINNED_REPOS_STORAGE_KEY, serialized);
	} catch {
		// Ignore localStorage failures
	}
	notifyListeners();
	void setConfig("pinned_repos", serialized).catch(() => {
		// Ignore SQLite failures outside Tauri runtime (e.g. unit tests)
	});
}

function persistToggle(prev: string[], keyRaw: string) {
	const key = keyRaw.trim().toLowerCase();
	if (!key) return;
	const removing = prev.includes(key);
	const next = togglePinnedKey(prev, key);
	writeLocalPins(next);
	if (removing) {
		void workerUnpinRepos([key]).catch(() => {
			// Offline or Worker unconfigured; local pin state still saved
		});
	} else {
		void workerPinRepos([key]).catch(() => {
			// Offline or Worker unconfigured; local pin state still saved
		});
	}
}

async function reconcileWithWorker(localKeys: string[]) {
	try {
		const remote = await workerListPinnedRepos();
		const remoteSet = new Set(remote.repo_keys.map((k) => k.trim().toLowerCase()));
		const localOnly = localKeys.filter((k) => !remoteSet.has(k));
		if (localOnly.length > 0) {
			void workerPinRepos(localOnly).catch(() => {});
		}
		const merged = Array.from(new Set([...remoteSet, ...localKeys]));
		if (merged.length !== pinnedList.length || merged.some((v, i) => v !== pinnedList[i])) {
			writeLocalPins(merged);
		}
	} catch {
		// Worker not configured or offline; stay on local pins
	}
}

function ensureHydrated() {
	if (hydrated) return;
	hydrated = true;
	void getConfig("pinned_repos")
		.then(async (raw) => {
			const fromDb = parsePinnedReposJson(raw);
			const fromStorage = readInitialPins();
			const mergedLocal = Array.from(new Set([...fromDb, ...fromStorage]));
			if (
				mergedLocal.length !== pinnedList.length ||
				mergedLocal.some((v, i) => v !== pinnedList[i])
			) {
				writeLocalPins(mergedLocal);
			}
			await reconcileWithWorker(mergedLocal);
		})
		.catch(() => {
			// Ignore SQLite failures outside Tauri runtime
		});
}

export function usePinnedRepos() {
	const [list, setList] = useState<string[]>(() => pinnedList);

	useEffect(() => {
		const listener = () => setList(pinnedList);
		listeners.add(listener);
		ensureHydrated();
		return () => {
			listeners.delete(listener);
		};
	}, []);

	const pinnedKeys = useMemo(() => new Set(list), [list]);

	const isKeyPinned = useCallback(
		(rawKey: string) => pinnedKeys.has(rawKey.trim().toLowerCase()),
		[pinnedKeys],
	);

	const isRepoPinned = useCallback(
		(repo: PinnableRepo) => pinnedKeys.has(getRepoPinKey(repo)),
		[pinnedKeys],
	);

	const toggleKeyPin = useCallback((rawKey: string) => {
		persistToggle(pinnedList, rawKey);
	}, []);

	const toggleRepoPin = useCallback((repo: PinnableRepo) => {
		persistToggle(pinnedList, getRepoPinKey(repo));
	}, []);

	return {
		pinnedKeys,
		isKeyPinned,
		isRepoPinned,
		toggleKeyPin,
		toggleRepoPin,
	};
}
