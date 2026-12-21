import { IconSparkles, IconTerminal2 } from "@tabler/icons-react";
import {
	type ExperienceMode,
	type StartViewPreference,
	useExperienceMode,
} from "@/hooks/useExperienceMode";
import { type ThemeAccent, type ThemeDensity, type ThemePalette, useTheme } from "@/hooks/useTheme";
import { cn } from "@/lib/cn";

const PALETTE_OPTIONS: Array<{
	id: ThemePalette;
	label: string;
	desc: string;
	swatch: [string, string, string];
}> = [
	{
		id: "system",
		label: "Match Device",
		desc: "Auto light or dark",
		swatch: ["#e6eaf1", "#0c1120", "#5cd8a4"],
	},
	{
		id: "nightfall",
		label: "Nightfall",
		desc: "Deep blue-slate dark",
		swatch: ["#070b14", "#121a2b", "#e8ecf5"],
	},
	{
		id: "graphite",
		label: "Graphite",
		desc: "Neutral OLED dark",
		swatch: ["#09090a", "#17181b", "#eeeff1"],
	},
	{
		id: "daylight",
		label: "Daylight",
		desc: "Cool porcelain light",
		swatch: ["#d3dae5", "#f2f4f8", "#101725"],
	},
	{
		id: "solarized-dark",
		label: "Solarized Dark",
		desc: "Base03 warm teal",
		swatch: ["#00212a", "#04303b", "#eee8d5"],
	},
	{
		id: "solarized-light",
		label: "Solarized Light",
		desc: "Base3 warm paper",
		swatch: ["#e4ddc7", "#f6f0de", "#002b36"],
	},
];

const ACCENT_OPTIONS: Array<{ id: ThemeAccent; label: string; dot: string }> = [
	{ id: "mint", label: "Mint", dot: "oklch(0.75 0.12 165)" },
	{ id: "blue", label: "Blue", dot: "oklch(0.68 0.13 240)" },
	{ id: "amber", label: "Amber", dot: "oklch(0.78 0.09 80)" },
	{ id: "violet", label: "Violet", dot: "oklch(0.68 0.12 305)" },
	{ id: "coral", label: "Coral", dot: "oklch(0.68 0.17 28)" },
	{ id: "slate", label: "Slate", dot: "oklch(0.7 0.025 250)" },
];

export function AppearanceSettings() {
	const { prefs, setPalette, setAccent, setDensity } = useTheme();
	const { mode, setMode, startView, setStartView, isEveryday } = useExperienceMode();

	return (
		<div className="space-y-4">
			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div className="rt-sunken flex flex-col gap-2.5 p-3.5">
					<div className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-3)]">
						Experience Mode
					</div>
					<div className="grid flex-1 grid-cols-2 gap-2">
						{(
							[
								[
									"everyday",
									"Everyday Mode",
									"Plain-English labels, tidy filters, and guided help.",
									IconSparkles,
								],
								[
									"advanced",
									"Advanced Mode",
									"Raw git verdicts, parser stats, and all developer tools.",
									IconTerminal2,
								],
							] as Array<[ExperienceMode, string, string, typeof IconSparkles]>
						).map(([id, label, desc, Icon]) => (
							<button
								key={id}
								type="button"
								aria-pressed={mode === id}
								onClick={() => setMode(id)}
								className={cn(
									"rt-key w-full flex-col items-start justify-start gap-1 p-3 text-left whitespace-normal",
									mode === id && "rt-key-active",
								)}
							>
								<span className="inline-flex items-center gap-1.5 text-xs leading-snug font-semibold">
									<Icon size={14} />
									{label}
								</span>
								<span className="text-[11px] leading-snug font-normal text-[var(--text-3)]">
									{desc}
								</span>
							</button>
						))}
					</div>
				</div>

				<div className="rt-sunken flex flex-col gap-2.5 p-3.5">
					<div className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-3)]">
						Startup Screen
					</div>
					<div className="grid flex-1 grid-cols-3 gap-2">
						{(
							[
								["home", "Home", "Today at a Glance overview"],
								["dashboard", isEveryday ? "Projects" : "Repos", "Open directly to your projects"],
								["plans", "Plans", "Open directly to task plans"],
							] as Array<[StartViewPreference, string, string]>
						).map(([id, label, desc]) => (
							<button
								key={id}
								type="button"
								aria-pressed={startView === id}
								onClick={() => setStartView(id)}
								className={cn(
									"rt-key w-full flex-col items-start justify-start gap-1 p-2.5 text-left whitespace-normal",
									startView === id && "rt-key-active",
								)}
							>
								<span className="text-xs leading-snug font-semibold">{label}</span>
								<span className="text-[11px] leading-snug font-normal text-[var(--text-3)]">
									{desc}
								</span>
							</button>
						))}
					</div>
				</div>
			</div>

			<div>
				<div className="mb-2 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-3)]">
					Palette
				</div>
				<div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
					{PALETTE_OPTIONS.map((opt) => {
						const active = prefs.palette === opt.id;
						return (
							<button
								key={opt.id}
								type="button"
								aria-pressed={active}
								onClick={() => setPalette(opt.id)}
								className={cn(
									"rt-key w-full flex-col items-start justify-start gap-1.5 p-3 text-left whitespace-normal",
									active && "rt-key-active",
								)}
							>
								<div className="flex w-full items-center justify-between gap-2">
									<span className="leading-snug font-semibold text-[var(--text)]">{opt.label}</span>
									<span className="flex shrink-0 items-center gap-1">
										{opt.swatch.map((hex) => (
											<span
												key={hex}
												className="h-3.5 w-3.5 rounded-full border border-[var(--line-2)]"
												style={{ background: hex }}
											/>
										))}
									</span>
								</div>
								<span className="text-[11px] leading-snug font-normal text-[var(--text-3)]">
									{opt.desc}
								</span>
							</button>
						);
					})}
				</div>
			</div>

			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
				<div className="rt-sunken flex flex-col gap-2.5 p-3.5">
					<div className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-3)]">
						Accent Hue
					</div>
					<div className="grid flex-1 grid-cols-3 gap-2">
						{ACCENT_OPTIONS.map((acc) => {
							const active = prefs.accent === acc.id;
							return (
								<button
									key={acc.id}
									type="button"
									aria-pressed={active}
									onClick={() => setAccent(acc.id)}
									className={cn("rt-key min-h-[32px] px-2.5 text-xs", active && "rt-key-active")}
								>
									<span
										className="h-3 w-3 shrink-0 rounded-full border border-black/20"
										style={{ background: acc.dot }}
									/>
									<span>{acc.label}</span>
								</button>
							);
						})}
					</div>
				</div>

				<div className="rt-sunken flex flex-col gap-2.5 p-3.5">
					<div className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-3)]">
						Desktop Row Density
					</div>
					<div className="grid flex-1 grid-cols-2 gap-2">
						{(
							[
								["roomy", "Roomy", "44px table rows"],
								["compact", "Compact", "36px dense rows"],
							] as Array<[ThemeDensity, string, string]>
						).map(([id, label, desc]) => (
							<button
								key={id}
								type="button"
								aria-pressed={prefs.density === id}
								onClick={() => setDensity(id)}
								className={cn(
									"rt-key w-full flex-col items-start justify-center gap-1 p-3 text-left whitespace-normal",
									prefs.density === id && "rt-key-active",
								)}
							>
								<span className="text-xs leading-snug font-semibold">{label}</span>
								<span className="text-[11px] leading-snug font-normal text-[var(--text-3)]">
									{desc}
								</span>
							</button>
						))}
					</div>
				</div>
			</div>
		</div>
	);
}
