/**
 * "المستندات المطلوبة" checklist (feasibility-2026 rows 6-37). The app stores a
 * status per document and NEVER the document itself or any ID number.
 */
import type { DocStatus, Venture } from "../../types";

export interface RequiredDocument {
  id: string;
  row: number;
  group: "basic" | "existing" | "new";
  label: { ar: string; en: string };
}

const d = (id: string, row: number, group: RequiredDocument["group"], ar: string, en: string): RequiredDocument =>
  ({ id, row, group, label: { ar, en } });

export const REQUIRED_DOCUMENTS: RequiredDocument[] = [
  d("idCard", 6, "basic", "نسخة من البطاقة الشخصية (الجهتين)", "Copy of ID card (both sides)"),
  d("noCriminalRecord", 7, "basic", "نسخة من شهادة عدم محكومية", "Certificate of no criminal record"),
  d("cv", 8, "basic", "نسخة من السيرة الذاتية", "CV"),
  d("qualifications", 9, "basic", "نسخة من المؤهلات العلمية", "Academic qualifications"),
  d("photo", 10, "basic", "صورة شمسية شخصية حديثة", "Recent personal photo"),
  d("entrepreneurReadiness", 11, "basic", "نسخة من شهادة جاهزية رائد الأعمال", "Entrepreneur readiness certificate"),
  d("socialSecurity", 12, "basic", "نسخة من بطاقة الضمان الاجتماعي (إن وجدت)", "Social security card (if any)"),
  d("ex.cr", 14, "existing", "نسخة من السجل التجاري", "Commercial Registration"),
  d("ex.chamber", 15, "existing", "شهادة الانتساب لغرفة تجارة وصناعة عمان", "Oman Chamber of Commerce membership"),
  d("ex.bankStatement", 16, "existing", "كشف الحساب البنكي (١٢ شهر)", "Bank statement (12 months)"),
  d("ex.municipal", 17, "existing", "الترخيص البلدي", "Municipal licence"),
  d("ex.lease", 18, "existing", "عقد الإيجار", "Lease contract"),
  d("ex.riyadaCard", 19, "existing", "بطاقة ريادة الأعمال", "Riyada entrepreneurship card"),
  d("ex.feasibility", 20, "existing", "مستند دراسة الجدوى الاقتصادية", "Feasibility study document"),
  d("ex.presentation", 21, "existing", "العرض التقديمي للمشروع", "Project presentation"),
  d("ex.licences", 22, "existing", "التراخيص اللازمة لتشغيل المشروع", "Operating licences"),
  d("ex.tax", 23, "existing", "شهادة الإقرار الضريبي", "Tax return certificate"),
  d("ex.audited", 24, "existing", "الحسابات المدققة (آخر سنتين)", "Audited accounts (last two years)"),
  d("ex.socialInsurance", 25, "existing", "كشف التأمينات الاجتماعية", "Social insurance statement"),
  d("ex.vehicles", 26, "existing", "كشف المركبات (شرطة عمان السلطانية)", "Vehicle statement (ROP)"),
  d("ex.manpower", 27, "existing", "كشف القوى العاملة (وزارة العمل)", "Manpower statement (Ministry of Labour)"),
  d("ex.contracts", 28, "existing", "عقود الأعمال أو كشف المبيعات", "Contracts or sales statement"),
  d("ex.other", 29, "existing", "مستندات أخرى", "Other documents"),
  d("new.feasibility", 31, "new", "مستند دراسة الجدوى الاقتصادية", "Feasibility study document"),
  d("new.presentation", 32, "new", "العرض التقديمي للمشروع", "Project presentation"),
  d("new.leaseAgreement", 33, "new", "الاتفاق المبدئي للإيجار", "Preliminary lease agreement"),
  d("new.cr", 34, "new", "السجل التجاري (إن وجد)", "Commercial Registration (if any)"),
  d("new.chamber", 35, "new", "شهادة الانتساب لغرفة التجارة (إن وجد)", "Chamber membership (if any)"),
  d("new.municipal", 36, "new", "الترخيص البلدي (إن وجد)", "Municipal licence (if any)"),
  d("new.other", 37, "new", "مستندات أخرى", "Other documents"),
];

export function applicableDocuments(status: string | undefined): RequiredDocument[] {
  return REQUIRED_DOCUMENTS.filter((doc) => doc.group === "basic" || doc.group === (status === "existing" ? "existing" : "new"));
}

const LABELS: Record<DocStatus, string> = {
  ready: "تم توفير المستند",
  missing: "لم يتم توفير المستند",
  not_applicable: "لا ينطبق",
};

export function docStatusLabel(v: Venture, id: string): string | null {
  const status = v.docsChecklist[id];
  if (status) return LABELS[status];
  const doc = REQUIRED_DOCUMENTS.find((x) => x.id === id);
  const venueStatus = v.fields["profile.status"]?.value;
  if (doc && doc.group !== "basic" && doc.group !== (venueStatus === "existing" ? "existing" : "new")) return LABELS.not_applicable;
  return null;
}
