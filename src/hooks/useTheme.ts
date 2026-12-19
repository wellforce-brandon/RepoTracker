import { useCallback, useEffect, useState } from "react";

export type ThemePalette =
	| "system"
	| "nightfall"
	| "graphite"
	| "daylight"
	| "solarized-dark"
	| "solarized-light";

export type ResolvedPalette = Exclude<ThemePalette, "system">;

export type ThemeAccent = "mint" | "blue" | "amber" | "violet" | "coral" | "slate";

export type ThemeDensity = "roomy" | "compact";

export interface ThemePrefs {
	palette: ThemePalette;
	accent: ThemeAccent;
	density: ThemeDensity;
}

const STORAGE_KEY = "repotracker:theme";
const THEME_EVENT = "repotracker:theme-change";

export const DEFAULT_THEME_PREFS: ThemePrefs = {
	palette: "nightfall",
	accent: "mint",
	density: "roomy",
};

const VALID_PALETTES = new Set<ThemePalette>([
	"system",
	"nightfall",
	"graphite",
	"daylight",
	"solarized-dark",
	"solarized-light",
]);

const VALID_ACCENTS = new Set<ThemeAccent>(["mint", "blue", "amber", "violet", "coral", "slate"]);

function resolvePalette(palette: ThemePalette): ResolvedPalette {
	if (palette !== "system") return palette;
	if (typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: light)").matches) {
		return "daylight";
	}
	return "nightfall";
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

export function readThemePrefs(): ThemePrefs {
	if (typeof window === "undefined") return DEFAULT_THEME_PREFS;
	try {
		const raw = window.localStorage.getItem(STORAGE_KEY);
		if (!raw) return DEFAULT_THEME_PREFS;
		const parsed: unknown = JSON.parse(raw);
		if (!isRecord(parsed)) return DEFAULT_THEME_PREFS;
		const palette =
			typeof parsed.palette === "string" && VALID_PALETTES.has(parsed.palette as ThemePalette)
				? (parsed.palette as ThemePalette)
				: DEFAULT_THEME_PREFS.palette;
		const accent =
			typeof parsed.accent === "string" && VALID_ACCENTS.has(parsed.accent as ThemeAccent)
				? (parsed.accent as ThemeAccent)
				: DEFAULT_THEME_PREFS.accent;
		const density: ThemeDensity = parsed.density === "compact" ? "compact" : "roomy";
		return { palette, accent, density };
	} catch {
		return DEFAULT_THEME_PREFS;
	}
}

export function applyThemePrefs(prefs: ThemePrefs): void {
	if (typeof document === "undefined") return;
	const root = document.documentElement;
	root.setAttribute("data-palette", resolvePalette(prefs.palette));
	root.setAttribute("data-accent", prefs.accent);
	root.setAttribute("data-density", prefs.density);
}

function persistAndBroadcast(prefs: ThemePrefs): void {
	applyThemePrefs(prefs);
	if (typeof window === "undefined") return;
	try {
		window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
	} catch {
		// Ignore storage quota or sandbox errors
	}
	window.dispatchEvent(new CustomEvent(THEME_EVENT));
}

export function useTheme() {
	const [prefs, setPrefs] = useState<ThemePrefs>(() => readThemePrefs());

	useEffect(() => {
		applyThemePrefs(prefs);
	}, [prefs]);

	useEffect(() => {
		const handleSync = () => setPrefs(readThemePrefs());
		window.addEventListener(THEME_EVENT, handleSync);
		return () => window.removeEventListener(THEME_EVENT, handleSync);
	}, []);

	useEffect(() => {
		if (prefs.palette !== "system") return;
		const mq = window.matchMedia("(prefers-color-scheme: light)");
		const handleChange = () => applyThemePrefs(prefs);
		mq.addEventListener("change", handleChange);
		return () => mq.removeEventListener("change", handleChange);
	}, [prefs]);

	const updatePrefs = useCallback((patch: Partial<ThemePrefs>) => {
		setPrefs((prev) => {
			const next: ThemePrefs = { ...prev, ...patch };
			persistAndBroadcast(next);
			return next;
		});
	}, []);

	return {
		prefs,
		resolvedPalette: resolvePalette(prefs.palette),
		setPalette: useCallback((palette: ThemePalette) => updatePrefs({ palette }), [updatePrefs]),
		setAccent: useCallback((accent: ThemeAccent) => updatePrefs({ accent }), [updatePrefs]),
		setDensity: useCallback((density: ThemeDensity) => updatePrefs({ density }), [updatePrefs]),
	};
}
