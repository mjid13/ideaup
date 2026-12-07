/**
 * Golden test: the official engine must match the Authority's own formulas.
 *
 * Fixtures are produced by scripts/venture/golden.sh, which fills the real
 * feasibility template with each sample venture and recalculates it with an
 * independent Excel formula engine (Python `formulas`, or LibreOffice). The
 * recalculated cell values are committed as JSON, so CI needs neither tool.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { calculateFeasibility } from "../calc/feasibility";
import { feasibilityInputs } from "../derive";
import { DOC_MAPS } from "../requirements";
import { fillTemplate } from "../export/fill";
import { GOLDEN_CELLS, GOLDEN_VENTURES } from "./goldenCases";

const FIXTURES = path.join(__dirname, "fixtures");
const map = DOC_MAPS["sme-oman-2026"].feasibility;

// Generation mode: write the filled workbooks for the external recalculation step.
if (process.env.GOLDEN_WRITE) {
  mkdirSync(process.env.GOLDEN_WRITE, { recursive: true });
  const template = new Uint8Array(readFileSync(path.join(process.cwd(), "templates", map.file)));
  for (const [name, build] of Object.entries(GOLDEN_VENTURES)) {
    const filled = fillTemplate(template, map, build(), { date: "2026-12-07" });
    writeFileSync(path.join(process.env.GOLDEN_WRITE, `${name}.xlsx`), filled.bytes);
  }
  writeFileSync(path.join(process.env.GOLDEN_WRITE, "cells.json"), JSON.stringify(GOLDEN_CELLS.map((c) => c.ref)));
}

describe("official engine vs. template formulas (golden)", () => {
  for (const [name, build] of Object.entries(GOLDEN_VENTURES)) {
    const file = path.join(FIXTURES, `${name}.json`);
    it.skipIf(!existsSync(file))(`${name} matches the recalculated template to the baisa`, () => {
      const expected = JSON.parse(readFileSync(file, "utf8")) as Record<string, number | null>;
      const result = calculateFeasibility(feasibilityInputs(build()), "official");
      const mismatches: string[] = [];
      for (const cell of GOLDEN_CELLS) {
        const want = expected[cell.ref];
        const got = cell.pick(result);
        if (want === null || want === undefined || typeof want !== "number") {
          if (got !== null && Number.isFinite(got)) mismatches.push(`${cell.ref}: template has no number, engine ${got}`);
          continue;
        }
        if (got === null || Math.abs(got - want) > 0.0005 * Math.max(1, cell.scale ?? 1)) mismatches.push(`${cell.ref}: template ${want}, engine ${got}`);
      }
      expect(mismatches).toEqual([]);
    });
  }
});
