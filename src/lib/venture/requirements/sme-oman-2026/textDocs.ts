/**
 * Cell maps for the three text documents (verified against the 2026 files in
 * templates/sme-oman/2026). Merged blocks are addressed by their top-left cell.
 */
import { items, itemText, text, textList } from "../../access";
import { costStructureLines, feasibilityInputs, formatOmr, joinLines, PRICING_LABELS, revenueStreamLines } from "../../derive";
import type { Venture } from "../../types";
import { computed, field, labelled, listCell, orNull } from "../helpers";
import type { CellSpec, DocMap } from "../types";

// ---------------------------------------------------------------------------
// Business Model Canvas — sheet "دليل المستخدم  (2)" (two spaces), canvas from row 74.
// ---------------------------------------------------------------------------
const BMC_SHEET = "دليل المستخدم  (2)";

export const BMC_MAP: DocMap = {
  doc: "bmc",
  templateKey: "sme-oman-2026",
  file: "sme-oman/2026/bmc.xlsx",
  outputName: "1-business-model-canvas.xlsx",
  title: { ar: "مخطط نموذج العمل التجاري", en: "Business Model Canvas" },
  cells: [
    field(BMC_SHEET, "V74", "profile.version"),
    field(BMC_SHEET, "A81", "customers.segments", "list"),
    field(BMC_SHEET, "E81", "canvas.relationships", "list"),
    field(BMC_SHEET, "E101", "canvas.channels", "list"),
    computed(BMC_SHEET, "I81", ["valueProp.statement", "valueProp.productsServices"], (v) => {
      const statement = text(v, "valueProp.statement");
      const offers = joinLines(textList(v, "valueProp.productsServices"));
      return orNull([statement, offers].filter(Boolean).join("\n\n"));
    }),
    field(BMC_SHEET, "M81", "canvas.activities", "list"),
    field(BMC_SHEET, "M101", "canvas.resources", "list"),
    field(BMC_SHEET, "Q81", "canvas.partners", "list"),
    computed(BMC_SHEET, "A121", ["list:products", "market.pricingStrategy", "marketing.paymentTerms"], (v) => orNull(joinLines(revenueStreamLines(v)))),
    computed(BMC_SHEET, "K121", ["list:staff", "list:materials", "list:assets", "rent.factory", "opex.marketing"], (v) => orNull(joinLines(costStructureLines(v)))),
  ],
  templateDefaults: [],
  capacity: [],
};

// ---------------------------------------------------------------------------
// Competitive Value Matrix — sheet "نموذج مصفوفة القيمة التنافسية " (trailing space).
// ---------------------------------------------------------------------------
const VM_SHEET = "نموذج مصفوفة القيمة التنافسية ";

export const VALUE_MATRIX_MAP: DocMap = {
  doc: "valueMatrix",
  templateKey: "sme-oman-2026",
  file: "sme-oman/2026/value-matrix.xlsx",
  outputName: "2-value-matrix.xlsx",
  title: { ar: "مصفوفة القيمة التنافسية", en: "Competitive Value Matrix" },
  cells: [
    field(VM_SHEET, "F1", "profile.tradeName"),
    labelled(VM_SHEET, "J9", "النسخة:", "profile.version"),
    field(VM_SHEET, "B18", "valueProp.gainCreators", "list"),
    field(VM_SHEET, "F18", "valueProp.productsServices", "list"),
    field(VM_SHEET, "N18", "customers.gains", "list"),
    field(VM_SHEET, "R18", "customers.jobs", "list"),
    field(VM_SHEET, "B38", "valueProp.painRelievers", "list"),
    field(VM_SHEET, "N38", "customers.pains", "list"),
    field(VM_SHEET, "F60", "profile.tradeName"),
    field(VM_SHEET, "B62", "valueProp.companyDescription"),
    field(VM_SHEET, "N62", "valueProp.alternatives", "list"),
    field(VM_SHEET, "F65", "valueProp.statement"),
    field(VM_SHEET, "F70", "customers.idealCustomer"),
  ],
  templateDefaults: [],
  capacity: [],
};

