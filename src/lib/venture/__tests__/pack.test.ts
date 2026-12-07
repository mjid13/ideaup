import { describe, expect, it, vi } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { buildBusinessPack } from "../export/pack";
import { recordAnswer } from "../mutations";
import { sampleVenture } from "./fixture";

vi.mock("server-only", () => ({}));

describe("business pack", () => {
  it("ships the four official forms, the corrected workbook, and a report", async () => {
    const { zip, report } = await buildBusinessPack(sampleVenture(), new Date("2026-12-07T00:00:00Z"));
    const names = Object.keys(unzipSync(zip)).sort();
    expect(names).toEqual([
      "1-business-model-canvas.xlsx", "2-value-matrix.xlsx", "3-competitor-analysis.xlsx",
      "4-feasibility-study-official.xlsx", "5-feasibility-corrected-NOT-OFFICIAL.xlsx", "export-report.json",
    ]);
    expect(report.files.filter((f) => f.doc !== "correctedFeasibility" && f.cellsWritten === 0)).toEqual([]);
  });

  it("never exports a pending AI suggestion", async () => {
    const v = recordAnswer(sampleVenture(), { key: "profile.tradeName" }, "AI-INVENTED-NAME", { channel: "assistant" });
    const files = unzipSync((await buildBusinessPack(v)).zip);
    const bmc = unzipSync(files["2-value-matrix.xlsx"]);
    const xml = Object.entries(bmc).filter(([n]) => n.startsWith("xl/worksheets/")).map(([, b]) => strFromU8(b)).join("");
    expect(xml).not.toContain("AI-INVENTED-NAME");
  });
});
