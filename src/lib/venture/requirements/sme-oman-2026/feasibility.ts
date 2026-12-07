/**
 * Cell map for "نموذج دراسة الجدوى ٢٠٢٦" (QMS-DSME-DE-03-07). Sheet names keep
 * their leading/trailing spaces exactly. Only input cells are written; every
 * formula cell is left for Excel to recalculate (fullCalcOnLoad).
 */
import { items, itemText, num, slotOf, text, textList } from "../../access";
import { assetCost, assetsByCategory, capacityNote, PRICING_LABELS, productCapacity, formatOmr, type AssetCategory } from "../../derive";
import type { Venture, VentureListItem } from "../../types";
import { computed, field, labelled, listCell, numberOrNull, orNull, sourcesText } from "../helpers";
import { rowsFrom, type CellSpec, type DocMap } from "../types";
import { REQUIRED_DOCUMENTS, docStatusLabel } from "./requiredDocuments";

const S = {
  docs: "المستندات المطلوبة",
  owners: "تفاصيل ملاك المشروع ",
  project: "تفاصيل المشروع",
  applicant: "بيانات المتقدم للقرض ",
  licences: " التراخيص ",
  market: "تحليل السوق ",
  competitors: "تحليل المنافسين",
  products: "منتجات المشروع ",
  marketing: "الخطة التسويقية للمشروع ",
  swot: "SWOT",
  revenue: "الإيرادات",
  assets: "الأصول",
  materials: "المواد الخام",
  hr: "الموارد البشرية",
  rents: "الايجارات",
  insurance: "التأمينات ",
  workingCapital: "رأس المال العامل ",
  preOpening: "مصاريف ما قبل التشغيل",
  timeline: "مراحل الخطة التنفيذ",
  income: "قائمة الدخل ",
} as const;

export const FEASIBILITY_SHEETS = S;

const owner = (v: Venture) => items(v, "owners")[0];
const ownerText = (v: Venture, name: string) => {
  const o = owner(v);
  return o ? orNull(itemText(v, "owners", o, name)) : null;
};
const ownerNumber = (v: Venture, name: string) => {
  const o = owner(v);
  return o && slotOf(v, `owners.${name}`, o.id)?.author ? num(v, `owners.${name}`, o.id) : null;
};

const staffOf = (group: "admin" | "technical") => (v: Venture) =>
  items(v, "staff").filter((i) => itemText(v, "staff", i, "group") === group);

function staffRows(group: "admin" | "technical", start: number, count: number): CellSpec[] {
  const filter = staffOf(group);
  return rowsFrom(start, count).flatMap((row, index) => [
    listCell(S.hr, `B${row}`, "staff", index, "role", "text", filter),
    computed(S.hr, `C${row}`, ["staff.nationality", "staff.group"], (v) => {
      const item = filter(v)[index];
      if (!item) return null;
      const n = itemText(v, "staff", item, "nationality");
      return n === "omani" ? "عماني" : n === "expat" ? "وافد" : null;
    }),
    listCell(S.hr, `D${row}`, "staff", index, "count", "number", filter),
    listCell(S.hr, `E${row}`, "staff", index, "monthlySalary", "number", filter),
  ]);
}

/** الأصول quote blocks: chosen/competing quote rows and detail lines per category. */
const QUOTE_BLOCKS: { category: AssetCategory; chosenRow: number; detailRows: number[]; detailCost: "R" | "Q"; unitPriceCol?: "Q" }[] = [
  { category: "construction", chosenRow: 4, detailRows: rowsFrom(7, 8), detailCost: "R", unitPriceCol: "Q" },
  { category: "equipment", chosenRow: 19, detailRows: rowsFrom(22, 7), detailCost: "Q" },
  { category: "vehicles", chosenRow: 33, detailRows: rowsFrom(36, 7), detailCost: "Q" },
  { category: "furniture", chosenRow: 47, detailRows: rowsFrom(50, 7), detailCost: "Q" },
];

