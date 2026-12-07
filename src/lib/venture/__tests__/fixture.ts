import { emptyVenture } from "../access";
import { addItem, recordAnswer, setDocStatus } from "../mutations";
import type { Venture } from "../types";

const NOW = "2026-12-01T00:00:00.000Z";

export function answer(v: Venture, key: string, value: unknown, itemId?: string): Venture {
  return recordAnswer(v, { key, itemId }, value, { channel: "founder", now: NOW });
}

export function addWith(v: Venture, list: string, fields: Record<string, unknown>): { venture: Venture; id: string } {
  const added = addItem(v, list);
  let next = added.venture;
  for (const [name, value] of Object.entries(fields)) next = answer(next, `${list}.${name}`, value, added.itemId);
  return { venture: next, id: added.itemId };
}

/** A small manufacturing business with every money input filled. */
export function sampleVenture(): Venture {
  let v = emptyVenture(NOW);
  const scalars: Record<string, unknown> = {
    "profile.tradeName": "مخبز الوادي",
    "profile.idea": "مخبز يوفر خبزًا عُمانيًا طازجًا للمقاهي والفنادق في مسقط قبل السابعة صباحًا.",
    "profile.businessType": "manufacturing",
    "profile.status": "new",
    "profile.productDescription": "خبز رخال وخبز عربي طازج يومي",
    "profile.location": "بوشر، مسقط",
    "profile.preparedBy": "سالم",
    "profile.targetCustomers": "المقاهي والفنادق الصغيرة في مسقط",
    "profile.requestedLoan": 40000,
    "customers.segments": ["المقاهي", "الفنادق الصغيرة"],
    "customers.jobs": ["تقديم إفطار طازج"],
    "customers.pains": ["الخبز يصل متأخرًا"],
    "customers.gains": ["خبز ساخن قبل الافتتاح"],
    "valueProp.productsServices": ["خبز رخال", "خبز عربي"],
    "valueProp.painRelievers": ["توصيل قبل ٧ صباحًا"],
    "valueProp.gainCreators": ["طلب عبر واتساب"],
    "valueProp.statement": "نوصل خبزًا عمانيًا طازجًا قبل الافتتاح.",
    "valueProp.alternatives": ["مخابز السوبرماركت"],
    "canvas.channels": ["توصيل مباشر", "إنستغرام"],
    "canvas.relationships": ["اشتراك أسبوعي"],
    "canvas.activities": ["الخبز", "التوصيل"],
    "canvas.resources": ["فرن", "سيارة توصيل"],
    "canvas.partners": ["مورد الطحين"],
    "market.pricingStrategy": "cost_based",
    "swot.strengths": ["جودة", "سرعة"],
    "environment.political": "دعم حكومي للمؤسسات الصغيرة",
    "rent.workshop": 400,
    "insurance.expatCost": 300,
    "insurance.omaniCost": 1200,
    "assets.contingency": 1000,
    "opex.admin": 1200,
    "opex.utilities": 2400,
    "opex.marketing": 1800,
    "preOpening.consulting": 500,
    "preOpening.design": 300,
    "preOpening.permits": 200,
    "preOpening.misc": 250,
    "funding.equity": 10000,
  };
  for (const [key, value] of Object.entries(scalars)) v = answer(v, key, value);
  v = addWith(v, "owners", { name: "سالم الحارثي", nationality: "عماني", age: 31, sharePct: 1, career: "خباز ٨ سنوات", qualification: "دبلوم", skills: "إدارة مخبز" }).venture;
  v = addWith(v, "products", { name: "خبز رخال", description: "رخال تقليدي", capacityMethod: "per_day", unitsPerPeriod: 500, periodsPerYear: 300, price: 0.1 }).venture;
  v = addWith(v, "products", { name: "خبز عربي", description: "كيس ٦ أرغفة", capacityMethod: "direct", maxAnnualCapacity: 60000, price: 0.3 }).venture;
  v = addWith(v, "competitors", { name: "مخبز المدينة", location: "الخوير", advantage: "اسم معروف", products: "خبز", strengths: "فروع كثيرة", weaknesses: "توصيل بطيء" }).venture;
  v = addWith(v, "licences", { name: "ترخيص بلدي", authority: "بلدية مسقط", cost: 150 }).venture;
  v = addWith(v, "assets", { category: "equipment", description: "فرن صناعي", cost: 18000 }).venture;
  v = addWith(v, "assets", { category: "construction", description: "تجهيز المحل", quantity: 80, unitPrice: 50 }).venture;
  v = addWith(v, "assets", { category: "furniture", description: "رفوف وطاولات", cost: 2000 }).venture;
  v = addWith(v, "assets", { category: "vehicles", description: "سيارة توصيل", cost: 7000 }).venture;
  v = addWith(v, "assetQuotes", { category: "equipment", chosenAmount: 18000, chosenSupplier: "شركة أ", competingAmount: 19500, competingSupplier: "شركة ب" }).venture;
  v = addWith(v, "materials", { name: "طحين", supplier: "مطاحن عمان", unitsPerMonth: 40, unitPrice: 12 }).venture;
  v = addWith(v, "materials", { name: "خميرة", unitsPerMonth: 20, unitPrice: 3 }).venture;
  v = addWith(v, "staff", { group: "admin", role: "مدير", nationality: "omani", count: 1, monthlySalary: 600 }).venture;
  v = addWith(v, "staff", { group: "technical", role: "خباز", nationality: "expat", count: 2, monthlySalary: 250 }).venture;
  v = addWith(v, "staff", { group: "technical", role: "سائق", nationality: "omani", count: 1, monthlySalary: 350 }).venture;
  v = addWith(v, "equipmentRentals", { name: "مولد", price: 100, timesPerYear: 2 }).venture;
  v = addWith(v, "timeline", { task: "تجهيز المحل", start: "2027-01-01", end: "2027-02-15" }).venture;
  v = setDocStatus(v, "cv", "ready");
  return v;
}
