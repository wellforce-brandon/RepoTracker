import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react";
import { getConfig, setConfig } from "@/hooks/useConfig";

export type ExperienceMode = "everyday" | "advanced";
export type StartViewPreference = "home" | "dashboard" | "plans";

export interface ExperienceModeContextValue {
	mode: ExperienceMode;
	isEveryday: boolean;
	isAdvanced: boolean;
	startView: StartViewPreference;
	hydrated: boolean;
	setMode: (next: ExperienceMode) => void;
	toggleMode: () => void;
	setStartView: (next: StartViewPreference) => void;
}

export function parseExperienceMode(raw: string | null): ExperienceMode {
	return raw === "advanced" ? "advanced" : "everyday";
}

export function parseStartView(raw: string | null): StartViewPreference {
	if (raw === "dashboard" || raw === "plans" || raw === "home") {
		return raw;
	}
	return "home";
}

export async function hydrateExperiencePreferences(): Promise<{
	mode: ExperienceMode;
	startView: StartViewPreference;
}> {
	const [savedMode, savedStart] = await Promise.all([
		getConfig("ui_experience_mode"),
		getConfig("default_start_view"),
	]);
	return {
		mode: parseExperienceMode(savedMode),
		startView: parseStartView(savedStart),
	};
}

export async function persistExperienceMode(next: ExperienceMode): Promise<void> {
	await setConfig("ui_experience_mode", next);
}

export async function persistStartView(next: StartViewPreference): Promise<void> {
	await setConfig("default_start_view", next);
}

const DEFAULT_CONTEXT: ExperienceModeContextValue = {
	mode: "everyday",
	isEveryday: true,
	isAdvanced: false,
	startView: "home",
	hydrated: true,
	setMode: () => {},
	toggleMode: () => {},
	setStartView: () => {},
};

const ExperienceModeContext = createContext<ExperienceModeContextValue>(DEFAULT_CONTEXT);

interface ExperienceModeProviderProps {
	children: ReactNode;
	initialMode?: ExperienceMode;
	initialStartView?: StartViewPreference;
}

export function ExperienceModeProvider({
	children,
	initialMode = "everyday",
	initialStartView = "home",
}: ExperienceModeProviderProps) {
	const [mode, setModeState] = useState<ExperienceMode>(initialMode);
	const [startView, setStartViewState] = useState<StartViewPreference>(initialStartView);
	const [hydrated, setHydrated] = useState(false);

	useEffect(() => {
		let cancelled = false;
		async function hydrate() {
			try {
				const prefs = await hydrateExperiencePreferences();
				if (cancelled) return;
				setModeState(prefs.mode);
				setStartViewState(prefs.startView);
			} catch (err) {
				console.error("[useExperienceMode] failed to hydrate preferences:", err);
			} finally {
				if (!cancelled) {
					setHydrated(true);
				}
			}
		}
		void hydrate();
		return () => {
			cancelled = true;
		};
	}, []);

	const setMode = useCallback((next: ExperienceMode) => {
		setModeState(next);
		void persistExperienceMode(next).catch((err) => {
			console.error("[useExperienceMode] failed to save ui_experience_mode:", err);
		});
	}, []);

	const toggleMode = useCallback(() => {
		setModeState((prev) => {
			const next: ExperienceMode = prev === "everyday" ? "advanced" : "everyday";
			void persistExperienceMode(next).catch((err) => {
				console.error("[useExperienceMode] failed to save ui_experience_mode:", err);
			});
			return next;
		});
	}, []);

	const setStartView = useCallback((next: StartViewPreference) => {
		setStartViewState(next);
		void persistStartView(next).catch((err) => {
			console.error("[useExperienceMode] failed to save default_start_view:", err);
		});
	}, []);

	const value = useMemo<ExperienceModeContextValue>(
		() => ({
			mode,
			isEveryday: mode === "everyday",
			isAdvanced: mode === "advanced",
			startView,
			hydrated,
			setMode,
			toggleMode,
			setStartView,
		}),
		[mode, startView, hydrated, setMode, toggleMode, setStartView],
	);

	return <ExperienceModeContext.Provider value={value}>{children}</ExperienceModeContext.Provider>;
}

export function useExperienceMode(): ExperienceModeContextValue {
	return useContext(ExperienceModeContext);
}
