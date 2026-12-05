/**
 * A deliberately small Markdown subset for the business documents' rich-text
 * fields. Stored values stay plain strings (so MCP tools, exports and older
 * plain-text entries keep working unchanged) and are parsed into a tiny AST
 * that the renderer turns into React elements — never raw HTML, so there is
 * no injection surface.
 *
 * Supported: headings (#, ##, ###), bullet lists (- or *), numbered lists
 * (1.), task-free blockquotes (>), horizontal rules (---), paragraphs with
 * soft line breaks, and inline **bold**, *italic* / _italic_, ~~strike~~,
 * `code` and [links](https://…).
 */

export type InlineNode =
  | { type: "text"; value: string }
  | { type: "strong"; children: InlineNode[] }
  | { type: "em"; children: InlineNode[] }
  | { type: "strike"; children: InlineNode[] }
  | { type: "code"; value: string }
  | { type: "link"; href: string; children: InlineNode[] }
  | { type: "break" };

export type BlockNode =
  | { type: "heading"; level: 1 | 2 | 3; children: InlineNode[] }
  | { type: "paragraph"; children: InlineNode[] }
  | { type: "list"; ordered: boolean; start: number; items: InlineNode[][] }
  | { type: "quote"; children: BlockNode[] }
  | { type: "rule" };

const HEADING = /^(#{1,3})\s+(.*)$/;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const ORDERED = /^\s*(\d{1,9})[.)]\s+(.*)$/;
const QUOTE = /^\s*>\s?(.*)$/;
const RULE = /^\s*(?:-\s*){3,}$|^\s*(?:\*\s*){3,}$|^\s*(?:_\s*){3,}$/;

export function parseMarkdown(source: string): BlockNode[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: BlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    if (RULE.test(line)) {
      blocks.push({ type: "rule" });
      i++;
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1].length as 1 | 2 | 3, children: parseInline(heading[2].trim()) });
      i++;
      continue;
    }

    if (QUOTE.test(line)) {
      const quoted: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) {
        quoted.push(QUOTE.exec(lines[i])![1]);
        i++;
      }
      blocks.push({ type: "quote", children: parseMarkdown(quoted.join("\n")) });
      continue;
    }

    const bullet = BULLET.exec(line);
    const ordered = bullet ? null : ORDERED.exec(line);
    if (bullet || ordered) {
      const isOrdered = !!ordered;
      const pattern = isOrdered ? ORDERED : BULLET;
      const items: string[] = [];
      while (i < lines.length) {
        const current = lines[i];
        const match = pattern.exec(current);
        if (match) {
          items.push(isOrdered ? match[2] : match[1]);
        } else if (current.trim() && /^\s+/.test(current) && items.length > 0) {
          // Indented continuation line belongs to the previous item.
          items[items.length - 1] += "\n" + current.trim();
        } else {
          break;
        }
        i++;
      }
      blocks.push({
        type: "list",
        ordered: isOrdered,
        start: isOrdered ? Number(ordered![1]) : 1,
        items: items.map((item) => parseInline(item)),
      });
      continue;
    }

    const paragraph: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !HEADING.test(lines[i]) &&
      !QUOTE.test(lines[i]) &&
      !BULLET.test(lines[i]) &&
      !ORDERED.test(lines[i]) &&
      !RULE.test(lines[i])
    ) {
      paragraph.push(lines[i]);
      i++;
    }
    blocks.push({ type: "paragraph", children: parseInline(paragraph.join("\n")) });
  }

  return blocks;
}

/** Only web and mail links are rendered as anchors; anything else (javascript:, data:, …) stays plain text. */
export function safeHref(href: string): string | null {
  const trimmed = href.trim();
  return /^(https?:\/\/|mailto:)/i.test(trimmed) ? trimmed : null;
}

const DELIMITERS: Array<{ token: string; type: "strong" | "em" | "strike" }> = [
  { token: "**", type: "strong" },
  { token: "__", type: "strong" },
  { token: "~~", type: "strike" },
  { token: "*", type: "em" },
  { token: "_", type: "em" },
];