const quoteFor = (v: Venture, category: AssetCategory): VentureListItem | undefined =>
  items(v, "assetQuotes").find((i) => itemText(v, "assetQuotes", i, "category") === category);

function quoteCells(): CellSpec[] {
  return QUOTE_BLOCKS.flatMap(({ category, chosenRow, detailRows, detailCost, unitPriceCol }) => {
    const q = (name: string, numeric: boolean) => (v: Venture) => {
      const item = quoteFor(v, category);
      if (!item || !slotOf(v, `assetQuotes.${name}`, item.id)?.author) return null;
      return numeric ? num(v, `assetQuotes.${name}`, item.id) : orNull(itemText(v, "assetQuotes", item, name));
    };
    const detail = (index: number, pick: (v: Venture, i: VentureListItem) => string | number | null) => (v: Venture) => {
      const item = assetsByCategory(v, category)[index];
      return item ? pick(v, item) : null;
    };
    return [
      computed(S.assets, `O${chosenRow}`, ["assetQuotes.chosenAmount", "assetQuotes.category"], q("chosenAmount", true)),
      computed(S.assets, `R${chosenRow}`, ["assetQuotes.chosenSupplier"], q("chosenSupplier", false)),
      computed(S.assets, `O${chosenRow + 1}`, ["assetQuotes.competingAmount"], q("competingAmount", true)),
      computed(S.assets, `R${chosenRow + 1}`, ["assetQuotes.competingSupplier"], q("competingSupplier", false)),
      ...detailRows.flatMap((row, index) => [
        computed(S.assets, `N${row}`, ["assets.description"], detail(index, (v, i) => orNull(itemText(v, "assets", i, "description")))),
        ...(unitPriceCol ? [computed(S.assets, `${unitPriceCol}${row}`, ["assets.unitPrice"], detail(index, (v, i) => {
          const p = num(v, "assets.unitPrice", i.id);
          return p > 0 ? p : null;
        }))] : []),
        computed(S.assets, `${detailCost}${row}`, ["assets.cost"], detail(index, (v, i) => assetCost(v, i))),
      ]),
    ];
  });
}

const categoryTotal = (category: AssetCategory) => (v: Venture) => {
  const list = assetsByCategory(v, category);
  return list.length ? list.reduce((s, i) => s + assetCost(v, i), 0) : null;
};

function durationDays(start: string, end: string): string | null {
  const a = Date.parse(start);
  const b = Date.parse(end);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  return `${Math.round((b - a) / 86_400_000)} يوم`;
}

