import { describe, expect, it } from "vitest";
import { calculateFeasibility } from "../calc/feasibility";
import { compareFeasibility } from "../calc/diff";
import { excelNpv, irr } from "../calc/finance";
import { feasibilityInputs } from "../derive";
import { sampleVenture } from "./fixture";

const close = (a: number | null, b: number) => expect(a).toBeCloseTo(b, 6);

describe("finance helpers", () => {
  it("matches Excel NPV (first value discounted one period)", () => {
    close(excelNpv(0.1, [110]), 100);
  });
  it("finds IRR and returns null without a sign change", () => {
    close(irr([-100, 110])!, 0.1);
    expect(irr([100, 10])).toBeNull();
  });
});

describe("official feasibility (replicates the 2026 template)", () => {
  const inputs = feasibilityInputs(sampleVenture());
  const r = calculateFeasibility(inputs, "official");

  it("derives template inputs from founder answers", () => {
    expect(inputs.products.map((p) => p.capacity)).toEqual([150000, 60000]); // 500/day × 300 days; direct
    expect(inputs.assets.construction).toBe(4000); // 80 m² × 50
  });

  it("computes the supporting sheets", () => {
    close(r.totals.revenueAtCapacity, 33000); // الإيرادات D14
    close(r.totals.rawMaterialsAnnual, 6480); // المواد الخام G16
    close(r.totals.technicalSalariesAnnual, 10200); // الموارد البشرية F16
    close(r.totals.maintenance, 870); // الأصول E22
    close(r.totals.assetInsurance, 270); // الأصول E30
    close(r.totals.annualOpex, 36920); // رأس المال العامل G14 (coF)
    close(r.totals.workingCapital, 9230); // I14
    close(r.totals.preOpening, 1400); // مصاريف ما قبل التشغيل G9
    close(r.totals.annualDepreciation, 3900); // الأصول G10
  });

  it("finances 100% by loan and excludes equity", () => {
    close(r.investment.total, 42630);
    close(r.investment.loan, 42630);
    close(r.investment.equity, 0);
  });

  it("reproduces year-1 income statement lines", () => {
    const y1 = r.years[0];
    close(y1.revenue, 9900);
    close(y1.operatingCosts, 12144);
    close(y1.admin, 20240);
    close(y1.depreciation, 3900);
    close(y1.interest, 0);
    close(y1.netProfit, 9900 - 12144 - 20240 - 3900);
  });

  it("applies template growth and the depreciation step-down", () => {
    close(r.years[1].operatingCosts, 12144 * 1.05);
    close(r.years[1].admin, 20240 * 1.08);
    close(r.years[2].admin, 20240 * 1.08 * 1.02);
    close(r.years[1].depreciation, 2900);
  });

  it("charges only three quarters of interest and no principal in year 1", () => {
    const q = 42630 / 36;
    close(r.years[1].interest, (3 * 42630 - 3 * q) * 0.02 / 4);
    close(r.years[1].principal, 4 * q);
    close(r.years[0].principal, 0);
  });

  it("keeps the template's hard-coded payback formula", () => {
    const flows = [-42630, ...r.years.map((y) => y.operatingCashFlow)];
    const c34 = r.years[5].operatingCashFlow;
    const b34 = flows.slice(0, 7).reduce((s, x) => s + x, 0);
    close(r.payback!, 5 + (c34 - b34) / c34);
  });

  it("double-counts interest in the cash flow statement", () => {
    const y2 = r.cashFlow[2];
    close(y2.operating, r.years[1].netProfit + r.years[1].depreciation - r.years[1].interest);
    close(r.cashFlow[0].investing, -(2000 + 18000 + 7000 + 4000 + 1400 + 36920)); // -coF, no contingency
  });
});

describe("corrected feasibility", () => {
  const inputs = feasibilityInputs(sampleVenture());
  const r = calculateFeasibility(inputs, "corrected");

  it("uses the founder's equity and requested loan", () => {
    close(r.investment.loan, 40000);
    close(r.investment.equity, 2630);
  });

  it("scales materials with utilisation", () => {
    close(r.years[9].operatingCosts, (0.8 * 6480 + 10200) * 1.05 ** 9);
  });

  it("charges four quarters of interest including the grace year", () => {
    close(r.years[0].interest, 40000 * 0.02);
    close(r.years[0].principal, 0);
  });

  it("never repays more than was borrowed", () => {
    const paid = r.loanSchedule.reduce((s, y) => s + y.principal, 0);
    expect(paid).toBeLessThanOrEqual(40000 + 1e-6);
    expect(r.loanSchedule.at(-1)!.remaining).toBeGreaterThanOrEqual(-1e-6);
  });

  it("reports which template issues change this venture's numbers", () => {
    const c = compareFeasibility(inputs);
    expect(c.activeIssues).toEqual(expect.arrayContaining([
      "materials_not_scaled", "interest_three_quarters", "loan_full_cost", "cashflow_interest_twice", "working_capital_mismatch",
    ]));
    expect(c.activeIssues).not.toContain("building_excluded");
  });
});
