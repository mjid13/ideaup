import type { FeasibilityResult } from "../calc/feasibility";
import type { Venture } from "../types";
import { addWith, answer, sampleVenture } from "./fixture";

const COLS = ["D", "E", "F", "G", "H", "I", "J", "K", "L", "M"];
const CF_COLS = ["J", "K", "L", "M", "N", "O", "P", "Q", "R", "S"];
const IS = "'قائمة الدخل '";

export interface GoldenCell { ref: string; pick: (r: FeasibilityResult) => number | null; scale?: number }

const perYear = (row: number, pick: (y: FeasibilityResult["years"][number]) => number | null, scale?: number): GoldenCell[] =>
  COLS.map((col, i) => ({ ref: `${IS}!${col}${row}`, pick: (r) => pick(r.years[i]), scale }));

export const GOLDEN_CELLS: GoldenCell[] = [
  { ref: "'رأس المال العامل '!G14", pick: (r) => r.totals.annualOpex },
  { ref: "'رأس المال العامل '!I14", pick: (r) => r.totals.workingCapital },
  { ref: "'الأصول'!G10", pick: (r) => r.totals.annualDepreciation },
  { ref: "'التكلفة الاستثمارية للمشروع'!C13", pick: (r) => r.investment.total },
  { ref: "'التكلفة الاستثمارية للمشروع'!D13", pick: (r) => r.investment.loan },
  { ref: "'التكلفة الاستثمارية للمشروع'!E15", pick: (r) => r.investment.equity },
  ...perYear(4, (y) => y.revenue),
  ...perYear(5, (y) => y.operatingCosts),
  ...perYear(7, (y) => y.admin),
  ...perYear(8, (y) => y.depreciation),
  ...perYear(10, (y) => y.interest),
  ...perYear(11, (y) => y.netProfit),
  ...perYear(14, (y) => y.debtService),
  ...perYear(15, (y) => y.operatingCashFlow),
  ...perYear(16, (y) => y.cashAfterObligations),
  ...perYear(17, (y) => y.grossMarginPct, 100),
  ...perYear(18, (y) => y.netMarginPct, 100),
  ...perYear(19, (y) => y.roiPct, 100),
  ...perYear(20, (y) => y.breakevenPct, 100),
  { ref: `${IS}!D21`, pick: (r) => r.npv },
  { ref: `${IS}!D22`, pick: (r) => r.irr },
  { ref: `${IS}!D23`, pick: (r) => r.payback },
  { ref: "'التدفقات النقدية '!I20", pick: (r) => r.cashFlow[0].net },
  ...CF_COLS.map((col, i) => ({ ref: `'التدفقات النقدية '!${col}6`, pick: (r: FeasibilityResult) => r.cashFlow[i + 1].operating })),
  ...CF_COLS.map((col, i) => ({ ref: `'التدفقات النقدية '!${col}20`, pick: (r: FeasibilityResult) => r.cashFlow[i + 1].net })),
];

/** Three deliberately different ventures: goods, a service with a building, odd loan terms. */
export const GOLDEN_VENTURES: Record<string, () => Venture> = {
  bakery: sampleVenture,
  clinic: () => {
    let v = sampleVenture();
    v = answer(v, "profile.businessType", "service");
    v = answer(v, "assets.buildingPurchase", 60000);
    v = answer(v, "assets.contingency", 5000);
    v = addWith(v, "products", { name: "كشف", capacityMethod: "per_day", unitsPerPeriod: 40, periodsPerYear: 280, price: 15 }).venture;
    v = addWith(v, "staff", { group: "technical", role: "طبيب", nationality: "omani", count: 2, monthlySalary: 1800 }).venture;
    return v;
  },
  workshop: () => {
    let v = sampleVenture();
    v = answer(v, "funding.instalments", 24);
    v = answer(v, "funding.rate", 0.035);
    v = answer(v, "funding.ramp.y1", 0.5);
    v = answer(v, "funding.ramp.y2", 0.6);
    v = answer(v, "rent.factory", 900);
    return v;
  },
};
