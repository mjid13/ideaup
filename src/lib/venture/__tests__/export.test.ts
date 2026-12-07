import { readFileSync } from "node:fs";
import path from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { FIELDS, FIELD_BY_KEY, LIST_BY_KEY } from "../catalog";
import { DOC_MAPS, docCompleteness, requirements } from "../requirements";
import { cellRange, rowsFrom, type DocMap } from "../requirements/types";
import { FEASIBILITY_SHEETS as S } from "../requirements/sme-oman-2026/feasibility";
import { fillTemplate, plannedWrites } from "../export/fill";
import { buildCorrectedReport } from "../export/correctedReport";
import { Workbook } from "../export/xlsx/patch";
import { emptyVenture } from "../access";
import { sampleVenture } from "./fixture";

const maps = Object.values(DOC_MAPS["sme-oman-2026"]);
const load = (map: DocMap) => new Uint8Array(readFileSync(path.join(process.cwd(), "templates", map.file)));
const ctx = { date: "2026-12-07" };

/**
 * Every input cell found in the 2026 templates (see scripts/venture/dump-template.py).
 * A new template version must extend this list, which forces a map review.
 */
const EXPECTED_INPUTS: Record<string, { sheet: string; cells: string[] }[]> = {
  bmc: [{ sheet: "دليل المستخدم  (2)", cells: ["V74", "A81", "E81", "E101", "I81", "M81", "M101", "Q81", "A121", "K121"] }],
  valueMatrix: [{ sheet: "نموذج مصفوفة القيمة التنافسية ", cells: ["B18", "F18", "N18", "R18", "B38", "N38", "B62", "N62", "F65", "F70"] }],
  competitors: [{ sheet: "نموذج تحليل المنافسين", cells: [
    "C1", ...cellRange(["C", "D", "E", "F", "G"], rowsFrom(12, 11)), ...cellRange(["H"], rowsFrom(12, 11)), ...cellRange(["C"], rowsFrom(23, 4)),
  ] }],
  feasibility: [
    { sheet: S.owners, cells: ["B4", "C4", "D4", "E4", "D6", "D7", "D8", "D10", "D11"] },
    { sheet: S.project, cells: cellRange(["C"], [4, 6, 7, 8, 9, 10, 11, 12, 13, 14]) },
    { sheet: S.applicant, cells: ["C2", ...cellRange(["C"], rowsFrom(5, 11))] },
    { sheet: S.licences, cells: cellRange(["C", "D", "E", "F"], rowsFrom(5, 6)) },
    { sheet: S.market, cells: cellRange(["C"], rowsFrom(5, 6)) },
    { sheet: S.competitors, cells: [...cellRange(["B", "C", "D", "E", "F"], rowsFrom(6, 7)), "G6"] },
    { sheet: S.products, cells: cellRange(["B", "C", "D", "E", "F"], rowsFrom(7, 10)) },
    { sheet: S.marketing, cells: cellRange(["C"], [4, 5, 6, 7, 8, 10, 12, 13, 14, 16]) },
    { sheet: S.swot, cells: [...cellRange(["C", "I"], rowsFrom(4, 9)), ...cellRange(["C", "I"], rowsFrom(15, 9)), "B26"] },
    { sheet: S.revenue, cells: cellRange(["C"], rowsFrom(4, 10)) },
    { sheet: S.assets, cells: [...cellRange(["E"], rowsFrom(4, 6)), "O4", "R4", "O5", "R5", "O19", "R19", "O20", "R20", "O33", "R33", "O34", "R34", "O47", "R47", "O48", "R48",
      ...cellRange(["F"], rowsFrom(4, 6)), "D18", "D19", "D20", "D21", "D26", "D27", "D28", "D29"] },
    { sheet: S.materials, cells: cellRange(["B", "C", "D", "E"], rowsFrom(4, 12)) },
    { sheet: S.hr, cells: [...cellRange(["B", "C", "D", "E"], rowsFrom(5, 4)), ...cellRange(["B", "C", "D", "E"], rowsFrom(11, 5))] },
    { sheet: S.rents, cells: ["C5", "C6", "C7", "C8", ...cellRange(["B", "C", "G"], rowsFrom(14, 3))] },
    { sheet: S.insurance, cells: ["D5", "E5", "F5", "D6", "E6", "F6"] },
    { sheet: S.workingCapital, cells: ["G8", "G9", "G10"] },
    { sheet: S.preOpening, cells: ["G5", "G6", "G7", "G8"] },
    { sheet: S.timeline, cells: cellRange(["B", "C", "D", "E"], rowsFrom(6, 10)) },
    { sheet: S.income, cells: [...cellRange(["D", "E", "F", "G", "H", "I", "J", "K", "L", "M"], [3]), "R3", "R4", "R5"] },
  ],
};

