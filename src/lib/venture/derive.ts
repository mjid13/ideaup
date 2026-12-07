/**
 * Code-derived inputs ("code does math"): turns founder answers into the
 * numbers the feasibility template expects. Shared by the calc engine and the
 * exporter so both always see the same inputs.
 */
import { items, itemNum, itemText, num, text } from "./access";
import type { Venture, VentureListItem } from "./types";

export type AssetCategory = "construction" | "equipment" | "furniture" | "vehicles";
export const ASSET_CATEGORIES: AssetCategory[] = ["construction", "equipment", "furniture", "vehicles"];

export interface ProductInput { id: string; name: string; advantage: string; description: string; capacityNote: string; capacity: number; price: number }
export interface StaffInput { id: string; role: string; nationality: string; count: number; salary: number }
export interface MaterialInput { id: string; name: string; supplier: string; unitsPerMonth: number; unitPrice: number }

export interface FeasibilityInputs {
  products: ProductInput[];
  assets: Record<AssetCategory | "building" | "contingency", number>;
  depreciationRates: Record<AssetCategory | "building" | "contingency", number>;
  maintenanceRates: Record<AssetCategory, number>;
  insuranceRates: Record<AssetCategory, number>;
  materials: MaterialInput[];
  adminStaff: StaffInput[];
  technicalStaff: StaffInput[];
  rents: { factory: number; workshop: number; showroom: number };
  equipmentRentals: { id: string; name: string; price: number; timesPerYear: number }[];
  labourInsurance: { expat: number; omani: number };
  opex: { admin: number; utilities: number; marketing: number };
  licences: { id: string; name: string; authority: string; cost: number; requirements: string }[];
  preOpening: { consulting: number; design: number; permits: number; misc: number };
  ramp: number[];
  loan: { rate: number; instalments: number; graceYears: number };
  /** Only used by the corrected model: the official template finances 100% by loan. */
  equity: number;
  requestedLoan: number;
}

/** Template defaults (feasibility-2026, sheet الأصول F4:F9, D18:D21, D26:D29). */
export const TEMPLATE_RATES = {
  depreciation: { construction: 0.05, equipment: 0.1, furniture: 0.1, vehicles: 0.1, building: 0.05, contingency: 1 },
  maintenance: { construction: 0.03, equipment: 0.02, furniture: 0.02, vehicles: 0.05 },
  insurance: { construction: 0.005, equipment: 0.005, furniture: 0.01, vehicles: 0.02 },
} as const;

export const TEMPLATE_LIMITS = {
  products: 10, materials: 12, adminStaff: 4, technicalStaff: 5, equipmentRentals: 3, licences: 6,
  competitorsMatrix: 4, competitorsFeasibility: 7, timeline: 10, swot: 9, assetDetails: 8, owners: 1,
} as const;

export function productCapacity(v: Venture, item: VentureListItem): number {
  const method = itemText(v, "products", item, "capacityMethod");
  if (method === "direct" || !method) return itemNum(v, "products", item, "maxAnnualCapacity");
  return itemNum(v, "products", item, "unitsPerPeriod") * itemNum(v, "products", item, "periodsPerYear");
}

export function capacityNote(v: Venture, item: VentureListItem): string {
  const method = itemText(v, "products", item, "capacityMethod");
  const units = itemNum(v, "products", item, "unitsPerPeriod");
  const periods = itemNum(v, "products", item, "periodsPerYear");
  const unitLabel = { per_day: "يوميًا × أيام العمل في السنة", per_month: "شهريًا × أشهر العمل", per_batch: "لكل دفعة × عدد الدفعات في السنة" }[method as "per_day"];
  if (!unitLabel) return "";
  return `${units} ${unitLabel} (${periods}) = ${units * periods}`;
}

export function assetCost(v: Venture, item: VentureListItem): number {
  const cost = itemNum(v, "assets", item, "cost");
  if (cost > 0) return cost;
  return itemNum(v, "assets", item, "quantity") * itemNum(v, "assets", item, "unitPrice");
}

export function assetsByCategory(v: Venture, category: AssetCategory): VentureListItem[] {
  return items(v, "assets").filter((i) => itemText(v, "assets", i, "category") === category);
}

function staff(v: Venture, group: "admin" | "technical"): StaffInput[] {
  return items(v, "staff")
    .filter((i) => itemText(v, "staff", i, "group") === group)
    .map((i) => ({
      id: i.id,
      role: itemText(v, "staff", i, "role"),
      nationality: itemText(v, "staff", i, "nationality"),
      count: itemNum(v, "staff", i, "count"),
      salary: itemNum(v, "staff", i, "monthlySalary"),
    }));
}

