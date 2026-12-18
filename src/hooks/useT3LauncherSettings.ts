import { useCallback, useEffect, useState } from "react";
import { getConfig, setConfig } from "@/hooks/useConfig";

export interface T3LauncherSettings {
	provider: string;
	model: string;
	autoSaveHandoff: boolean;
}

const DEFAULT_SETTINGS: T3LauncherSettings = {
	provider: "",
	model: "",
	autoSaveHandoff: false,
};

const SETTINGS_EVENT = "repotracker:t3-settings-changed";

export function useT3LauncherSettings() {
	const [settings, setSettings] = useState<T3LauncherSettings>(DEFAULT_SETTINGS);

	const load = useCallback(async () => {
		const [provider, model, autoSave] = await Promise.all([
			getConfig("t3_provider"),
			getConfig("t3_model"),
			getConfig("t3_auto_save_handoff"),
		]);
		setSettings({
			provider: provider?.trim() ?? "",
			model: model?.trim() ?? "",
			autoSaveHandoff: autoSave === "true",
		});
	}, []);

	useEffect(() => {
		void load();
		const handler = () => {
			void load();
		};
		window.addEventListener(SETTINGS_EVENT, handler);
		return () => window.removeEventListener(SETTINGS_EVENT, handler);
	}, [load]);

	const save = useCallback(async (next: T3LauncherSettings) => {
		const provider = next.provider.trim();
		const model = next.model.trim();
		if ((provider && !model) || (!provider && model)) {
			throw new Error("Set both Provider and Model, or leave both blank to use the T3 default.");
		}
		await Promise.all([
			setConfig("t3_provider", provider),
			setConfig("t3_model", model),
			setConfig("t3_auto_save_handoff", next.autoSaveHandoff ? "true" : "false"),
		]);
		setSettings({ provider, model, autoSaveHandoff: next.autoSaveHandoff });
		window.dispatchEvent(new CustomEvent(SETTINGS_EVENT));
	}, []);

	return { settings, save, reload: load };
}
