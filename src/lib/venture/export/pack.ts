import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { strToU8, zipSync } from "fflate";
import { docMaps } from "../requirements";
import type { DocId, Venture } from "../types";
import { buildCorrectedReport } from "./correctedReport";
import { fillTemplate, type FillWarning } from "./fill";

/** Templates live in the repo (public SME Authority forms); override for private storage. */
export function templatesRoot(): string {
  // Templates ship via outputFileTracingIncludes; keep the tracer from following this dynamic path.
  return process.env.VENTURE_TEMPLATES_DIR ?? path.join(/* turbopackIgnore: true */ process.cwd(), "templates");
}

export interface PackReport {
  generatedAt: string;
  files: { doc: DocId | "correctedFeasibility"; name: string; cellsWritten: number }[];
  warnings: (FillWarning & { doc: DocId })[];
}

export async function buildBusinessPack(v: Venture, now = new Date()): Promise<{ zip: Uint8Array; report: PackReport }> {
  const ctx = { date: now.toISOString().slice(0, 10) };
  const files: Record<string, Uint8Array> = {};
  const report: PackReport = { generatedAt: now.toISOString(), files: [], warnings: [] };
  for (const map of docMaps(v)) {
    const template = await readFile(path.join(/* turbopackIgnore: true */ templatesRoot(), map.file));
    const filled = fillTemplate(new Uint8Array(template), map, v, ctx);
    files[map.outputName] = filled.bytes;
    report.files.push({ doc: map.doc, name: map.outputName, cellsWritten: filled.writes.length });
    report.warnings.push(...filled.warnings.map((w) => ({ ...w, doc: map.doc })));
  }
  const corrected = buildCorrectedReport(v);
  files["5-feasibility-corrected-NOT-OFFICIAL.xlsx"] = corrected.bytes;
  report.files.push({ doc: "correctedFeasibility", name: "5-feasibility-corrected-NOT-OFFICIAL.xlsx", cellsWritten: 0 });
  files["export-report.json"] = strToU8(JSON.stringify(report, null, 2));
  return { zip: zipSync(files, { level: 6 }), report };
}
