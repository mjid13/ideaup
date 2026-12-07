import { items, itemNum, itemText, num, slotOf, text, textList, valueOf } from "../access";
import { joinLines } from "../derive";
import type { Venture } from "../types";
import type { CellSpec, ExportContext } from "./types";
import type { CellValue } from "../export/xlsx/patch";

export const field = (sheet: string, cell: string, key: string, kind: "text" | "number" | "list" = "text"): CellSpec => ({
  sheet, cell, keys: [key],
  value: (v) => kind === "number" ? numberOrNull(v, key) : kind === "list" ? orNull(joinLines(textList(v, key))) : orNull(text(v, key)),
});

export const computed = (sheet: string, cell: string, keys: string[], value: (v: Venture, ctx: ExportContext) => CellValue): CellSpec =>
  ({ sheet, cell, keys, value });

/** Label cells such as "من إعداد:" keep their label and get the value appended. */
export const labelled = (sheet: string, cell: string, label: string, key: string): CellSpec => ({
  sheet, cell, keys: [key], value: (v) => (text(v, key).trim() ? `${label} ${text(v, key)}` : null),
});

export function orNull(s: string): string | null {
  return s.trim() ? s : null;
}

/** Confirmed answer, else the template default, else an empty cell. */
export function numberOrNull(v: Venture, key: string, itemId?: string): number | null {
  const value = valueOf(v, key, itemId);
  return value === undefined ? null : num(v, key, itemId);
}

/** One row of a list mapped onto a template table; empty when the list is shorter. */
export const listCell = (
  sheet: string, cell: string, list: string, index: number, name: string, kind: "text" | "number" = "text",
  filter?: (v: Venture) => ReturnType<typeof items>,
): CellSpec => ({
  sheet, cell, keys: [`${list}.${name}`],
  value: (v) => {
    const source = filter ? filter(v) : items(v, list);
    const item = source[index];
    if (!item) return null;
    if (kind === "number") {
      const slot = slotOf(v, `${list}.${name}`, item.id);
      return slot?.author !== undefined ? itemNum(v, list, item, name) : null;
    }
    return orNull(itemText(v, list, item, name));
  },
});

export function sourcesText(v: Venture, key: string): string | null {
  const sources = slotOf(v, key)?.sources ?? [];
  if (!sources.length) return null;
  return sources.map((s) => `المصدر: ${s.label}${s.url ? ` (${s.url})` : ""}`).join("\n");
}
