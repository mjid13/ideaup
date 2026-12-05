import { describe, expect, it } from "vitest";
import { markdownToPlainText, parseInline, parseMarkdown, safeHref } from "@/lib/markdown/parse";
import { continueList, insertLink, toggleLinePrefix, toggleWrap } from "@/lib/markdown/edit";

describe("parseMarkdown", () => {
  it("keeps legacy plain text as a paragraph with line breaks", () => {
    expect(parseMarkdown("Line one\nLine two")).toEqual([
      { type: "paragraph", children: [{ type: "text", value: "Line one" }, { type: "break" }, { type: "text", value: "Line two" }] },
    ]);
  });

  it("parses headings, lists, quotes and rules", () => {
    const blocks = parseMarkdown("## Who\n- SMB owners\n- 10-50 staff\n\n1. First\n2. Second\n> quoted\n---");
    expect(blocks.map((b) => b.type)).toEqual(["heading", "list", "list", "quote", "rule"]);
    const bullet = blocks[1] as Extract<(typeof blocks)[number], { type: "list" }>;
    expect(bullet.ordered).toBe(false);
    expect(bullet.items).toHaveLength(2);
    expect((blocks[2] as { ordered: boolean }).ordered).toBe(true);
  });

  it("starts ordered lists at the written number", () => {
    const [list] = parseMarkdown("3. Third\n4. Fourth");
    expect(list).toMatchObject({ type: "list", ordered: true, start: 3 });
  });
});

describe("parseInline", () => {
  it("parses bold, italic, strike and code", () => {
    expect(parseInline("**b** *i* ~~s~~ `c`")).toEqual([
      { type: "strong", children: [{ type: "text", value: "b" }] },
      { type: "text", value: " " },
      { type: "em", children: [{ type: "text", value: "i" }] },
      { type: "text", value: " " },
      { type: "strike", children: [{ type: "text", value: "s" }] },
      { type: "text", value: " " },
      { type: "code", value: "c" },
    ]);
  });

  it("leaves unmatched markers and snake_case as text", () => {
    expect(markdownToPlainText("price * qty and snake_case_name")).toBe("price * qty and snake_case_name");
    expect(markdownToPlainText("**unclosed")).toBe("**unclosed");
  });

  it("only links safe URLs", () => {
    expect(parseInline("[site](https://example.com)")).toEqual([
      { type: "link", href: "https://example.com", children: [{ type: "text", value: "site" }] },
    ]);
    expect(parseInline("[x](javascript:alert(1))").some((n) => n.type === "link")).toBe(false);
    expect(safeHref("data:text/html,hi")).toBeNull();
  });
});

describe("editing transforms", () => {
  it("wraps and unwraps a selection", () => {
    const wrapped = toggleWrap({ value: "make bold", selectionStart: 5, selectionEnd: 9 }, "**", "x");
    expect(wrapped).toEqual({ value: "make **bold**", selectionStart: 7, selectionEnd: 11 });
    expect(toggleWrap(wrapped, "**", "x")).toEqual({ value: "make bold", selectionStart: 5, selectionEnd: 9 });
  });

  it("inserts a placeholder when nothing is selected", () => {
    expect(toggleWrap({ value: "", selectionStart: 0, selectionEnd: 0 }, "*", "italic")).toEqual({
      value: "*italic*",
      selectionStart: 1,
      selectionEnd: 7,
    });
  });

  it("toggles bullets across selected lines", () => {
    const value = "one\ntwo";
    const bulleted = toggleLinePrefix({ value, selectionStart: 0, selectionEnd: value.length }, "bullet");
    expect(bulleted.value).toBe("- one\n- two");
    expect(toggleLinePrefix({ ...bulleted, selectionStart: 0, selectionEnd: bulleted.value.length }, "bullet").value).toBe("one\ntwo");
  });

  it("numbers lines and converts bullets to numbers", () => {
    const value = "- one\n- two";
    expect(toggleLinePrefix({ value, selectionStart: 0, selectionEnd: value.length }, "ordered").value).toBe("1. one\n2. two");
  });

  it("continues and exits lists on Enter", () => {
    const value = "1. first";
    const next = continueList({ value, selectionStart: value.length, selectionEnd: value.length });
    expect(next?.value).toBe("1. first\n2. ");
    const exited = continueList({ value: next!.value, selectionStart: next!.value.length, selectionEnd: next!.value.length });
    expect(exited?.value).toBe("1. first\n");
    expect(continueList({ value: "plain", selectionStart: 5, selectionEnd: 5 })).toBeNull();
  });

  it("inserts a link with the URL selected", () => {
    const next = insertLink({ value: "see docs", selectionStart: 4, selectionEnd: 8 }, "link");
    expect(next.value).toBe("see [docs](https://)");
    expect(next.value.slice(next.selectionStart, next.selectionEnd)).toBe("https://");
  });
});
