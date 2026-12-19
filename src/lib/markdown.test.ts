import { describe, expect, it } from "vitest";
import { parseFrontmatter, parseInlineMarkdown, parseMarkdownBlocks } from "./markdown";

describe("markdown parser", () => {
	it("extracts YAML frontmatter including list items and strips BOM", () => {
		const src =
			"\uFEFF---\r\nstatus: active\r\ntags:\r\n  - ui\r\n  - plans\r\n---\r\n# Heading\r\nBody";
		const { frontmatter, body } = parseFrontmatter(src);
		expect(frontmatter).toEqual([
			{ key: "status", value: "active" },
			{ key: "tags", value: "ui, plans" },
		]);
		expect(body.trim()).toBe("# Heading\nBody");
	});

	it("parses headings, checklists, tables, code fences, blockquotes, and paragraphs", () => {
		const md = [
			"# Plan Title",
			"",
			"Intro **bold** line.",
			"",
			"- [x] Done task",
			"- [ ] Open task",
			"- [~] Partial task",
			"",
			"| Col A | Col B |",
			"| --- | --- |",
			"| 1 | 2 |",
			"",
			"> Important note",
			"",
			"```ts",
			"const x = 1;",
			"```",
		].join("\n");

		const blocks = parseMarkdownBlocks(md);
		expect(blocks.map((b) => b.type)).toEqual([
			"heading",
			"paragraph",
			"list",
			"table",
			"blockquote",
			"code",
		]);
		const list = blocks[2];
		if (list?.type === "list") {
			expect(list.items.map((i) => i.checkbox)).toEqual(["done", "open", "partial"]);
		}
	});

	it("parses inline tokens and blocks unsafe link schemes", () => {
		const tokens = parseInlineMarkdown(
			"See **bold**, `code`, [safe](https://example.com), and [bad](javascript:alert(1)).",
		);
		expect(tokens).toContainEqual({ type: "bold", text: "bold" });
		expect(tokens).toContainEqual({ type: "code", text: "code" });
		expect(tokens).toContainEqual({
			type: "link",
			label: "safe",
			href: "https://example.com",
		});
		expect(tokens.some((t) => t.type === "link" && t.href.startsWith("javascript:"))).toBe(false);
	});
});