export function feasibilityInputs(v: Venture): FeasibilityInputs {
  const assetTotal = (c: AssetCategory) => assetsByCategory(v, c).reduce((s, i) => s + assetCost(v, i), 0);
  return {
    products: items(v, "products").slice(0, TEMPLATE_LIMITS.products).map((i) => ({
      id: i.id,
      name: itemText(v, "products", i, "name"),
      advantage: itemText(v, "products", i, "advantage"),
      description: itemText(v, "products", i, "description"),
      capacityNote: capacityNote(v, i),
      capacity: productCapacity(v, i),
      price: itemNum(v, "products", i, "price"),
    })),
    assets: {
      construction: assetTotal("construction"),
      equipment: assetTotal("equipment"),
      furniture: assetTotal("furniture"),
      vehicles: assetTotal("vehicles"),
      building: num(v, "assets.buildingPurchase"),
      contingency: num(v, "assets.contingency"),
    },
    depreciationRates: { ...TEMPLATE_RATES.depreciation },
    maintenanceRates: { ...TEMPLATE_RATES.maintenance },
    insuranceRates: { ...TEMPLATE_RATES.insurance },
    materials: items(v, "materials").slice(0, TEMPLATE_LIMITS.materials).map((i) => ({
      id: i.id,
      name: itemText(v, "materials", i, "name"),
      supplier: itemText(v, "materials", i, "supplier"),
      unitsPerMonth: itemNum(v, "materials", i, "unitsPerMonth"),
      unitPrice: itemNum(v, "materials", i, "unitPrice"),
    })),
    adminStaff: staff(v, "admin").slice(0, TEMPLATE_LIMITS.adminStaff),
    technicalStaff: staff(v, "technical").slice(0, TEMPLATE_LIMITS.technicalStaff),
    rents: { factory: num(v, "rent.factory"), workshop: num(v, "rent.workshop"), showroom: num(v, "rent.showroom") },
    equipmentRentals: items(v, "equipmentRentals").slice(0, TEMPLATE_LIMITS.equipmentRentals).map((i) => ({
      id: i.id,
      name: itemText(v, "equipmentRentals", i, "name"),
      price: itemNum(v, "equipmentRentals", i, "price"),
      timesPerYear: itemNum(v, "equipmentRentals", i, "timesPerYear"),
    })),
    labourInsurance: { expat: num(v, "insurance.expatCost"), omani: num(v, "insurance.omaniCost") },
    opex: { admin: num(v, "opex.admin"), utilities: num(v, "opex.utilities"), marketing: num(v, "opex.marketing") },
    licences: items(v, "licences").slice(0, TEMPLATE_LIMITS.licences).map((i) => ({
      id: i.id,
      name: itemText(v, "licences", i, "name"),
      authority: itemText(v, "licences", i, "authority"),
      cost: itemNum(v, "licences", i, "cost"),
      requirements: itemText(v, "licences", i, "requirements"),
    })),
    preOpening: {
      consulting: num(v, "preOpening.consulting"), design: num(v, "preOpening.design"),
      permits: num(v, "preOpening.permits"), misc: num(v, "preOpening.misc"),
    },
    ramp: Array.from({ length: 10 }, (_, i) => num(v, `funding.ramp.y${i + 1}`)),
    loan: { rate: num(v, "funding.rate"), instalments: num(v, "funding.instalments"), graceYears: num(v, "funding.graceYears") },
    equity: num(v, "funding.equity"),
    requestedLoan: num(v, "profile.requestedLoan"),
  };
}

/** Lines for the BMC cost-structure block, derived from the money data. */
export function costStructureLines(v: Venture): string[] {
  const i = feasibilityInputs(v);
  const lines: [string, number][] = [
    ["الرواتب والأجور (سنويًا)", 12 * [...i.adminStaff, ...i.technicalStaff].reduce((s, x) => s + x.count * x.salary, 0)],
    ["المواد الخام (سنويًا)", 12 * i.materials.reduce((s, m) => s + m.unitsPerMonth * m.unitPrice, 0)],
    ["الإيجارات (سنويًا)", 12 * (i.rents.factory + i.rents.workshop + i.rents.showroom)],
    ["التسويق (سنويًا)", i.opex.marketing],
    ["المصاريف الإدارية والمنافع (سنويًا)", i.opex.admin + i.opex.utilities],
    ["الأصول الثابتة (مرة واحدة)", i.assets.construction + i.assets.equipment + i.assets.furniture + i.assets.vehicles],
  ];
  return lines.filter(([, n]) => n > 0).map(([label, n]) => `${label}: ${formatOmr(n)}`);
}

/** Lines for the BMC revenue-streams block: one per product. */
export function revenueStreamLines(v: Venture): string[] {
  const strategy = text(v, "market.pricingStrategy");
  const products = feasibilityInputs(v).products.filter((p) => p.name);
  const lines = products.map((p) => `${p.name}: ${formatOmr(p.price)} للوحدة`);
  const payment = text(v, "marketing.paymentTerms");
  if (payment) lines.push(`طريقة الدفع: ${payment}`);
  if (strategy) lines.push(`التسعير: ${PRICING_LABELS[strategy] ?? strategy}`);
  return lines;
}

export const PRICING_LABELS: Record<string, string> = {
  cost_based: "على اساس التكلفة (الرجوع للدليل الارشادي)",
  competitor_based: "تسعير على اساس اسعار المنافسين",
  global_price: "على التسعيرة العالمية",
};

export function formatOmr(n: number): string {
  return `${n.toLocaleString("en-US", { maximumFractionDigits: 3 })} ر.ع`;
}

export function joinLines(values: string[]): string {
  return values.filter((s) => s.trim()).map((s) => `• ${s.trim()}`).join("\n");
}