describe("requirement registry coverage", () => {
  for (const map of maps) {
    describe(map.doc, () => {
      const wb = new Workbook(load(map));
      const mapped = new Set(map.cells.map((c) => `${c.sheet}!${c.cell}`));
      const defaults = new Set(map.templateDefaults.flatMap((d) => d.cells.map((c) => `${d.sheet}!${c}`)));

      it("maps every input cell of the template", () => {
        const missing = EXPECTED_INPUTS[map.doc].flatMap(({ sheet, cells }) => cells.map((c) => `${sheet}!${c}`))
          .filter((ref) => !mapped.has(ref) && !defaults.has(ref));
        expect(missing).toEqual([]);
      });

      it("never targets a formula cell, a missing sheet, or the same cell twice", () => {
        expect(map.cells.filter((c) => wb.isFormula(c.sheet, c.cell)).map((c) => `${c.sheet}!${c.cell}`)).toEqual([]);
        expect(mapped.size).toBe(map.cells.length);
      });

      it("only references known fields and lists", () => {
        const unknown = map.cells.flatMap((c) => c.keys).filter((k) =>
          !FIELD_BY_KEY.has(k) && !(k.startsWith("list:") && LIST_BY_KEY.has(k.slice(5))) && !k.startsWith("docs."));
        expect(unknown).toEqual([]);
      });
    });
  }

  it("lands every catalog field in at least one document", () => {
    // Used to filter questions or only by the corrected (unofficial) report.
    const coachOnly = new Set(["profile.businessType", "profile.status", "funding.equity"]);
    const orphans = requirements().filter((r) => r.docs.length === 0 && !coachOnly.has(r.id)).map((r) => r.id);
    expect(orphans).toEqual([]);
    expect(FIELDS.length).toBeGreaterThan(100);
  });
});

describe("export", () => {
  const v = sampleVenture();

  for (const map of maps) {
    it(`${map.doc}: preserves drawings, media and comments byte for byte`, () => {
      const template = load(map);
      const out = fillTemplate(template, map, v, ctx);
      const before = unzipSync(template);
      const after = unzipSync(out.bytes);
      for (const part of Object.keys(before).filter((p) => /^xl\/(media|drawings)\/|comments|vmlDrawing/.test(p))) {
        expect(after[part], part).toEqual(before[part]);
      }
      expect(Object.keys(after).sort()).toEqual(Object.keys(before).filter((p) => p !== "xl/calcChain.xml").sort());
      expect(strFromU8(after["xl/workbook.xml"])).toContain('fullCalcOnLoad="1"');
      expect(out.warnings.filter((w) => w.code === "formula_cell_skipped")).toEqual([]);
    });
  }

  it("writes founder answers into the official cells and leaves formulas intact", () => {
    const map = DOC_MAPS["sme-oman-2026"].feasibility;
    const template = load(map);
    const out = new Workbook(fillTemplate(template, map, v, ctx).bytes);
    expect(out.cellXml(S.project, "C4")).toContain("مخبز الوادي");
    expect(out.cellXml(S.products, "F7")).toContain("<v>150000</v>");
    expect(out.cellXml(S.revenue, "C5")).toContain("<v>0.3</v>");
    expect(out.cellXml(S.assets, "E4")).toContain("<v>4000</v>");
    expect(out.cellXml(S.hr, "B11")).toContain("خباز");
    expect(out.cellXml(S.hr, "B5")).toContain("مدير");
    expect(out.cellXml(S.docs, "C8")).toContain("تم توفير المستند");
    // A formula next to an input is untouched.
    const original = new Workbook(template);
    expect(out.cellXml(S.revenue, "D4")).toBe(original.cellXml(S.revenue, "D4"));
    expect(out.cellXml(S.income, "D5")).toBe(original.cellXml(S.income, "D5"));
  });

  it("leaves template placeholders when an answer is missing", () => {
    const writes = plannedWrites(DOC_MAPS["sme-oman-2026"].feasibility, emptyVenture(), ctx);
    // Only template-default numbers (ramp, loan terms) and not-applicable document rows are written.
    expect(writes.every((w) => typeof w.value === "number" || w.value === "لا ينطبق")).toBe(true);
  });

  it("warns and truncates deterministically when a list exceeds the template", async () => {
    const { addWith } = await import("./fixture");
    let many = v;
    for (let i = 0; i < 5; i++) many = addWith(many, "competitors", { name: `منافس ${i}` }).venture;
    const out = fillTemplate(load(DOC_MAPS["sme-oman-2026"].competitors), DOC_MAPS["sme-oman-2026"].competitors, many, ctx);
    expect(out.warnings).toContainEqual({ code: "truncated", list: "competitors", kept: 4, dropped: 2 });
  });

  it("builds a corrected, clearly-unofficial report workbook", () => {
    const { bytes, comparison } = buildCorrectedReport(v);
    const parts = unzipSync(bytes);
    expect(Object.keys(parts)).toContain("xl/worksheets/sheet4.xml");
    expect(strFromU8(parts["xl/worksheets/sheet1.xml"])).toContain("ليس النموذج الرسمي");
    expect(comparison.lines.length).toBeGreaterThan(5);
  });

  it("reports per-document completeness", () => {
    expect(docCompleteness(emptyVenture(), "bmc").pct).toBe(0);
    expect(docCompleteness(v, "bmc").pct).toBeGreaterThan(80);
  });
});
