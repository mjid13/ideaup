/**
 * Feasibility-2026 calculation engine.
 *
 * `official` replicates the SME Authority template cell by cell (sheet and cell
 * references in comments), bugs included, so the app shows exactly what the
 * submitted workbook will show. `corrected` fixes the template issues listed in
 * TEMPLATE_ISSUES. Neither mode ever takes a number from an LLM: every input
 * comes from `feasibilityInputs()` (founder answers + code derivations).
 */
import type { FeasibilityInputs } from "../derive";
import { excelNpv, irr, pct, sum } from "./finance";

export type CalcMode = "official" | "corrected";

export interface YearRow {
  year: number;
  utilisation: number;
  revenue: number;
  operatingCosts: number;
  grossProfit: number;
  admin: number;
  depreciation: number;
  operatingProfit: number;
  interest: number;
  netProfit: number;
  principal: number;
  debtService: number;
  operatingCashFlow: number;
  cashAfterObligations: number;
  grossMarginPct: number | null;
  netMarginPct: number | null;
  roiPct: number | null;
  breakevenPct: number | null;
}

export interface CashFlowYear { year: number; netIncome: number; depreciation: number; interest: number; operating: number; investing: number; financing: number; net: number }

export interface FeasibilityResult {
  mode: CalcMode;
  totals: {
    revenueAtCapacity: number; rawMaterialsAnnual: number; adminSalariesAnnual: number; technicalSalariesAnnual: number;
    rentsAnnual: number; equipmentRentAnnual: number; labourInsurance: number; maintenance: number; assetInsurance: number;
    annualOpex: number; workingCapital: number; licences: number; preOpening: number; annualDepreciation: number;
  };
  investment: {
    construction: number; equipment: number; furniture: number; vehicles: number; contingency: number; building: number;
    fixedAssets: number; preOpening: number; workingCapital: number; total: number; loan: number; equity: number;
    loanRatio: number | null; assetCoverage: number | null;
  };
  loanSchedule: { year: number; principal: number; interest: number; remaining: number }[];
  years: YearRow[];
  cashFlow: CashFlowYear[];
  npv: number;
  irr: number | null;
  payback: number | null;
}

const YEARS = 10;
const DISCOUNT_RATE = 0.08; // قائمة الدخل D21: NPV(0.08, …)
const OPEX_GROWTH = 1.05; // قائمة الدخل E5: D5*105%
const ADMIN_GROWTH_Y2 = 1.08; // E7: D7*108%
const ADMIN_GROWTH_LATER = 1.02; // F7: E7*102%

function baseTotals(i: FeasibilityInputs) {
  const revenueAtCapacity = sum(i.products.map((p) => p.capacity * p.price)); // الإيرادات D14
  const rawMaterialsAnnual = sum(i.materials.map((m) => m.unitsPerMonth * m.unitPrice * 12)); // المواد الخام G16 (RAWFirst)
  const adminSalariesAnnual = sum(i.adminStaff.map((s) => s.count * s.salary)) * 12; // الموارد البشرية F9
  const technicalSalariesAnnual = sum(i.technicalStaff.map((s) => s.count * s.salary)) * 12; // F16
  const rentsAnnual = (i.rents.factory + i.rents.workshop + i.rents.showroom) * 12; // الايجارات C10
  const equipmentRentAnnual = sum(i.equipmentRentals.map((r) => r.price * r.timesPerYear)); // C17
  const labourInsurance = i.labourInsurance.expat + i.labourInsurance.omani; // التأمينات F7
  const a = i.assets;
  const maintenance = a.construction * i.maintenanceRates.construction + a.equipment * i.maintenanceRates.equipment
    + a.furniture * i.maintenanceRates.furniture + a.vehicles * i.maintenanceRates.vehicles; // الأصول E22
  const assetInsurance = a.construction * i.insuranceRates.construction + a.equipment * i.insuranceRates.equipment
    + a.furniture * i.insuranceRates.furniture + a.vehicles * i.insuranceRates.vehicles; // الأصول E30
  const annualOpex = rentsAnnual + equipmentRentAnnual + adminSalariesAnnual + technicalSalariesAnnual + rawMaterialsAnnual
    + i.opex.admin + i.opex.utilities + i.opex.marketing + maintenance + assetInsurance + labourInsurance; // رأس المال العامل G14 (coF)
  const workingCapital = annualOpex / 4; // I14
  const licences = sum(i.licences.map((l) => l.cost)); // التراخيص E11
  const preOpening = licences + i.preOpening.consulting + i.preOpening.design + i.preOpening.permits + i.preOpening.misc; // G9 (bef)
  const r = i.depreciationRates;
  const annualDepreciation = a.construction * r.construction + a.equipment * r.equipment + a.furniture * r.furniture
    + a.vehicles * r.vehicles + a.building * r.building + a.contingency * r.contingency; // الأصول G10
  return {
    revenueAtCapacity, rawMaterialsAnnual, adminSalariesAnnual, technicalSalariesAnnual, rentsAnnual, equipmentRentAnnual,
    labourInsurance, maintenance, assetInsurance, annualOpex, workingCapital, licences, preOpening, annualDepreciation,
  };
}