export function parseInline(text: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  let buffer = "";
  let i = 0;

  const flush = () => {
    if (buffer) {
      nodes.push({ type: "text", value: buffer });
      buffer = "";
    }
  };

  while (i < text.length) {
    const ch = text[i];

    if (ch === "\\" && i + 1 < text.length && /[\\*_~`[\]()#>-]/.test(text[i + 1])) {
      buffer += text[i + 1];
      i += 2;
      continue;
    }

    if (ch === "\n") {
      flush();
      nodes.push({ type: "break" });
      i++;
      continue;
    }

    if (ch === "`") {
      const end = text.indexOf("`", i + 1);
      if (end > i + 1) {
        flush();
        nodes.push({ type: "code", value: text.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }

    if (ch === "[") {
      const close = findClosing(text, i + 1, "[", "]");
      if (close !== -1 && text[close + 1] === "(") {
        const parenClose = text.indexOf(")", close + 2);
        if (parenClose !== -1) {
          const label = text.slice(i + 1, close);
          const href = safeHref(text.slice(close + 2, parenClose));
          if (href && label) {
            flush();
            nodes.push({ type: "link", href, children: parseInline(label) });
            i = parenClose + 1;
            continue;
          }
        }
      }
    }

    const delimiter = DELIMITERS.find((d) => text.startsWith(d.token, i));
    if (delimiter) {
      const end = findDelimiterEnd(text, i + delimiter.token.length, delimiter.token);
      // Underscore emphasis only applies at word boundaries, so snake_case_words stay intact.
      const wordBound =
        delimiter.token[0] !== "_" || ((i === 0 || !/\w/.test(text[i - 1])) && (end === -1 || !/\w/.test(text[end + delimiter.token.length] ?? "")));
      if (end !== -1 && wordBound) {
        flush();
        nodes.push({ type: delimiter.type, children: parseInline(text.slice(i + delimiter.token.length, end)) });
        i = end + delimiter.token.length;
        continue;
      }
    }

    buffer += ch;
    i++;
  }

  flush();
  return nodes;
}

function findClosing(text: string, from: number, open: string, close: string): number {
  let depth = 0;
  for (let j = from; j < text.length; j++) {
    if (text[j] === "\\") {
      j++;
      continue;
    }
    if (text[j] === open) depth++;
    else if (text[j] === close) {
      if (depth === 0) return j;
      depth--;
    }
  }
  return -1;
}

/** Finds the matching closing delimiter: content must be non-empty and not start/end with whitespace. */
function findDelimiterEnd(text: string, from: number, token: string): number {
  if (from >= text.length || /\s/.test(text[from])) return -1;
  let j = from;
  while (j < text.length) {
    if (text[j] === "\\") {
      j += 2;
      continue;
    }
    if (text[j] === "`") {
      const codeEnd = text.indexOf("`", j + 1);
      if (codeEnd !== -1) {
        j = codeEnd + 1;
        continue;
      }
    }
    if (text.startsWith(token, j) && j > from && !/\s/.test(text[j - 1])) {
      // For single-char tokens, don't let "**" close a "*" span.
      if (token.length === 1 && text[j + 1] === token) {
        j += 2;
        continue;
      }
      return j;
    }
    j++;
  }
  return -1;
}

/** Plain-text projection (formatting markers stripped) — handy for length checks and previews. */
export function markdownToPlainText(source: string): string {
  const inline = (nodes: InlineNode[]): string =>
    nodes
      .map((n) => {
        switch (n.type) {
          case "text":
          case "code":
            return n.value;
          case "break":
            return "\n";
          default:
            return inline(n.children);
        }
      })
      .join("");
  const block = (nodes: BlockNode[]): string[] =>
    nodes.flatMap((b) => {
      switch (b.type) {
        case "heading":
        case "paragraph":
          return [inline(b.children)];
        case "list":
          return b.items.map((item, idx) => `${b.ordered ? `${b.start + idx}.` : "•"} ${inline(item)}`);
        case "quote":
          return block(b.children);
        case "rule":
          return [];
      }
    });
  return block(parseMarkdown(source)).join("\n");
}
