// @ts-expect-error -- Vitest runs in Node; @types/node is intentionally omitted from browser tsconfig.
import { readFileSync } from "node:fs";
// @ts-expect-error -- Vitest runs in Node; @types/node is intentionally omitted from browser tsconfig.
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

type Rgb = [number, number, number];

const PALETTES = [
	"nightfall",
	"graphite",
	"daylight",
	"solarized-dark",
	"solarized-light",
] as const;
const ACCENTS = ["mint", "blue", "amber", "violet", "coral", "slate"] as const;
const TEXT_TOKENS = [
	"--text",
	"--text-2",
	"--text-3",
	"--success",
	"--warning",
	"--danger",
	"--info",
] as const;
const SURFACE_TOKENS = ["--well", "--bg", "--panel", "--raised"] as const;

function parseCssVars(block: string): Record<string, string> {
	const out: Record<string, string> = {};
	const regex = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
	for (const match of block.matchAll(regex)) {
		const key = match[1];
		const val = match[2];
		if (key && val) out[key] = val.trim();
	}
	return out;
}

function hexToRgb(hex: string): Rgb {
	const clean = hex.replace("#", "").trim();
	const full =
		clean.length === 3
			? clean
					.split("")
					.map((ch) => ch + ch)
					.join("")
			: clean;
	const n = Number.parseInt(full, 16);
	return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function clamp01(v: number): number {
	return Math.max(0, Math.min(1, v));
}

function linearToSrgb(c: number): number {
	const clamped = clamp01(c);
	return clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055;
}

function oklchToRgb(l: number, c: number, hDeg: number): Rgb {
	const hRad = (hDeg * Math.PI) / 180;
	const a = c * Math.cos(hRad);
	const b = c * Math.sin(hRad);

	const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
	const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
	const s_ = l - 0.0894841775 * a - 1.291485548 * b;

	const l3 = l_ * l_ * l_;
	const m3 = m_ * m_ * m_;
	const s3 = s_ * s_ * s_;

	const rLin = 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3;
	const gLin = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3;
	const bLin = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3;

	return [linearToSrgb(rLin), linearToSrgb(gLin), linearToSrgb(bLin)];
}

function relLuminance([r, g, b]: Rgb): number {
	const toLin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
	return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

function contrastRatio(fg: Rgb, bg: Rgb): number {
	const l1 = relLuminance(fg);
	const l2 = relLuminance(bg);
	return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function extractRuleBlocks(css: string): Array<{ selector: string; vars: Record<string, string> }> {
	const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
	const blocks: Array<{ selector: string; vars: Record<string, string> }> = [];
	const regex = /([^{}]+)\{([^{}]+)\}/g;
	for (const match of clean.matchAll(regex)) {
		const sel = match[1];
		const body = match[2];
		if (sel && body) blocks.push({ selector: sel.trim(), vars: parseCssVars(body) });
	}
	return blocks;
}

function req(vars: Record<string, string>, key: string): string {
	const val = vars[key];
	if (!val) throw new Error(`Missing CSS token ${key}`);
	return val;
}

describe("palettes.css WCAG AA contrast", () => {
	const cssPath = resolve(
		// @ts-expect-error -- Vitest runs in Node; @types/node is intentionally omitted from browser tsconfig.
		process.cwd(),
		"src/styles/palettes.css",
	);
	const palettesCss = readFileSync(cssPath, "utf8") as string;
	const blocks = extractRuleBlocks(palettesCss);

	function getPaletteVars(palette: string): Record<string, string> {
		const block = blocks.find((b) => b.selector.includes(`[data-palette="${palette}"]`));
		if (!block) throw new Error(`Missing palette block for ${palette}`);
		return block.vars;
	}

	function getAccentVars(palette: string, accent: string): Record<string, string> {
		const standard = blocks.find((b) =>
			b.selector.includes(`[data-palette][data-accent="${accent}"]`),
		);
		if (!standard) throw new Error(`Missing standard accent block for ${accent}`);
		if (!palette.startsWith("solarized")) return standard.vars;
		const sol = blocks.find((b) =>
			b.selector.includes(`[data-palette^="solarized"][data-accent="${accent}"]`),
		);
		return { ...standard.vars, ...(sol?.vars ?? {}) };
	}

	it("keeps all text and semantic tokens >= 4.5:1 on every surface tier", () => {
		const failures: string[] = [];
		for (const palette of PALETTES) {
			const vars = getPaletteVars(palette);
			for (const surface of SURFACE_TOKENS) {
				const surfHex = req(vars, surface);
				const bg = hexToRgb(surfHex);
				for (const token of TEXT_TOKENS) {
					const fgHex = req(vars, token);
					const ratio = contrastRatio(hexToRgb(fgHex), bg);
					if (ratio < 4.5) {
						failures.push(
							`${palette}: ${token} (${fgHex}) on ${surface} (${surfHex}) = ${ratio.toFixed(2)}:1`,
						);
					}
				}
			}
		}
		expect(failures).toEqual([]);
	});

	it("keeps --on-accent on --accent and --accent-ink on --panel/--raised >= 4.5:1 across all 30 combos", () => {
		const failures: string[] = [];
		for (const palette of PALETTES) {
			const pv = getPaletteVars(palette);
			const isDark = Number(req(pv, "--is-dark")) === 1;
			const inkL = Number(req(pv, "--acc-ink-l"));
			const inkCs = Number(req(pv, "--acc-ink-cs"));
			const panelRgb = hexToRgb(req(pv, "--panel"));
			const raisedRgb = hexToRgb(req(pv, "--raised"));

			for (const accent of ACCENTS) {
				const av = getAccentVars(palette, accent);
				const h = Number(req(av, "--acc-h"));
				const c = Number(req(av, "--acc-c"));
				const accL = Number(req(av, isDark ? "--acc-l-dark" : "--acc-l-light"));
				const onAcc = hexToRgb(req(av, isDark ? "--on-acc-dark" : "--on-acc-light"));
				const accRgb = oklchToRgb(accL, c, h);
				const inkRgb = oklchToRgb(inkL, c * inkCs, h);

				const fillRatio = contrastRatio(onAcc, accRgb);
				if (fillRatio < 4.5) {
					failures.push(`${palette}/${accent}: on-accent on accent = ${fillRatio.toFixed(2)}:1`);
				}
				const panelRatio = contrastRatio(inkRgb, panelRgb);
				if (panelRatio < 4.5) {
					failures.push(`${palette}/${accent}: accent-ink on panel = ${panelRatio.toFixed(2)}:1`);
				}
				const raisedRatio = contrastRatio(inkRgb, raisedRgb);
				if (raisedRatio < 4.5) {
					failures.push(`${palette}/${accent}: accent-ink on raised = ${raisedRatio.toFixed(2)}:1`);
				}
			}
		}
		expect(failures).toEqual([]);
	});
});
