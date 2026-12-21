import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getConfigMock = vi.fn();
const setConfigMock = vi.fn();

vi.mock("@/hooks/useConfig", () => ({
	getConfig: (...args: unknown[]) => getConfigMock(...args),
	setConfig: (...args: unknown[]) => setConfigMock(...args),
}));

import {
	ExperienceModeProvider,
	hydrateExperiencePreferences,
	parseExperienceMode,
	parseStartView,
	persistExperienceMode,
	persistStartView,
	useExperienceMode,
} from "./useExperienceMode";

function ModeProbe() {
	const { mode, startView, isEveryday, isAdvanced } = useExperienceMode();
	return (
		<div>
			{mode}|{startView}|{String(isEveryday)}|{String(isAdvanced)}
		</div>
	);
}

describe("useExperienceMode", () => {
	beforeEach(() => {
		getConfigMock.mockReset();
		setConfigMock.mockReset();
	});

	it("defaults to everyday mode and home start view", () => {
		const fallbackHtml = renderToStaticMarkup(<ModeProbe />);
		expect(fallbackHtml).toContain("everyday|home|true|false");

		const providerHtml = renderToStaticMarkup(
			<ExperienceModeProvider>
				<ModeProbe />
			</ExperienceModeProvider>,
		);
		expect(providerHtml).toContain("everyday|home|true|false");
	});

	it("supports advanced initial mode via provider", () => {
		const html = renderToStaticMarkup(
			<ExperienceModeProvider initialMode="advanced" initialStartView="plans">
				<ModeProbe />
			</ExperienceModeProvider>,
		);
		expect(html).toContain("advanced|plans|false|true");
	});

	it("hydrates preferences via getConfig and falls back safely on unknown values", async () => {
		getConfigMock.mockImplementation(async (key: string) => {
			if (key === "ui_experience_mode") return "advanced";
			if (key === "default_start_view") return "dashboard";
			return null;
		});

		const loaded = await hydrateExperiencePreferences();
		expect(loaded).toEqual({ mode: "advanced", startView: "dashboard" });
		expect(getConfigMock).toHaveBeenCalledWith("ui_experience_mode");
		expect(getConfigMock).toHaveBeenCalledWith("default_start_view");

		expect(parseExperienceMode(null)).toBe("everyday");
		expect(parseExperienceMode("invalid")).toBe("everyday");
		expect(parseStartView("unknown")).toBe("home");
	});

	it("persists mode and startup view via setConfig", async () => {
		setConfigMock.mockResolvedValue(undefined);
		await persistExperienceMode("advanced");
		await persistStartView("plans");

		expect(setConfigMock).toHaveBeenCalledWith("ui_experience_mode", "advanced");
		expect(setConfigMock).toHaveBeenCalledWith("default_start_view", "plans");
	});
});
