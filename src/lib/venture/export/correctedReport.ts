import { compareFeasibility, TEMPLATE_ISSUES, type FeasibilityComparison } from "../calc/diff";
import { feasibilityInputs } from "../derive";
import { text } from "../access";
import type { Venture } from "../types";
import { buildWorkbook, type SimpleCell, type SimpleSheet } from "./xlsx/simple";

const b = (value: string | number): SimpleCell => ({ value, bold: true });
const YEAR_HEADERS = Array.from({ length: 10 }, (_, i) => b(`السنة ${i + 1}`));

function statementSheet(c: FeasibilityComparison): SimpleSheet {
  const y = c.corrected.years;
  const row = (label: string, pick: (r: (typeof y)[number]) => number | null): SimpleCell[] => [label, ...y.map(pick)];
  return {
    name: "قائمة الدخل المصححة",
    colWidths: [38, ...Array(10).fill(14)],
    rows: [
      [b("قائمة الدخل (نسخة مصححة — ليست النموذج الرسمي)")],
      [b("البيان"), ...YEAR_HEADERS],
      row("نسبة التشغيل", (r) => r.utilisation),
      row("الإيرادات", (r) => r.revenue),
      row("تكاليف التشغيل", (r) => r.operatingCosts),
      row("مجمل الربح", (r) => r.grossProfit),
      row("المصاريف الإدارية والعمومية", (r) => r.admin),
      row("الإهلاك", (r) => r.depreciation),
      row("الربح التشغيلي", (r) => r.operatingProfit),
      row("الفائدة على القرض", (r) => r.interest),
      row("صافي الربح / الخسارة", (r) => r.netProfit),
      row("سداد أصل القرض", (r) => r.principal),
      row("التدفق النقدي التشغيلي", (r) => r.operatingCashFlow),
      row("التدفق النقدي بعد الالتزامات", (r) => r.cashAfterObligations),
      row("مجمل الربح %", (r) => r.grossMarginPct),
      row("صافي الربح %", (r) => r.netMarginPct),
      row("العائد على الاستثمار %", (r) => r.roiPct),
      row("نقطة التعادل %", (r) => r.breakevenPct),
      [],
      [b("صافي القيمة الحالية (٨٪)"), c.corrected.npv],
      [b("معدل العائد الداخلي"), c.corrected.irr],
      [b("فترة الاسترداد (سنوات)"), c.corrected.payback],
    ],
  };
}

function cashFlowSheet(c: FeasibilityComparison): SimpleSheet {
  const cf = c.corrected.cashFlow;
  const row = (label: string, pick: (r: (typeof cf)[number]) => number): SimpleCell[] => [label, ...cf.map(pick)];
  return {
    name: "التدفقات النقدية المصححة",
    colWidths: [34, ...Array(11).fill(14)],
    rows: [
      [b("قائمة التدفقات النقدية (نسخة مصححة)")],
      [b("البيان"), b("سنة الأساس"), ...YEAR_HEADERS],
      row("صافي الدخل", (r) => r.netIncome),
      row("الإهلاك", (r) => r.depreciation),
      row("التدفقات التشغيلية", (r) => r.operating),
      row("التدفقات الاستثمارية", (r) => r.investing),
      row("التدفقات التمويلية", (r) => r.financing),
      row("صافي التدفقات النقدية", (r) => r.net),
    ],
  };
}

function loanSheet(c: FeasibilityComparison): SimpleSheet {
  const inv = c.corrected.investment;
  return {
    name: "التمويل وجدول القرض",
    colWidths: [34, 16, 16, 16],
    rows: [
      [b("تكلفة الاستثمار والتمويل (نسخة مصححة)")],
      ["الأصول الثابتة (شاملة شراء المبنى والطوارئ)", inv.fixedAssets],
      ["مصاريف ما قبل التشغيل", inv.preOpening],
      ["رأس المال العامل (٣ أشهر)", inv.workingCapital],
      [b("إجمالي تكلفة المشروع"), b(inv.total)],
      ["مساهمة المالك", inv.equity],
      ["القرض", inv.loan],
      ["نسبة القرض من التكلفة", inv.loanRatio],
      [],
      [b("السنة"), b("أصل القرض المسدد"), b("الفائدة"), b("الرصيد المتبقي")],
      ...c.corrected.loanSchedule.map((r) => [r.year, r.principal, r.interest, r.remaining] as SimpleCell[]),
    ],
  };
}

function summarySheet(v: Venture, c: FeasibilityComparison): SimpleSheet {
  return {
    name: "ملخص التصحيح",
    colWidths: [44, 18, 18, 18, 80],
    rows: [
      [b("هذا الملف ليس النموذج الرسمي لهيئة تنمية المؤسسات الصغيرة والمتوسطة.")],
      [`يعرض الأرقام بعد تصحيح أخطاء معادلات نموذج دراسة الجدوى ٢٠٢٦ لمشروع: ${text(v, "profile.tradeName")}`],
      ["الملف الرسمي المرفق يحتفظ بمعادلات الهيئة كما هي."],
      [],
      [b("البند"), b("الرسمي"), b("المصحح"), b("الفرق"), b("السبب")],
      ...c.lines.map((l) => [
        l.label.ar, l.official, l.corrected, l.delta,
        l.issues.filter((id) => c.activeIssues.includes(id)).map((id) => TEMPLATE_ISSUES[id].explain.ar).join("\n"),
      ] as SimpleCell[]),
      [],
      [b("ملاحظات على النموذج الرسمي")],
      ...c.activeIssues.map((id) => [TEMPLATE_ISSUES[id].cells, null, null, null, TEMPLATE_ISSUES[id].explain.ar] as SimpleCell[]),
    ],
  };
}

export function buildCorrectedReport(v: Venture): { bytes: Uint8Array; comparison: FeasibilityComparison } {
  const comparison = compareFeasibility(feasibilityInputs(v));
  const bytes = buildWorkbook([
    summarySheet(v, comparison),
    statementSheet(comparison),
    cashFlowSheet(comparison),
    loanSheet(comparison),
  ]);
  return { bytes, comparison };
}
