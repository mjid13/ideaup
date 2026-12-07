/**
 * Deterministic review of the business file before export: consistency,
 * evidence, loan readiness, template traps, the defence quiz, and the
 * required-documents checklist. No LLM involved.
 */
import { isAnswered, items, itemNum, itemText, num, slotOf, text, textList } from "../access";
import { compareFeasibility, TEMPLATE_ISSUES, type TemplateIssueId } from "../calc/diff";
import { calculateFeasibility } from "../calc/feasibility";
import { feasibilityInputs, productCapacity, ASSET_CATEGORIES, assetsByCategory } from "../derive";
import type { Localized } from "../catalog";
import { applicableDocuments } from "../requirements/sme-oman-2026/requiredDocuments";
import type { QuizState, Venture } from "../types";
import { VentureRuleError } from "../mutations";

export type Severity = "error" | "warning" | "info";

export interface ReviewIssue {
  id: string;
  category: "consistency" | "evidence" | "loan" | "template" | "documents";
  severity: Severity;
  message: Localized;
  keys: string[];
}

const L = (ar: string, en: string): Localized => ({ ar, en });
const norm = (s: string) => s.toLowerCase().replace(/[\sً-ْـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه");

/** Minimum owner contribution lenders expect (see src/lib/lender/assessment.ts). */
export const MIN_EQUITY_SHARE = 0.2;
export const MIN_DSCR = 1.25;

export function consistencyIssues(v: Venture): ReviewIssue[] {
  const out: ReviewIssue[] = [];
  const type = text(v, "profile.businessType");
  const products = items(v, "products");

  products.forEach((p, i) => {
    if (productCapacity(v, p) <= 0) out.push({ id: `capacity.${p.id}`, category: "consistency", severity: "error", keys: ["products.unitsPerPeriod"],
      message: L(`المنتج ${i + 1}: لم تُحسب الطاقة السنوية القصوى.`, `Product ${i + 1}: maximum annual capacity is missing.`) });
    if (!(itemNum(v, "products", p, "price") > 0)) out.push({ id: `price.${p.id}`, category: "consistency", severity: "error", keys: ["products.price"],
      message: L(`المنتج ${i + 1}: لا يوجد سعر.`, `Product ${i + 1}: no price.`) });
  });

  const technical = items(v, "staff").filter((s) => itemText(v, "staff", s, "group") === "technical")
    .reduce((sum, s) => sum + itemNum(v, "staff", s, "count"), 0);
  if (products.length && technical === 0 && type !== "digital") out.push({ id: "staff.none", category: "consistency", severity: "warning", keys: ["list:staff"],
    message: L("لديك طاقة إنتاجية لكن لا توجد عمالة فنية. من سينتج أو يقدم الخدمة؟", "You list production capacity but no technical staff. Who will produce or deliver it?") });

  const rentTotal = num(v, "rent.factory") + num(v, "rent.workshop") + num(v, "rent.showroom");
  if (rentTotal > 0 && !text(v, "profile.location") && !text(v, "rent.locationDetails")) out.push({ id: "rent.location", category: "consistency", severity: "warning", keys: ["profile.location"],
    message: L("أدخلت إيجارًا لكن لم تحدد موقع المشروع.", "You entered rent but no site location.") });

  const competitorNames = items(v, "competitors").map((c) => norm(itemText(v, "competitors", c, "name"))).filter(Boolean);
  const alternatives = textList(v, "valueProp.alternatives");
  const unmatched = alternatives.filter((a) => !competitorNames.some((n) => norm(a).includes(n) || n.includes(norm(a))));
  if (alternatives.length && competitorNames.length && unmatched.length === alternatives.length) out.push({ id: "alternatives.competitors", category: "consistency", severity: "info", keys: ["valueProp.alternatives", "list:competitors"],
    message: L("البدائل في مصفوفة القيمة لا تظهر في تحليل المنافسين. هل هي منافسون يجب تحليلهم؟", "The alternatives in the value matrix don't appear in the competitor analysis. Should they be analysed as competitors?") });

  const owners = items(v, "owners");
  const share = owners.reduce((s, o) => s + itemNum(v, "owners", o, "sharePct"), 0);
  if (owners.length && owners.every((o) => slotOf(v, "owners.sharePct", o.id)?.author) && Math.abs(share - 1) > 0.001) out.push({ id: "owners.share", category: "consistency", severity: "error", keys: ["owners.sharePct"],
    message: L(`مجموع حصص الملاك ${Math.round(share * 100)}٪ وليس ١٠٠٪.`, `Owner shares add up to ${Math.round(share * 100)}%, not 100%.`) });

  if ((type === "manufacturing" || type === "trade") && items(v, "materials").length === 0) out.push({ id: "materials.none", category: "consistency", severity: "warning", keys: ["list:materials"],
    message: L("مشروع تصنيع أو تجارة بلا مواد خام أو مشتريات.", "A manufacturing or trade business with no materials or stock.") });
  return out;
}

export function evidenceIssues(v: Venture): ReviewIssue[] {
  const out: ReviewIssue[] = [];
  for (const key of ["market.demand", "market.imports", "market.supply", "market.importPriceComparison"]) {
    const slot = slotOf(v, key);
    if (isAnswered(slot) && !slot?.sources?.length) out.push({ id: `source.${key}`, category: "evidence", severity: "warning", keys: [key],
      message: L("النموذج يطلب ذكر المصدر لبيانات السوق.", "The form requires a source for market figures.") });
  }
  for (const category of ASSET_CATEGORIES) {
    if (!assetsByCategory(v, category).length) continue;
    const quote = items(v, "assetQuotes").find((q) => itemText(v, "assetQuotes", q, "category") === category);
    if (!quote || !(itemNum(v, "assetQuotes", quote, "competingAmount") > 0)) out.push({ id: `quote.${category}`, category: "evidence", severity: "warning", keys: ["list:assetQuotes"],
      message: L(`فئة «${category}»: يحتاج النموذج عرض سعر منافسًا ثانيًا.`, `Category "${category}": the form needs a second, competing quote.`) });
  }
  items(v, "licences").forEach((l, i) => {
    if (!itemText(v, "licences", l, "authority")) out.push({ id: `licence.${l.id}`, category: "evidence", severity: "warning", keys: ["licences.authority"],
      message: L(`الترخيص ${i + 1}: لم تُذكر الجهة المانحة.`, `Licence ${i + 1}: no issuing authority.`) });
  });
  return out;
}

export function loanReadiness(v: Venture): { issues: ReviewIssue[]; equityShare: number | null; minDscr: number | null; downsideNetProfitY3: number } {
  const inputs = feasibilityInputs(v);
  const corrected = calculateFeasibility(inputs, "corrected");
  const issues: ReviewIssue[] = [];
  const equityShare = corrected.investment.total > 0 ? corrected.investment.equity / corrected.investment.total : null;
  if (equityShare !== null && equityShare < MIN_EQUITY_SHARE) issues.push({ id: "loan.equity", category: "loan", severity: "warning", keys: ["funding.equity"],
    message: L(`مساهمتك ${Math.round(equityShare * 100)}٪ من التكلفة؛ المقرضون يتوقعون ٢٠٪ على الأقل.`, `Your contribution is ${Math.round(equityShare * 100)}% of cost; lenders expect at least 20%.`) });
  const serviced = corrected.years.filter((y) => y.debtService > 0);
  const minDscr = serviced.length ? Math.min(...serviced.map((y) => y.operatingCashFlow / y.debtService)) : null;
  if (minDscr !== null && minDscr < MIN_DSCR) issues.push({ id: "loan.dscr", category: "loan", severity: minDscr < 1 ? "error" : "warning", keys: ["list:products", "profile.requestedLoan"],
    message: L(`في أسوأ سنة يغطي التدفق التشغيلي الأقساط ${minDscr.toFixed(2)} مرة فقط (المطلوب ١٫٢٥).`, `In the weakest year, operating cash covers debt service only ${minDscr.toFixed(2)}× (target 1.25×).`) });
  const negativeEarly = corrected.years.slice(0, 3).filter((y) => y.cashAfterObligations < 0).map((y) => y.year);
  if (negativeEarly.length) issues.push({ id: "loan.liquidity", category: "loan", severity: "warning", keys: ["opex.admin"],
    message: L(`النقد بعد الالتزامات سالب في السنوات ${negativeEarly.join("، ")}. كيف ستغطي العجز؟`, `Cash after obligations is negative in years ${negativeEarly.join(", ")}. How will you cover the gap?`) });
  const downside = calculateFeasibility({ ...inputs, ramp: inputs.ramp.map((r) => r * 0.8) }, "corrected");
  const downsideNetProfitY3 = downside.years[2].netProfit;
  if (downsideNetProfitY3 < 0) issues.push({ id: "loan.downside", category: "loan", severity: "info", keys: ["list:products"],
    message: L("إذا جاءت المبيعات أقل بـ٢٠٪ يبقى المشروع خاسرًا في السنة الثالثة.", "If sales come in 20% lower, the business still loses money in year 3.") });
  return { issues, equityShare, minDscr, downsideNetProfitY3 };
}

export function templateTrapIssues(v: Venture): ReviewIssue[] {
  const { activeIssues } = compareFeasibility(feasibilityInputs(v));
  return activeIssues.map((id: TemplateIssueId) => ({
    id: `template.${id}`, category: "template" as const, severity: id === "revenue_capacity" ? "info" as const : "warning" as const,
    keys: [], message: TEMPLATE_ISSUES[id].explain,
  }));
}

export function documentIssues(v: Venture): ReviewIssue[] {
  return applicableDocuments(text(v, "profile.status")).filter((d) => v.docsChecklist[d.id] !== "ready" && v.docsChecklist[d.id] !== "not_applicable")
    .map((d) => ({ id: `docs.${d.id}`, category: "documents" as const, severity: "info" as const, keys: [`docs.${d.id}`],
      message: L(`مستند غير جاهز: ${d.label.ar}`, `Document not ready: ${d.label.en}`) }));
}

export function reviewVenture(v: Venture) {
  const loan = loanReadiness(v);
  const issues = [...consistencyIssues(v), ...evidenceIssues(v), ...loan.issues, ...templateTrapIssues(v), ...documentIssues(v)];
  return {
    issues,
    blocking: issues.filter((i) => i.severity === "error"),
    loan: { equityShare: loan.equityShare, minDscr: loan.minDscr, downsideNetProfitY3: loan.downsideNetProfitY3 },
    quizPassed: !!v.coach.quiz?.passedAt,
  };
}

// ---------------------------------------------------------------------------
// Defence quiz: questions about the founder's OWN numbers, answered without help.
// ---------------------------------------------------------------------------

export interface QuizQuestion { id: string; key: string; question: Localized; expected: number; tolerancePct: number }

export function buildQuiz(v: Venture): QuizQuestion[] {
  const inputs = feasibilityInputs(v);
  const result = calculateFeasibility(inputs, "corrected");
  const qs: QuizQuestion[] = [];
  const top = inputs.products.filter((p) => p.capacity > 0).sort((a, b) => b.capacity * b.price - a.capacity * a.price)[0];
  if (top) {
    qs.push({ id: "capacity", key: "products.unitsPerPeriod", expected: top.capacity, tolerancePct: 10,
      question: L(`كم الطاقة السنوية القصوى لـ«${top.name}»؟`, `What is the maximum annual capacity of "${top.name}"?`) });
    qs.push({ id: "price", key: "products.price", expected: top.price, tolerancePct: 5,
      question: L(`بكم تبيع «${top.name}»؟`, `What do you charge for "${top.name}"?`) });
  }
  const salaries = [...inputs.adminStaff, ...inputs.technicalStaff].reduce((s, x) => s + x.count * x.salary, 0);
  if (salaries > 0) qs.push({ id: "payroll", key: "staff.monthlySalary", expected: salaries, tolerancePct: 10,
    question: L("كم مجموع الرواتب الشهرية لكل الموظفين؟", "What is your total monthly payroll?") });
  if (result.investment.total > 0) qs.push({ id: "investment", key: "investment.total", expected: Math.round(result.investment.total), tolerancePct: 15,
    question: L("كم إجمالي تكلفة المشروع (أصول + ما قبل التشغيل + رأس مال عامل)؟", "What is the total project cost (assets + pre-opening + working capital)?") });
  if (result.years[0].revenue > 0) qs.push({ id: "revenueY1", key: "list:products", expected: Math.round(result.years[0].revenue), tolerancePct: 15,
    question: L("كم إيرادات السنة الأولى المتوقعة في الدراسة؟", "What first-year revenue does the study show?") });
  return qs.slice(0, 5);
}

export function startQuiz(v: Venture): Venture {
  const next = structuredClone(v);
  next.coach.quiz = { questions: buildQuiz(v).map((q) => ({ id: q.id, key: q.key, expected: q.expected, tolerancePct: q.tolerancePct })), answers: {} };
  return next;
}

export function answerQuiz(v: Venture, questionId: string, value: number, now = new Date().toISOString()): Venture {
  const quiz = v.coach.quiz;
  const q = quiz?.questions.find((x) => x.id === questionId);
  if (!quiz || !q) throw new VentureRuleError("quiz_not_started", "No such quiz question; start the quiz first.");
  const correct = q.expected === 0 ? value === 0 : Math.abs(value - q.expected) / Math.abs(q.expected) * 100 <= q.tolerancePct;
  const next = structuredClone(v);
  const nextQuiz = next.coach.quiz as QuizState;
  nextQuiz.answers[questionId] = { value, correct, at: now };
  const done = nextQuiz.questions.every((x) => nextQuiz.answers[x.id]);
  const passed = done && nextQuiz.questions.filter((x) => nextQuiz.answers[x.id].correct).length >= Math.ceil(nextQuiz.questions.length * 0.6);
  if (passed) nextQuiz.passedAt = now;
  return next;
}
