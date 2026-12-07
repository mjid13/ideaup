import type { FeasibilityInputs } from "../derive";
import type { Localized } from "../catalog";
import { calculateFeasibility, type FeasibilityResult } from "./feasibility";

export type TemplateIssueId =
  | "revenue_capacity" | "materials_not_scaled" | "cashflow_interest_twice" | "working_capital_mismatch"
  | "building_excluded" | "payback_hardcoded" | "loan_full_cost" | "interest_three_quarters"
  | "contingency_missing_cashflow" | "grace_input_ignored";

/** Verified against feasibility-2026 (see docs/founder-coach-implementation-plan.md). */
export const TEMPLATE_ISSUES: Record<TemplateIssueId, { cells: string; explain: Localized }> = {
  revenue_capacity: {
    cells: "منتجات المشروع F7:F16 → قائمة الدخل D4:M4",
    explain: {
      ar: "الإيرادات = الطاقة القصوى × السعر × نسبة التشغيل (٣٠٪ في السنة الأولى). إدخال المبيعات المتوقعة بدل الطاقة القصوى يخفض الإيرادات بنحو ٧٠٪.",
      en: "Revenue = MAX capacity × price × utilisation (30% in year 1). Entering expected sales instead of max capacity understates revenue by about 70%.",
    },
  },
  materials_not_scaled: {
    cells: "قائمة الدخل E5:M5",
    explain: {
      ar: "تكاليف التشغيل تُحسب من نسبة تشغيل السنة الأولى ثم تزيد ٥٪ فقط، فلا تكبر المواد الخام مع زيادة الإنتاج، فتظهر أرباح السنوات اللاحقة أعلى من الواقع.",
      en: "Operating costs use year-1 utilisation and then grow only 5% a year, so materials don't grow with output and later-year profits are overstated.",
    },
  },
  cashflow_interest_twice: {
    cells: "التدفقات النقدية J5:S5",
    explain: {
      ar: "صافي الدخل محسوب بعد الفائدة، ثم تُطرح الفائدة مرة أخرى في قائمة التدفقات النقدية.",
      en: "Net income is already after interest, but the cash-flow sheet subtracts interest again.",
    },
  },
  working_capital_mismatch: {
    cells: "التكلفة الاستثمارية C12 (٣ أشهر) مقابل التدفقات النقدية I13 (سنة كاملة)",
    explain: {
      ar: "تكلفة الاستثمار تستخدم رأس مال عامل لثلاثة أشهر، بينما التدفقات النقدية تطرح مصاريف سنة كاملة.",
      en: "The investment sheet uses three months of working capital, but the cash flow deducts a full year of costs.",
    },
  },
  building_excluded: {
    cells: "الأصول E8 خارج التكلفة الاستثمارية C5:C9",
    explain: {
      ar: "سعر شراء المبنى يُهلك لكنه لا يدخل في تكلفة الاستثمار ولا في التمويل.",
      en: "A purchased building is depreciated but left out of the investment cost and the financing.",
    },
  },
  payback_hardcoded: {
    cells: "قائمة الدخل D23",
    explain: {
      ar: "معادلة فترة الاسترداد مثبتة على السنة السادسة (5 + …) مهما كانت التدفقات.",
      en: "The payback formula is pinned to year 6 (5 + …) whatever the cash flows are.",
    },
  },
  loan_full_cost: {
    cells: "التكلفة الاستثمارية D5:D13",
    explain: {
      ar: "عمود التمويل يساوي عمود التكلفة، فيظهر القرض ١٠٠٪ من التكلفة ومساهمة المالك صفر. الجهات المقرضة تتوقع مساهمة ٢٠٪ على الأقل.",
      en: "The financing column equals the cost column, so the loan is 100% of cost and owner equity is zero. Lenders expect at least 20% from the owner.",
    },
  },
  interest_three_quarters: {
    cells: "قائمة الدخل S19:AA19 = SUM(rows 16:18)",
    explain: {
      ar: "الفائدة السنوية تجمع ثلاثة أرباع فقط (الصفوف ١٦–١٨)؛ فائدة الربع الرابع مفقودة.",
      en: "Yearly interest sums only three quarters (rows 16-18); the fourth quarter's interest is missing.",
    },
  },
  contingency_missing_cashflow: {
    cells: "التدفقات النقدية I8:I13",
    explain: {
      ar: "مخصص الطوارئ جزء من تكلفة الاستثمار لكنه غير موجود في التدفقات الاستثمارية.",
      en: "The contingency is part of the investment cost but missing from investing cash flows.",
    },
  },
  grace_input_ignored: {
    cells: "قائمة الدخل R4, R5",
    explain: {
      ar: "فترة السماح وعدد الأقساط لا يغيران جدول السداد: السنة الأولى صفر دائمًا والسداد بعدها ٤ أقساط سنويًا حتى السنة العاشرة.",
      en: "The grace period and instalment count don't change the schedule: year 1 is always zero and four instalments a year follow until year 10.",
    },
  },
};