// ---------------------------------------------------------------------------
// Competitor Analysis — sheet "نموذج تحليل المنافسين".
// ---------------------------------------------------------------------------
const CA_SHEET = "نموذج تحليل المنافسين";
const COMPETITOR_ROWS: [number, string][] = [
  [12, "name"], [13, "advantage"], [14, "targetMarket"], [15, "reach"], [16, "products"], [17, "pricing"],
  [18, "socialMedia"], [19, "strengths"], [20, "weaknesses"], [21, "opportunities"], [22, "threats"],
];

function brandPricing(v: Venture): string | null {
  const products = feasibilityInputs(v).products.filter((p) => p.name);
  const lines = products.map((p) => `${p.name}: ${formatOmr(p.price)}`);
  const strategy = text(v, "market.pricingStrategy");
  if (strategy) lines.push(PRICING_LABELS[strategy] ?? strategy);
  return orNull(lines.join("\n"));
}

const brandColumn: CellSpec[] = [
  field(CA_SHEET, "C12", "profile.tradeName"),
  field(CA_SHEET, "C13", "brand.advantage"),
  field(CA_SHEET, "C14", "profile.targetCustomers"),
  field(CA_SHEET, "C15", "canvas.channels", "list"),
  computed(CA_SHEET, "C16", ["list:products"], (v) => orNull(joinLines(items(v, "products").map((i) => itemText(v, "products", i, "name"))))),
  computed(CA_SHEET, "C17", ["products.price", "market.pricingStrategy"], brandPricing),
  field(CA_SHEET, "C18", "brand.socialMedia"),
  field(CA_SHEET, "C19", "swot.strengths", "list"),
  field(CA_SHEET, "C20", "swot.weaknesses", "list"),
  field(CA_SHEET, "C21", "swot.opportunities", "list"),
  field(CA_SHEET, "C22", "swot.threats", "list"),
];

const competitorColumns: CellSpec[] = ["D", "E", "F", "G"].flatMap((col, index) =>
  COMPETITOR_ROWS.map(([row, name]) => listCell(CA_SHEET, `${col}${row}`, "competitors", index, name)));

const beatColumn: CellSpec[] = [
  field(CA_SHEET, "H13", "beat.advantage"),
  field(CA_SHEET, "H14", "beat.targetMarket"),
  field(CA_SHEET, "H15", "beat.reach"),
  field(CA_SHEET, "H16", "beat.products"),
  field(CA_SHEET, "H17", "beat.pricing"),
  field(CA_SHEET, "H18", "beat.socialMedia"),
  field(CA_SHEET, "H19", "beat.swot"),
];

export const COMPETITORS_MAP: DocMap = {
  doc: "competitors",
  templateKey: "sme-oman-2026",
  file: "sme-oman/2026/competitors.xlsx",
  outputName: "3-competitor-analysis.xlsx",
  title: { ar: "نموذج تحليل المنافسين", en: "Competitor Analysis" },
  cells: [
    field(CA_SHEET, "C1", "profile.tradeName"),
    labelled(CA_SHEET, "D9", "من إعداد:", "profile.preparedBy"),
    computed(CA_SHEET, "E9", [], (_v, ctx) => `التاريخ: ${ctx.date}`),
    labelled(CA_SHEET, "G9", "الاصدار:", "profile.version"),
    ...brandColumn,
    ...competitorColumns,
    ...beatColumn,
    field(CA_SHEET, "C23", "environment.political"),
    field(CA_SHEET, "C24", "environment.economic"),
    field(CA_SHEET, "C25", "environment.social"),
    field(CA_SHEET, "C26", "environment.technological"),
  ],
  templateDefaults: [
    { sheet: CA_SHEET, cells: ["H12", "H20", "H21", "H22"], reason: "The beat-plan for SWOT is written once in H19; H12 is the name row." },
  ],
  capacity: [{ list: "competitors", max: 4 }],
};
