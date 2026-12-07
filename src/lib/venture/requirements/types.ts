import type { CellValue } from "../export/xlsx/patch";
import type { DocId, TemplateKey, Venture } from "../types";

export interface ExportContext {
  /** ISO date printed in header cells. */
  date: string;
}

/**
 * One input cell in an official template. `keys` lists the venture fields (or
 * `list:<key>`) that feed it; they drive per-document completeness and the
 * "where does this answer go" view. `value` is pure and deterministic.
 */
export interface CellSpec {
  sheet: string;
  cell: string;
  keys: string[];
  value: (v: Venture, ctx: ExportContext) => CellValue;
}

export interface DocMap {
  doc: DocId;
  templateKey: TemplateKey;
  /** Path relative to the templates root. */
  file: string;
  title: { ar: string; en: string };
  /** Output file name (ASCII-safe, Arabic title is inside the workbook). */
  outputName: string;
  cells: CellSpec[];
  /**
   * Cells that look like inputs in the template but are deliberately left with
   * the template's own value (default rates, label text). Listed so the
   * coverage test proves every input cell was considered.
   */
  templateDefaults: { sheet: string; cells: string[]; reason: string }[];
  /** Lists whose extra items cannot fit in this template. */
  capacity: { list: string; max: number }[];
}

export const cellRange = (cols: string[], rows: number[]): string[] =>
  rows.flatMap((r) => cols.map((c) => `${c}${r}`));

export const rowsFrom = (start: number, count: number): number[] => Array.from({ length: count }, (_, i) => start + i);
