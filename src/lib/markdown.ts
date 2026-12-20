export interface FrontmatterEntry {
	key: string;
	value: string;
}

export interface MarkdownListItem {
	id: string;
	text: string;
	depth: number;
	checkbox?: "done" | "open" | "partial";
}

export interface MarkdownQuoteLine {
	id: string;
	text: string;
}

export interface MarkdownTableCell {
	id: string;
	text: string;
}

export interface MarkdownTableRow {
	id: string;
	cells: MarkdownTableCell[];
}

export type MarkdownBlock =
	| { id: string; anchorId: string; type: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; text: string }
	| { id: string; type: "code"; lang: string; code: string }
	| { id: string; type: "hr" }
	| { id: string; type: "blockquote"; lines: MarkdownQuoteLine[] }
	| { id: string; type: "table"; headers: MarkdownTableCell[]; rows: MarkdownTableRow[] }
	| { id: string; type: "list"; ordered: boolean; items: MarkdownListItem[] }
	| { id: string; type: "paragraph"; text: string };

export type InlineToken =
	| { type: "text"; text: string }
	| { type: "code"; text: string }
	| { type: "bold"; text: string }
	| { type: "italic"; text: string }
	| { type: "strike"; text: string }
	| { type: "link"; label: string; href: string };

export function parseFrontmatter(raw: string): {
	frontmatter: FrontmatterEntry[];
	body: string;
} {
	const cleaned = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
	const lines = cleaned.split("\n");
	if (lines[0]?.trim() !== "---") {
		return { frontmatter: [], body: cleaned };
	}

	let closeIdx = -1;
	for (let i = 1; i < lines.length; i++) {
		const trimmed = lines[i]?.trim() ?? "";
		if (trimmed === "---" || trimmed === "...") {
			closeIdx = i;
			break;
		}
	}
	if (closeIdx === -1) {
		return { frontmatter: [], body: cleaned };
	}

	const entries: FrontmatterEntry[] = [];
	for (let i = 1; i < closeIdx; i++) {
		const line = lines[i] ?? "";
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith("#")) continue;

		if ((line.startsWith(" ") || line.startsWith("\t")) && trimmed.startsWith("- ")) {
			const prev = entries[entries.length - 1];
			if (prev) {
				const item = trimmed.slice(2).trim();
				prev.value = prev.value ? `${prev.value}, ${item}` : item;
			}
			continue;
		}

		const colonIdx = trimmed.indexOf(":");
		if (colonIdx > 0) {
			const key = trimmed.slice(0, colonIdx).trim();
			const value = trimmed.slice(colonIdx + 1).trim();
			entries.push({ key, value });
		}
	}

	const body = lines.slice(closeIdx + 1).join("\n");
	return { frontmatter: entries, body };
}

function splitTableRow(line: string): string[] {
	const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
	return trimmed.split("|").map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
	const trimmed = line.trim();
	if (!trimmed.includes("|")) return false;
	const cells = splitTableRow(trimmed);
	return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function isHorizontalRule(line: string): boolean {
	const trimmed = line.trim();
	return /^([-*_])(?:\s*\1){2,}$/.test(trimmed);
}

const UL_RE = /^(\s*)[-*+]\s+(.*)$/;
const OL_RE = /^(\s*)\d+[.)]\s+(.*)$/;
const CHECKBOX_RE = /^\[([ xX~/])\]\s+(.*)$/;