/** الأصول B14:L14 — year 1 includes the fully-expensed contingency, later years do not. */
function depreciationSchedule(i: FeasibilityInputs, annual: number): number[] {
  const later = annual - i.assets.contingency * i.depreciationRates.contingency;
  return Array.from({ length: YEARS }, (_, y) => (y === 0 ? annual : later));
}

/**
 * قائمة الدخل R2:AA21. Year 1 (column R) is hard-coded to zero principal and
 * zero interest; every later year pays R2/R5 per quarter regardless of R5 or
 * the grace input R4; and the yearly interest (row 19) sums only three
 * quarters (rows 16-18).
 */
function officialLoan(amount: number, rate: number, instalments: number) {
  const quarterly = instalments > 0 ? amount / instalments : 0;
  const rows: { year: number; principal: number; interest: number; remaining: number }[] = [];
  let remaining = amount;
  rows.push({ year: 1, principal: 0, interest: 0, remaining });
  for (let year = 2; year <= YEARS; year++) {
    const prev = remaining;
    const q1 = prev * rate / 4;
    const q2 = (prev - quarterly) * rate / 4;
    const q3 = (prev - 2 * quarterly) * rate / 4;
    remaining = prev - 4 * quarterly;
    rows.push({ year, principal: 4 * quarterly, interest: q1 + q2 + q3, remaining });
  }
  return rows;
}

/** Quarterly amortisation with a real grace period, four quarters of interest, and no overpayment. */
function correctedLoan(amount: number, rate: number, instalments: number, graceYears: number) {
  const quarterly = instalments > 0 ? amount / instalments : 0;
  const rows: { year: number; principal: number; interest: number; remaining: number }[] = [];
  let remaining = amount;
  for (let year = 1; year <= YEARS; year++) {
    let principal = 0;
    let interest = 0;
    for (let q = 0; q < 4; q++) {
      interest += remaining * rate / 4;
      if (year > graceYears && remaining > 0) {
        const pay = Math.min(quarterly, remaining);
        principal += pay;
        remaining -= pay;
      }
    }
    rows.push({ year, principal, interest, remaining });
  }
  return rows;
}