export const FEASIBILITY_MAP: DocMap = {
  doc: "feasibility",
  templateKey: "sme-oman-2026",
  file: "sme-oman/2026/feasibility.xlsx",
  outputName: "4-feasibility-study-official.xlsx",
  title: { ar: "نموذج دراسة الجدوى ٢٠٢٦", en: "Feasibility Study 2026" },
  cells: [
    // المستندات المطلوبة — status only, never the documents themselves.
    ...REQUIRED_DOCUMENTS.map((d) => computed(S.docs, `C${d.row}`, [`docs.${d.id}`], (v) => docStatusLabel(v, d.id))),

    // تفاصيل ملاك المشروع (one shareholder row in the template)
    computed(S.owners, "B4", ["owners.name"], (v) => {
      const name = ownerText(v, "name");
      return name ? `الفاضل / ${name}` : null;
    }),
    computed(S.owners, "C4", ["owners.nationality"], (v) => ownerText(v, "nationality")),
    computed(S.owners, "D4", ["owners.age"], (v) => ownerNumber(v, "age")),
    computed(S.owners, "E4", ["owners.sharePct"], (v) => ownerNumber(v, "sharePct")),
    computed(S.owners, "D6", ["owners.birthYear"], (v) => ownerNumber(v, "birthYear")),
    computed(S.owners, "D7", ["owners.currentAddress"], (v) => ownerText(v, "currentAddress")),
    computed(S.owners, "D8", ["owners.permanentAddress"], (v) => ownerText(v, "permanentAddress")),
    computed(S.owners, "D10", ["owners.qualification"], (v) => ownerText(v, "qualification")),
    computed(S.owners, "D11", ["owners.career", "owners.skills"], (v) => {
      const career = ownerText(v, "career");
      const skills = ownerText(v, "skills");
      return orNull([career && `السيرة المهنية: ${career}`, skills && `المهارات والخبرات: ${skills}`].filter(Boolean).join("\n"));
    }),

    // تفاصيل المشروع
    field(S.project, "C4", "profile.tradeName"),
    labelled(S.project, "B5", "فكرة المشروع:", "profile.idea"),
    field(S.project, "C6", "profile.productDescription"),
    field(S.project, "C7", "profile.location"),
    field(S.project, "C8", "profile.targetCustomers"),
    field(S.project, "C9", "market.nationalValue"),
    field(S.project, "C10", "profile.rawMaterialsType"),
    field(S.project, "C11", "profile.technology"),
    field(S.project, "C12", "profile.laborSkills"),
    computed(S.project, "C13", ["profile.status"], (v) => ({ new: "تأسيس", existing: "توسعة" })[text(v, "profile.status")] ?? null),
    field(S.project, "C14", "profile.requestedLoan", "number"),
    ...[17, 19, 21, 23, 25].map((row, i) => computed(S.project, `B${row}`, ["market.vision2040"], (v) => textList(v, "market.vision2040")[i] ?? null)),

    // بيانات المتقدم للقرض
    field(S.applicant, "C2", "profile.financingProgramme"),
    ...([
      [5, "legal.activity"], [6, "legal.crName"], [7, "legal.crNumber"], [8, "legal.crDate"], [9, "legal.startDate"],
      [11, "legal.registeredActivities"], [12, "legal.legalForm"], [13, "legal.address"], [14, "legal.email"], [15, "legal.phone"],
    ] as const).map(([row, key]) => field(S.applicant, `C${row}`, key)),
    field(S.applicant, "C10", "legal.paidCapital", "number"),

    // التراخيص (6 rows)
    ...rowsFrom(5, 6).flatMap((row, i) => [
      listCell(S.licences, `C${row}`, "licences", i, "name"),
      listCell(S.licences, `D${row}`, "licences", i, "authority"),
      listCell(S.licences, `E${row}`, "licences", i, "cost", "number"),
      listCell(S.licences, `F${row}`, "licences", i, "requirements"),
    ]),

    // تحليل السوق — answers in C, sources in G.
    ...([[5, "market.demand"], [6, "market.imports"], [7, "market.supply"], [8, "market.importPriceComparison"]] as const).flatMap(([row, key]) => [
      field(S.market, `C${row}`, key),
      computed(S.market, `G${row}`, [key], (v) => sourcesText(v, key)),
    ]),
    field(S.market, "C9", "market.customerNature"),
    computed(S.market, "C10", ["market.pricingStrategy"], (v) => PRICING_LABELS[text(v, "market.pricingStrategy")] ?? null),

    // تحليل المنافسين (7 rows, one strategy cell)
    ...rowsFrom(6, 7).flatMap((row, i) => [
      listCell(S.competitors, `B${row}`, "competitors", i, "name"),
      listCell(S.competitors, `C${row}`, "competitors", i, "branches", "number"),
      listCell(S.competitors, `D${row}`, "competitors", i, "location"),
      listCell(S.competitors, `E${row}`, "competitors", i, "strengths"),
      listCell(S.competitors, `F${row}`, "competitors", i, "weaknesses"),
    ]),
    field(S.competitors, "G6", "competition.strategy"),

    // منتجات المشروع (10 rows) — F is MAX annual capacity, computed by code.
    ...rowsFrom(7, 10).flatMap((row, i) => [
      listCell(S.products, `B${row}`, "products", i, "name"),
      listCell(S.products, `C${row}`, "products", i, "advantage"),
      listCell(S.products, `D${row}`, "products", i, "description"),
      computed(S.products, `E${row}`, ["products.capacityMethod", "products.unitsPerPeriod", "products.periodsPerYear"], (v) => {
        const item = items(v, "products")[i];
        return item ? orNull(capacityNote(v, item)) : null;
      }),
      computed(S.products, `F${row}`, ["products.unitsPerPeriod", "products.periodsPerYear", "products.maxAnnualCapacity"], (v) => {
        const item = items(v, "products")[i];
        if (!item) return null;
        const capacity = productCapacity(v, item);
        return capacity > 0 ? capacity : null;
      }),
    ]),

    // الخطة التسويقية (4P)
    field(S.marketing, "C4", "profile.productDescription"),
    field(S.marketing, "C5", "brand.advantage"),
    field(S.marketing, "C6", "marketing.quality"),
    field(S.marketing, "C7", "marketing.packaging"),
    field(S.marketing, "C8", "profile.tradeName"),
    field(S.marketing, "C10", "canvas.channels", "list"),
    field(S.marketing, "C12", "marketing.competitorPrice"),
    computed(S.marketing, "C13", ["products.price"], (v) => orNull(items(v, "products")
      .filter((i) => itemText(v, "products", i, "name"))
      .map((i) => `${itemText(v, "products", i, "name")}: ${formatOmr(num(v, "products.price", i.id))}`).join("\n"))),
    field(S.marketing, "C14", "marketing.paymentTerms"),
    field(S.marketing, "C16", "marketing.promotion"),

    // SWOT (9 per quadrant)
    ...rowsFrom(4, 9).flatMap((row, i) => [
      computed(S.swot, `C${row}`, ["swot.strengths"], (v) => textList(v, "swot.strengths")[i] ?? null),
      computed(S.swot, `I${row}`, ["swot.weaknesses"], (v) => textList(v, "swot.weaknesses")[i] ?? null),
    ]),
    ...rowsFrom(15, 9).flatMap((row, i) => [
      computed(S.swot, `C${row}`, ["swot.opportunities"], (v) => textList(v, "swot.opportunities")[i] ?? null),
      computed(S.swot, `I${row}`, ["swot.threats"], (v) => textList(v, "swot.threats")[i] ?? null),
    ]),
    field(S.swot, "B26", "swot.mitigation"),

    // الإيرادات — quantity is linked by formula to capacity; only the price is input.
    ...rowsFrom(4, 10).map((row, i) => listCell(S.revenue, `C${row}`, "products", i, "price", "number")),

    // الأصول — category costs (E4:E9) and supplier quotes (N:R).
    computed(S.assets, "E4", ["assets.cost", "assets.category", "assets.quantity", "assets.unitPrice"], categoryTotal("construction")),
    computed(S.assets, "E5", ["assets.cost"], categoryTotal("equipment")),
    computed(S.assets, "E6", ["assets.cost"], categoryTotal("furniture")),
    computed(S.assets, "E7", ["assets.cost"], categoryTotal("vehicles")),
    field(S.assets, "E8", "assets.buildingPurchase", "number"),
    field(S.assets, "E9", "assets.contingency", "number"),
    ...quoteCells(),

    // المواد الخام (12 rows)
    ...rowsFrom(4, 12).flatMap((row, i) => [
      listCell(S.materials, `B${row}`, "materials", i, "name"),
      listCell(S.materials, `C${row}`, "materials", i, "supplier"),
      listCell(S.materials, `D${row}`, "materials", i, "unitsPerMonth", "number"),
      listCell(S.materials, `E${row}`, "materials", i, "unitPrice", "number"),
    ]),

    // الموارد البشرية — admin rows 5-8, technical rows 11-15.
    ...staffRows("admin", 5, 4),
    ...staffRows("technical", 11, 5),

    // الايجارات
    field(S.rents, "C5", "rent.locationDetails"),
    field(S.rents, "C6", "rent.factory", "number"),
    field(S.rents, "C7", "rent.workshop", "number"),
    field(S.rents, "C8", "rent.showroom", "number"),
    ...rowsFrom(14, 3).flatMap((row, i) => [
      listCell(S.rents, `B${row}`, "equipmentRentals", i, "name"),
      listCell(S.rents, `C${row}`, "equipmentRentals", i, "price", "number"),
      listCell(S.rents, `G${row}`, "equipmentRentals", i, "timesPerYear", "number"),
    ]),

    // التأمينات
    computed(S.insurance, "D5", ["insurance.expatCost"], (v) => (num(v, "insurance.expatCost") > 0 ? "سنة" : null)),
    field(S.insurance, "E5", "insurance.expatCount", "number"),
    field(S.insurance, "F5", "insurance.expatCost", "number"),
    computed(S.insurance, "D6", ["insurance.omaniCost"], (v) => (num(v, "insurance.omaniCost") > 0 ? "سنة" : null)),
    field(S.insurance, "E6", "insurance.omaniCount", "number"),
    field(S.insurance, "F6", "insurance.omaniCost", "number"),

    // رأس المال العامل — directly-entered annual lines.
    field(S.workingCapital, "G8", "opex.admin", "number"),
    field(S.workingCapital, "G9", "opex.utilities", "number"),
    field(S.workingCapital, "G10", "opex.marketing", "number"),

    // مصاريف ما قبل التشغيل (G4 is a formula from licences)
    field(S.preOpening, "G5", "preOpening.consulting", "number"),
    field(S.preOpening, "G6", "preOpening.design", "number"),
    field(S.preOpening, "G7", "preOpening.permits", "number"),
    field(S.preOpening, "G8", "preOpening.misc", "number"),

    // مراحل الخطة التنفيذ (10 rows)
    ...rowsFrom(6, 10).flatMap((row, i) => [
      listCell(S.timeline, `B${row}`, "timeline", i, "task"),
      listCell(S.timeline, `C${row}`, "timeline", i, "start"),
      listCell(S.timeline, `D${row}`, "timeline", i, "end"),
      computed(S.timeline, `E${row}`, ["timeline.start", "timeline.end"], (v) => {
        const item = items(v, "timeline")[i];
        return item ? durationDays(itemText(v, "timeline", item, "start"), itemText(v, "timeline", item, "end")) : null;
      }),
    ]),

    // قائمة الدخل — utilisation ramp and loan terms (template defaults unless the founder changes them).
    ...["D", "E", "F", "G", "H", "I", "J", "K", "L", "M"].map((col, i) =>
      computed(S.income, `${col}3`, [`funding.ramp.y${i + 1}`], (v) => numberOrNull(v, `funding.ramp.y${i + 1}`))),
    computed(S.income, "R3", ["funding.rate"], (v) => numberOrNull(v, "funding.rate")),
    computed(S.income, "R4", ["funding.graceYears"], (v) => numberOrNull(v, "funding.graceYears")),
    computed(S.income, "R5", ["funding.instalments"], (v) => numberOrNull(v, "funding.instalments")),
  ],
  templateDefaults: [
    { sheet: S.assets, cells: ["F4", "F5", "F6", "F7", "F8", "F9", "K4", "K5", "K6", "K7", "D18", "D19", "D20", "D21", "D26", "D27", "D28", "D29"], reason: "Depreciation, maintenance and insurance rates are the Authority's defaults." },
    { sheet: S.income, cells: ["R8", "R9", "R10", "R11", "R12", "R16", "R17", "R18", "R19"], reason: "Year-1 loan cells are hard-coded zeros in the template (grace year)." },
  ],
  capacity: [
    { list: "products", max: 10 }, { list: "materials", max: 12 }, { list: "licences", max: 6 },
    { list: "competitors", max: 7 }, { list: "equipmentRentals", max: 3 }, { list: "timeline", max: 10 }, { list: "owners", max: 1 },
  ],
};