export function slugifyHeadingId(text: string, seen?: Map<string, number>): string {
	const base =
		text
			.toLowerCase()
			.replace(/`([^`]+)`/g, "$1")
			.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
			.replace(/[^a-z0-9\s-]/g, "")
			.trim()
			.replace(/\s+/g, "-")
			.replace(/-+/g, "-") || "section";
	if (!seen) return `md-${base}`;
	const count = (seen.get(base) ?? 0) + 1;
	seen.set(base, count);
	return count === 1 ? `md-${base}` : `md-${base}-${count}`;
}

function parseListLine(line: string): {
	ordered: boolean;
	depth: number;
	text: string;
	checkbox?: "done" | "open" | "partial";
} | null {
	const ul = UL_RE.exec(line);
	if (ul) {
		const indent = ul[1]?.replace(/\t/g, "  ").length ?? 0;
		const rest = ul[2] ?? "";
		const cb = CHECKBOX_RE.exec(rest);
		if (cb) {
			const mark = cb[1] ?? " ";
			const checkbox =
				mark === "x" || mark === "X" ? "done" : mark === "~" || mark === "/" ? "partial" : "open";
			return { ordered: false, depth: Math.floor(indent / 2), text: cb[2] ?? "", checkbox };
		}
		return { ordered: false, depth: Math.floor(indent / 2), text: rest };
	}
	const ol = OL_RE.exec(line);
	if (ol) {
		const indent = ol[1]?.replace(/\t/g, "  ").length ?? 0;
		return { ordered: true, depth: Math.floor(indent / 2), text: ol[2] ?? "" };
	}
	return null;
}

function isBlockStart(lines: string[], idx: number): boolean {
	const line = lines[idx] ?? "";
	const trimmed = line.trim();
	if (!trimmed) return true;
	if (/^```/.test(trimmed)) return true;
	if (/^#{1,6}\s+/.test(trimmed)) return true;
	if (isHorizontalRule(trimmed)) return true;
	if (trimmed.startsWith(">")) return true;
	if (parseListLine(line) !== null) return true;
	if (trimmed.includes("|") && idx + 1 < lines.length && isTableSeparator(lines[idx + 1] ?? "")) {
		return true;
	}
	return false;
}

export function parseMarkdownBlocks(body: string): MarkdownBlock[] {
	const lines = body.replace(/\r\n/g, "\n").split("\n");
	const blocks: MarkdownBlock[] = [];
	const seenAnchors = new Map<string, number>();
	let i = 0;
	let seq = 0;
	const nextId = (prefix: string) => `${prefix}-${++seq}`;

	while (i < lines.length) {
		const line = lines[i] ?? "";
		const trimmed = line.trim();

		if (!trimmed) {
			i++;
			continue;
		}

		// Fenced code block
		const fenceMatch = /^(`{3,}|~{3,})(.*)$/.exec(trimmed);
		if (fenceMatch) {
			const fence = fenceMatch[1] ?? "```";
			const lang = (fenceMatch[2] ?? "").trim();
			const codeLines: string[] = [];
			i++;
			while (i < lines.length && !(lines[i] ?? "").trim().startsWith(fence)) {
				codeLines.push(lines[i] ?? "");
				i++;
			}
			if (i < lines.length) i++;
			blocks.push({ id: nextId("code"), type: "code", lang, code: codeLines.join("\n") });
			continue;
		}

		// ATX Heading
		const headingMatch = /^(#{1,6})\s+(.*)$/.exec(trimmed);
		if (headingMatch) {
			const level = Math.min(6, headingMatch[1]?.length ?? 1) as 1 | 2 | 3 | 4 | 5 | 6;
			const text = (headingMatch[2] ?? "").replace(/\s+#+\s*$/, "").trim();
			const anchorId = slugifyHeadingId(text, seenAnchors);
			blocks.push({ id: nextId("h"), anchorId, type: "heading", level, text });
			i++;
			continue;
		}

		// Horizontal rule
		if (isHorizontalRule(trimmed)) {
			blocks.push({ id: nextId("hr"), type: "hr" });
			i++;
			continue;
		}

		// Blockquote
		if (trimmed.startsWith(">")) {
			const quoteLines: MarkdownQuoteLine[] = [];
			while (i < lines.length && (lines[i] ?? "").trim().startsWith(">")) {
				quoteLines.push({
					id: nextId("q"),
					text: (lines[i] ?? "").trim().replace(/^>\s?/, ""),
				});
				i++;
			}
			blocks.push({ id: nextId("bq"), type: "blockquote", lines: quoteLines });
			continue;
		}

		// Table
		if (trimmed.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1] ?? "")) {
			const headers: MarkdownTableCell[] = splitTableRow(trimmed).map((text) => ({
				id: nextId("th"),
				text,
			}));
			i += 2;
			const rows: MarkdownTableRow[] = [];
			while (i < lines.length) {
				const rowLine = (lines[i] ?? "").trim();
				if (!rowLine?.includes("|")) break;
				rows.push({
					id: nextId("tr"),
					cells: splitTableRow(rowLine).map((text) => ({ id: nextId("td"), text })),
				});
				i++;
			}
			blocks.push({ id: nextId("tbl"), type: "table", headers, rows });
			continue;
		}

		// List
		const firstItem = parseListLine(line);
		if (firstItem) {
			const items: MarkdownListItem[] = [
				{
					id: nextId("li"),
					text: firstItem.text,
					depth: firstItem.depth,
					checkbox: firstItem.checkbox,
				},
			];
			const ordered = firstItem.ordered;
			i++;
			while (i < lines.length) {
				const next = parseListLine(lines[i] ?? "");
				if (!next || (next.depth === 0 && next.ordered !== ordered)) break;
				items.push({
					id: nextId("li"),
					text: next.text,
					depth: next.depth,
					checkbox: next.checkbox,
				});
				i++;
			}
			blocks.push({ id: nextId("list"), type: "list", ordered, items });
			continue;
		}

		// Paragraph
		const paraLines: string[] = [trimmed];
		i++;
		while (i < lines.length && !isBlockStart(lines, i)) {
			paraLines.push((lines[i] ?? "").trim());
			i++;
		}
		blocks.push({ id: nextId("p"), type: "paragraph", text: paraLines.join(" ") });
	}

	return blocks;
}