export function calculateFeasibility(i: FeasibilityInputs, mode: CalcMode): FeasibilityResult {
  const t = baseTotals(i);
  const a = i.assets;
  const official = mode === "official";

  // التكلفة الاستثمارية للمشروع C5:C13 — official excludes the purchased building (الأصول E8).
  const fixedAssets = a.construction + a.equipment + a.furniture + a.vehicles + a.contingency + (official ? 0 : a.building);
  const total = fixedAssets + t.preOpening + t.workingCapital;
  // Official D column = C column: the loan finances 100% (E15 equity = C13 - D13 = 0).
  const loan = official ? total : Math.min(total, i.requestedLoan > 0 ? i.requestedLoan : Math.max(total - i.equity, 0));
  const equity = total - loan;

  const schedule = official
    ? officialLoan(loan, i.loan.rate, i.loan.instalments)
    : correctedLoan(loan, i.loan.rate, i.loan.instalments, i.loan.graceYears);
  const depreciation = depreciationSchedule(i, t.annualDepreciation);

  const years: YearRow[] = [];
  let operatingCosts = 0;
  let admin = 0;
  for (let y = 0; y < YEARS; y++) {
    const utilisation = i.ramp[y] ?? 0;
    const revenue = t.revenueAtCapacity * utilisation; // D4
    if (official) {
      operatingCosts = y === 0 ? utilisation * t.rawMaterialsAnnual + t.technicalSalariesAnnual : operatingCosts * OPEX_GROWTH; // D5, E5
    } else {
      operatingCosts = (utilisation * t.rawMaterialsAnnual + t.technicalSalariesAnnual) * OPEX_GROWTH ** y;
    }
    admin = y === 0 ? t.annualOpex - (t.technicalSalariesAnnual + t.rawMaterialsAnnual) // D7: coF - الموارد البشرية!I6
      : admin * (y === 1 ? ADMIN_GROWTH_Y2 : ADMIN_GROWTH_LATER);
    const grossProfit = revenue - operatingCosts; // D6
    const operatingProfit = grossProfit - (admin + depreciation[y]); // D9
    const { interest, principal } = schedule[y];
    const netProfit = operatingProfit - interest; // D11
    const debtService = principal + interest; // D14 = R21
    years.push({
      year: y + 1, utilisation, revenue, operatingCosts, grossProfit, admin, depreciation: depreciation[y], operatingProfit,
      interest, netProfit, principal, debtService,
      operatingCashFlow: operatingProfit + depreciation[y], // D15
      cashAfterObligations: netProfit + depreciation[y] - debtService, // D16
      grossMarginPct: pct(grossProfit, revenue), // D17
      netMarginPct: pct(netProfit, revenue), // D18
      roiPct: pct(netProfit, total), // D19
      breakevenPct: pct(admin + interest + depreciation[y], revenue - operatingCosts), // D20
    });
  }

  // D21 / D22 on C28:C38: -E17 then operating cash flows (D15:M15).
  const flows = [-total, ...years.map((r) => r.operatingCashFlow)];
  const npv = excelNpv(DISCOUNT_RATE, flows.slice(1)) + flows[0];
  const projectIrr = irr(flows);

  let payback: number | null;
  if (official) {
    // D23 = 5 + (C34 - B34) / C34, where B34 is the cumulative flow through year 6.
    const c34 = years[5].operatingCashFlow;
    const b34 = flows[0] + sum(years.slice(0, 6).map((r) => r.operatingCashFlow));
    payback = c34 === 0 ? null : 5 + (c34 - b34) / c34;
  } else {
    payback = null;
    let cumulative = flows[0];
    for (let y = 0; y < YEARS; y++) {
      const next = cumulative + years[y].operatingCashFlow;
      if (next >= 0 && years[y].operatingCashFlow > 0) {
        payback = y + (-cumulative) / years[y].operatingCashFlow;
        break;
      }
      cumulative = next;
    }
  }

  // التدفقات النقدية: year 0 = column I, years 1..10 = J..S.
  const cashFlow: CashFlowYear[] = [];
  const investing0 = official
    ? -(a.furniture + a.equipment + a.vehicles + a.construction + t.preOpening + t.annualOpex) // I8:I13 (I13 = -coF, no contingency)
    : -(fixedAssets + t.preOpening + t.workingCapital);
  const financing0 = equity + loan; // I16 + I17
  cashFlow.push({ year: 0, netIncome: 0, depreciation: 0, interest: 0, operating: 0, investing: investing0, financing: financing0, net: investing0 + financing0 });
  for (const row of years) {
    const interestLine = official ? -row.interest : 0; // J5 = -R19: interest subtracted again
    const operating = row.netProfit + row.depreciation + interestLine;
    // J18 = +R12 (year 1, zero), K18.. = -S12..
    const financing = official ? (row.year === 1 ? schedule[0].principal : -row.principal) : -row.principal;
    cashFlow.push({ year: row.year, netIncome: row.netProfit, depreciation: row.depreciation, interest: interestLine, operating, investing: 0, financing, net: operating + financing });
  }

  return {
    mode,
    totals: t,
    investment: {
      construction: a.construction, equipment: a.equipment, furniture: a.furniture, vehicles: a.vehicles,
      contingency: a.contingency, building: a.building, fixedAssets, preOpening: t.preOpening, workingCapital: t.workingCapital,
      total, loan, equity,
      loanRatio: total === 0 ? null : loan / total, // E18
      assetCoverage: loan === 0 ? null : fixedAssets / loan, // E19
    },
    loanSchedule: schedule,
    years,
    cashFlow,
    npv,
    irr: projectIrr,
    payback,
  };
}
