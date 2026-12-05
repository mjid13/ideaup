/**
 * Pure text transforms behind the rich-text editor's toolbar. Each takes the
 * current value and selection and returns the next value and selection, so
 * they can be unit-tested without a DOM.
 */

export interface EditState {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

/** Wraps the selection in a marker (e.g. "**"), or unwraps it when it is already wrapped. */
export function toggleWrap(state: EditState, marker: string, placeholder: string): EditState {
  const { value, selectionStart: start, selectionEnd: end } = state;
  const selected = value.slice(start, end);
  const before = value.slice(0, start);
  const after = value.slice(end);

  if (before.endsWith(marker) && after.startsWith(marker)) {
    return {
      value: before.slice(0, -marker.length) + selected + after.slice(marker.length),
      selectionStart: start - marker.length,
      selectionEnd: end - marker.length,
    };
  }
  if (selected.length >= marker.length * 2 && selected.startsWith(marker) && selected.endsWith(marker)) {
    const inner = selected.slice(marker.length, -marker.length);
    return { value: before + inner + after, selectionStart: start, selectionEnd: start + inner.length };
  }

  // Keep surrounding whitespace outside the markers — "** bold **" wouldn't render.
  const leading = selected.match(/^\s*/)![0];
  const trailing = selected.slice(leading.length).match(/\s*$/)![0];
  const core = selected.slice(leading.length, selected.length - trailing.length) || placeholder;
  const nextValue = before + leading + marker + core + marker + trailing + after;
  const coreStart = start + leading.length + marker.length;
  return { value: nextValue, selectionStart: coreStart, selectionEnd: coreStart + core.length };
}

const LINE_PREFIX = /^(\s*)(?:#{1,3}\s+|[-*+]\s+|\d{1,9}[.)]\s+|>\s?)?/;

/**
 * Applies a line prefix ("- ", "1. ", "> ", "## ") to every line touched by the
 * selection. If every touched line already has that kind of prefix, it is removed.
 */
export function toggleLinePrefix(state: EditState, kind: "bullet" | "ordered" | "quote" | "heading"): EditState {
  const { value, selectionStart, selectionEnd } = state;
  const lineStart = value.lastIndexOf("\n", selectionStart - 1) + 1;
  // A selection ending right after a newline shouldn't pull in the following line.
  const effectiveEnd = selectionEnd > selectionStart && value[selectionEnd - 1] === "\n" ? selectionEnd - 1 : selectionEnd;
  const nextBreak = value.indexOf("\n", effectiveEnd);
  const lineEnd = nextBreak === -1 ? value.length : nextBreak;
  const lines = value.slice(lineStart, lineEnd).split("\n");

  const matcher = {
    bullet: /^\s*[-*+]\s+/,
    ordered: /^\s*\d{1,9}[.)]\s+/,
    quote: /^\s*>\s?/,
    heading: /^\s*#{1,3}\s+/,
  }[kind];
  const nonEmpty = lines.filter((l) => l.trim());
  const remove = nonEmpty.length > 0 && nonEmpty.every((l) => matcher.test(l));

  let counter = 0;
  const nextLines = lines.map((line) => {
    if (remove) return line.replace(matcher, (m) => m.match(/^\s*/)![0]);
    if (!line.trim() && lines.length > 1) return line;
    const indent = line.match(/^\s*/)![0];
    const body = line.replace(LINE_PREFIX, "");
    counter++;
    const prefix = { bullet: "- ", ordered: `${counter}. `, quote: "> ", heading: "## " }[kind];
    return indent + prefix + body;
  });

  const replaced = nextLines.join("\n");
  const nextValue = value.slice(0, lineStart) + replaced + value.slice(lineEnd);
  if (lines.length === 1) {
    const delta = replaced.length - (lineEnd - lineStart);
    const caret = Math.max(lineStart, selectionEnd + delta);
    return { value: nextValue, selectionStart: Math.max(lineStart, selectionStart + delta), selectionEnd: caret };
  }
  return { value: nextValue, selectionStart: lineStart, selectionEnd: lineStart + replaced.length };
}

/** Inserts a Markdown link around the selection (or a placeholder label). The URL part is selected for typing. */
export function insertLink(state: EditState, placeholderLabel: string): EditState {
  const { value, selectionStart: start, selectionEnd: end } = state;
  const selected = value.slice(start, end);
  const isUrl = /^https?:\/\/\S+$/i.test(selected.trim());
  if (isUrl) {
    const text = `[${placeholderLabel}](${selected.trim()})`;
    return { value: value.slice(0, start) + text + value.slice(end), selectionStart: start + 1, selectionEnd: start + 1 + placeholderLabel.length };
  }
  const label = selected || placeholderLabel;
  const text = `[${label}](https://)`;
  const urlStart = start + label.length + 3;
  return { value: value.slice(0, start) + text + value.slice(end), selectionStart: urlStart, selectionEnd: urlStart + "https://".length };
}

/**
 * Enter inside a list item continues the list ("- " or the next number).
 * Enter on an empty list item ends the list. Returns null when the default
 * newline behaviour should apply.
 */
export function continueList(state: EditState): EditState | null {
  const { value, selectionStart, selectionEnd } = state;
  if (selectionStart !== selectionEnd) return null;
  const lineStart = value.lastIndexOf("\n", selectionStart - 1) + 1;
  const line = value.slice(lineStart, selectionStart);
  const match = /^(\s*)(?:([-*+])|(\d{1,9})([.)]))\s+(.*)$/.exec(line);
  const quote = match ? null : /^(\s*)>\s?(.*)$/.exec(line);
  if (!match && !quote) return null;

  const content = match ? match[5] : quote![2];
  if (!content.trim()) {
    // Empty item: drop the marker and leave the list.
    const nextValue = value.slice(0, lineStart) + value.slice(selectionStart);
    return { value: nextValue, selectionStart: lineStart, selectionEnd: lineStart };
  }

  const prefix = match ? match[1] + (match[2] ? `${match[2]} ` : `${Number(match[3]) + 1}${match[4]} `) : `${quote![1]}> `;
  const insert = "\n" + prefix;
  const nextValue = value.slice(0, selectionStart) + insert + value.slice(selectionEnd);
  const caret = selectionStart + insert.length;
  return { value: nextValue, selectionStart: caret, selectionEnd: caret };
}
