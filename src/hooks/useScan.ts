import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useRef, useState } from "react";

export interface ScanState {
	scanning: boolean;
	currentRepo: string;
	scannedCount: number;
	errorCount: number;
	errors: string[];
}

export function useScan() {
	const [state, setState] = useState<ScanState>({
		scanning: false,
		currentRepo: "",
		scannedCount: 0,
		errorCount: 0,
		errors: [],
	});
	const unlisteners = useRef<Array<() => void>>([]);

	const startListening = useCallback(async () => {
		setState({
			scanning: true,
			currentRepo: "",
			scannedCount: 0,
			errorCount: 0,
			errors: [],
		});

		const u1 = await listen<string>("scan:progress", (event) => {
			setState((prev) => ({
				...prev,
				currentRepo: event.payload,
				scannedCount: prev.scannedCount + 1,
			}));
		});

		const u2 = await listen<string>("scan:error", (event) => {
			setState((prev) => ({
				...prev,
				errorCount: prev.errorCount + 1,
				errors: [...prev.errors.slice(-4), event.payload],
			}));
		});

		const u3 = await listen<string>("scan:github_progress", (event) => {
			setState((prev) => ({
				...prev,
				currentRepo: event.payload,
			}));
		});

		unlisteners.current.push(u1, u2, u3);
	}, []);

	const stopListening = useCallback(() => {
		for (const unlisten of unlisteners.current) {
			unlisten();
		}
		unlisteners.current = [];
		setState((prev) => ({ ...prev, scanning: false }));
	}, []);

	useEffect(() => {
		return () => {
			for (const unlisten of unlisteners.current) {
				unlisten();
			}
		};
	}, []);

	return { ...state, startListening, stopListening };
}
