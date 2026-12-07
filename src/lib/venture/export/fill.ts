/**
 * Pure filling: template bytes + venture -> filled workbook bytes and a report.
 * No filesystem access here, so it is unit-testable and runtime-agnostic.
 */
import { applyContext, applies, LIST_BY_KEY } from "../catalog";
import { items } from "../access";
import type { Venture } from "../types";
import type { DocMap, ExportContext } from "../requirements/types";
import { Workbook, type CellWrite } from "./xlsx/patch";

export interface FillWarning {
  code: "truncated" | "formula_cell_skipped";
  list?: string;
  kept?: number;
  dropped?: number;
  cell?: string;
}

export interface FillResult {
  bytes: Uint8Array;
  writes: CellWrite[];
  warnings: FillWarning[];
}

export function plannedWrites(map: DocMap, v: Venture, ctx: ExportContext): CellWrite[] {
  const writes: CellWrite[] = [];
  for (const spec of map.cells) {
    const value = spec.value(v, ctx);
    // Empty answers leave the template's own placeholder untouched.
    if (value === null || value === "") continue;
    writes.push({ sheet: spec.sheet, cell: spec.cell, value });
  }
  return writes;
}

export function truncationWarnings(map: DocMap, v: Venture): FillWarning[] {
  const ctx = applyContext(v);
  return map.capacity.flatMap(({ list, max }) => {
    const def = LIST_BY_KEY.get(list);
    if (def && !applies(def, ctx)) return [];
    const count = items(v, list).length;
    return count > max ? [{ code: "truncated" as const, list, kept: max, dropped: count - max }] : [];
  });
}

export function fillTemplate(template: Uint8Array, map: DocMap, v: Venture, ctx: ExportContext): FillResult {
  const wb = new Workbook(template);
  const writes = plannedWrites(map, v, ctx);
  const warnings: FillWarning[] = truncationWarnings(map, v);
  const applied: CellWrite[] = [];
  for (const write of writes) {
    if (wb.isFormula(write.sheet, write.cell)) {
      // A map error must never overwrite the Authority's formulas.
      warnings.push({ code: "formula_cell_skipped", cell: `${write.sheet}!${write.cell}` });
      continue;
    }
    wb.setCell(write.sheet, write.cell, write.value);
    applied.push(write);
  }
  wb.forceFullCalcOnLoad();
  return { bytes: wb.toBytes(), writes: applied, warnings };
}