export interface DiffLine {
  key: string;
  label: Localized;
  official: number | null;
  corrected: number | null;
  delta: number | null;
  issues: TemplateIssueId[];
}

export interface FeasibilityComparison {
  official: FeasibilityResult;
  corrected: FeasibilityResult;
  lines: DiffLine[];
  /** Issues that actually change a number for this venture. */
  activeIssues: TemplateIssueId[];
}

const line = (key: string, ar: string, en: string, o: number | null, c: number | null, issues: TemplateIssueId[]): DiffLine => ({
  key, label: { ar, en }, official: o, corrected: c,
  delta: o === null || c === null ? null : c - o, issues,
});

export function compareFeasibility(inputs: FeasibilityInputs): FeasibilityComparison {
  const official = calculateFeasibility(inputs, "official");
  const corrected = calculateFeasibility(inputs, "corrected");
  const o = official;
  const c = corrected;
  const lines: DiffLine[] = [
    line("investment.total", "إجمالي تكلفة المشروع", "Total project cost", o.investment.total, c.investment.total, ["building_excluded"]),
    line("investment.loan", "قرض الهيئة", "Authority loan", o.investment.loan, c.investment.loan, ["loan_full_cost"]),
    line("investment.equity", "مساهمة المالك", "Owner equity", o.investment.equity, c.investment.equity, ["loan_full_cost"]),
    ...[0, 2, 9].flatMap((y) => [
      line(`year${y + 1}.operatingCosts`, `تكاليف التشغيل - السنة ${y + 1}`, `Operating costs - year ${y + 1}`, o.years[y].operatingCosts, c.years[y].operatingCosts, ["materials_not_scaled"]),
      line(`year${y + 1}.interest`, `الفائدة - السنة ${y + 1}`, `Interest - year ${y + 1}`, o.years[y].interest, c.years[y].interest, ["interest_three_quarters", "grace_input_ignored", "loan_full_cost"]),
      line(`year${y + 1}.netProfit`, `صافي الربح - السنة ${y + 1}`, `Net profit - year ${y + 1}`, o.years[y].netProfit, c.years[y].netProfit, ["materials_not_scaled", "interest_three_quarters"]),
    ]),
    line("cashflow.year0", "صافي التدفق النقدي - سنة الأساس", "Net cash flow - year 0", o.cashFlow[0].net, c.cashFlow[0].net, ["working_capital_mismatch", "contingency_missing_cashflow", "building_excluded"]),
    line("cashflow.year2", "صافي التدفق النقدي - السنة ٢", "Net cash flow - year 2", o.cashFlow[2].net, c.cashFlow[2].net, ["cashflow_interest_twice"]),
    line("npv", "صافي القيمة الحالية", "Net present value", o.npv, c.npv, ["materials_not_scaled", "building_excluded"]),
    line("irr", "معدل العائد الداخلي", "Internal rate of return", o.irr, c.irr, ["materials_not_scaled", "building_excluded"]),
    line("payback", "فترة الاسترداد (سنوات)", "Payback period (years)", o.payback, c.payback, ["payback_hardcoded"]),
  ];
  const active = new Set<TemplateIssueId>(["revenue_capacity"]);
  for (const l of lines) {
    if (l.delta !== null && Math.abs(l.delta) > 0.0005) l.issues.forEach((id) => active.add(id));
    if ((l.official === null) !== (l.corrected === null)) l.issues.forEach((id) => active.add(id));
  }
  // Some issues only bite when their input exists.
  if (inputs.assets.building <= 0) active.delete("building_excluded");
  if (inputs.assets.contingency <= 0) active.delete("contingency_missing_cashflow");
  return { official, corrected, lines, activeIssues: [...active] };
}