const INLINE_RE = /(`[^`]+`|\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|\*[^*\n]+\*)/g;

function isSafeHttpUrl(url: string): boolean {
	return /^https?:\/\/\S+$/i.test(url.trim());
}

export function parseInlineMarkdown(text: string): InlineToken[] {
	const tokens: InlineToken[] = [];
	let lastIndex = 0;

	for (const match of text.matchAll(INLINE_RE)) {
		const idx = match.index ?? 0;
		if (idx > lastIndex) {
			tokens.push({ type: "text", text: text.slice(lastIndex, idx) });
		}
		const raw = match[0];
		if (raw.startsWith("`") && raw.endsWith("`")) {
			tokens.push({ type: "code", text: raw.slice(1, -1) });
		} else if (raw.startsWith("[")) {
			const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(raw);
			if (linkMatch && isSafeHttpUrl(linkMatch[2] ?? "")) {
				tokens.push({
					type: "link",
					label: linkMatch[1] ?? raw,
					href: (linkMatch[2] ?? "").trim(),
				});
			} else {
				tokens.push({ type: "text", text: raw });
			}
		} else if (
			(raw.startsWith("**") && raw.endsWith("**")) ||
			(raw.startsWith("__") && raw.endsWith("__"))
		) {
			tokens.push({ type: "bold", text: raw.slice(2, -2) });
		} else if (raw.startsWith("~~") && raw.endsWith("~~")) {
			tokens.push({ type: "strike", text: raw.slice(2, -2) });
		} else if (raw.startsWith("*") && raw.endsWith("*")) {
			tokens.push({ type: "italic", text: raw.slice(1, -1) });
		} else {
			tokens.push({ type: "text", text: raw });
		}
		lastIndex = idx + raw.length;
	}

	if (lastIndex < text.length) {
		tokens.push({ type: "text", text: text.slice(lastIndex) });
	}
	return tokens;
}
