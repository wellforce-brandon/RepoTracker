import { type MarkdownBlock, parseFrontmatter, parseMarkdownBlocks } from "@/lib/markdown";

export type VisualPlanStatus = "complete" | "in_progress" | "incomplete" | "deferred" | "ignored";
export type VisualTaskStatus = "complete" | "in_progress" | "incomplete";

export interface VisualOutlineHeading {
	anchorId: string;
	level: number;
	text: string;
}

export interface RawSectionTask {
	text: string;
	status: VisualTaskStatus;
	source: string;
}

export interface MarkdownSection {
	anchorId: string;
	level: number;
	title: string;
	keyword: string | null;
	number: string | null;
	deferred: boolean;
	headingStatus: VisualPlanStatus | null;
	summarySnippet: string | null;
	tasks: RawSectionTask[];
}

const PHASE_KEYWORDS = ["phase", "step", "stage", "milestone", "part", "wave", "sprint"] as const;
const DEFERRED_MARKERS = [
	"deferred",
	"out of scope",
	"out-of-scope",
	"future",
	"non-goals",
	"non goals",
	"follow-ups",
	"follow ups",
	"parking lot",
];

export function cleanDisplayText(raw: string): string {
	return raw
		.replace(/^~~(.*)~~$/, "$1")
		.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
		.replace(/\*\*([^*]+)\*\*/g, "$1")
		.replace(/__([^_]+)__/g, "$1")
		.replace(/`([^`]+)`/g, "$1")
		.replace(/\s+/g, " ")
		.trim();
}

export function normalizeMatchKey(raw: string): string {
	return cleanDisplayText(raw)
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim();
}

function parseKeywordHeading(title: string): { keyword: string; number: string } | null {
	const cleaned = title.trim().replace(/^[\s✅✓✔🚧❌✗🔄*_`]+/u, "");
	const lower = cleaned.toLowerCase();
	for (const kw of PHASE_KEYWORDS) {
		if (!lower.startsWith(kw)) continue;
		const rest = lower.slice(kw.length);
		const afterWs = rest.replace(/^[\s#]+/, "");
		if (afterWs.length === rest.length) continue;
		const numMatch = /^(\d+(?:\.\d+)*)([a-z])?(?=$|[^a-z0-9])/.exec(afterWs);
		if (numMatch?.[1]) {
			return { keyword: kw, number: `${numMatch[1]}${numMatch[2] ?? ""}` };
		}
	}
	return null;
}

function isDeferredHeading(title: string): boolean {
	const lower = title.toLowerCase();
	return DEFERRED_MARKERS.some((marker) => lower.includes(marker));
}

function detectHeadingStatus(title: string): VisualPlanStatus | null {
	const lower = title.toLowerCase();
	if (isDeferredHeading(title)) return "deferred";
	if (
		title.includes("✅") ||
		title.includes("✓") ||
		/\b(done|complete|completed|shipped)\b/.test(lower)
	) {
		return "complete";
	}
	if (title.includes("🚧") || /\b(in progress|wip|active|ongoing)\b/.test(lower)) {
		return "in_progress";
	}
	return null;
}

function extractTableTasks(block: Extract<MarkdownBlock, { type: "table" }>): RawSectionTask[] {
	const statusIdx = block.headers.findIndex((h) => /\bstatus\b/i.test(h.text));
	if (statusIdx < 0) return [];
	const labelIdx = block.headers.findIndex((_, i) => i !== statusIdx);
	if (labelIdx < 0) return [];
	const out: RawSectionTask[] = [];
	for (const row of block.rows) {
		const rawLabel = cleanDisplayText(row.cells[labelIdx]?.text ?? "");
		const rawStatus = (row.cells[statusIdx]?.text ?? "").toLowerCase();
		if (!rawLabel) continue;
		if (
			rawStatus.includes("✅") ||
			rawStatus.includes("✓") ||
			/\b(done|complete|completed|shipped)\b/.test(rawStatus)
		) {
			out.push({ text: rawLabel, status: "complete", source: "table" });
		} else if (rawStatus.includes("🚧") || /\b(in progress|wip|partial|active)\b/.test(rawStatus)) {
			out.push({ text: rawLabel, status: "in_progress", source: "table" });
		} else if (/\b(todo|open|pending|remaining|planned|not started)\b/.test(rawStatus)) {
			out.push({ text: rawLabel, status: "incomplete", source: "table" });
		}
	}
	return out;
}

export function parseMarkdownSections(content: string): {
	sections: MarkdownSection[];
	outlineHeadings: VisualOutlineHeading[];
	rootTasks: RawSectionTask[];
} {
	const { body } = parseFrontmatter(content);
	const blocks = parseMarkdownBlocks(body);
	const sections: MarkdownSection[] = [];
	const outlineHeadings: VisualOutlineHeading[] = [];
	const rootTasks: RawSectionTask[] = [];
	let current: MarkdownSection | null = null;

	for (const block of blocks) {
		if (block.type === "heading") {
			outlineHeadings.push({
				anchorId: block.anchorId,
				level: block.level,
				text: cleanDisplayText(block.text),
			});
			const kw = parseKeywordHeading(block.text);
			current = {
				anchorId: block.anchorId,
				level: block.level,
				title: cleanDisplayText(block.text),
				keyword: kw?.keyword ?? null,
				number: kw?.number ?? null,
				deferred: isDeferredHeading(block.text),
				headingStatus: detectHeadingStatus(block.text),
				summarySnippet: null,
				tasks: [],
			};
			sections.push(current);
			continue;
		}

		if (block.type === "paragraph" && current && !current.summarySnippet) {
			const clean = cleanDisplayText(block.text);
			if (clean) {
				current.summarySnippet = clean.length > 180 ? `${clean.slice(0, 177)}...` : clean;
			}
			continue;
		}

		if (block.type === "list") {
			const targetTasks = current ? current.tasks : rootTasks;
			for (const item of block.items) {
				if (item.checkbox) {
					const status: VisualTaskStatus =
						item.checkbox === "done"
							? "complete"
							: item.checkbox === "partial"
								? "in_progress"
								: "incomplete";
					const text = cleanDisplayText(item.text);
					if (text) targetTasks.push({ text, status, source: "checkbox" });
				} else if (/^~~.+~~$/.test(item.text.trim())) {
					const text = cleanDisplayText(item.text);
					if (text) targetTasks.push({ text, status: "complete", source: "strikethrough" });
				}
			}
			continue;
		}

		if (block.type === "table" && current) {
			const tableTasks = extractTableTasks(block);
			if (tableTasks.length > 0) {
				current.tasks.push(...tableTasks);
			}
		}
	}

	return { sections, outlineHeadings, rootTasks };
}
