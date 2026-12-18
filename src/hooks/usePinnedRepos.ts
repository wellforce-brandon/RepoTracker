import { useCallback, useEffect, useMemo, useState } from "react";
import { getConfig, setConfig } from "@/hooks/useConfig";
import {
	getRepoPinKey,
	PINNED_REPOS_STORAGE_KEY,
	type PinnableRepo,
	parsePinnedReposJson,
	togglePinnedKey,
} from "@/lib/pinned-repos";

function readInitialPins(): string[] {
	try {
		return parsePinnedReposJson(localStorage.getItem(PINNED_REPOS_STORAGE_KEY));
	} catch {
		return [];
	}
}

let pinnedList: string[] = readInitialPins();
let sqliteHydrated = false;
const listeners = new Set<() => void>();

function notifyListeners() {
	for (const listener of listeners) {
		listener();
	}
}

function persistPins(next: string[]) {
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

function ensureSqliteHydrated() {
	if (sqliteHydrated) return;
	sqliteHydrated = true;
	void getConfig("pinned_repos")
		.then((raw) => {
			if (!raw) return;
			const fromDb = parsePinnedReposJson(raw);
			const fromStorage = readInitialPins();
			if (fromDb.length === 0 && fromStorage.length > 0) {
				void setConfig("pinned_repos", JSON.stringify(fromStorage)).catch(() => {});
				return;
			}
			const merged = Array.from(new Set([...fromDb, ...fromStorage]));
			if (merged.length !== pinnedList.length || merged.some((v, i) => v !== pinnedList[i])) {
				pinnedList = merged;
				try {
					localStorage.setItem(PINNED_REPOS_STORAGE_KEY, JSON.stringify(merged));
				} catch {
					// Ignore localStorage failures
				}
				notifyListeners();
			}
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
		ensureSqliteHydrated();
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
		persistPins(togglePinnedKey(pinnedList, rawKey));
	}, []);

	const toggleRepoPin = useCallback((repo: PinnableRepo) => {
		persistPins(togglePinnedKey(pinnedList, getRepoPinKey(repo)));
	}, []);

	return {
		pinnedKeys,
		isKeyPinned,
		isRepoPinned,
		toggleKeyPin,
		toggleRepoPin,
	};
}
