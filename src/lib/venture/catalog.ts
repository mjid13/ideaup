/**
 * Field catalog: every fact the coach can ask for, phrased in the founder's
 * language. Keys are template-independent; ./requirements maps them to cells.
 *
 * List-item fields carry `list`. Their storage key is the part after the list
 * prefix: "products.price" is stored as `lists.products[i].fields.price`.
 */
import type { BusinessType, StageId, Venture, VentureStatus } from "./types";

export type FieldKind =
  | "text" | "longtext" | "list" | "number" | "integer" | "money" | "percent"
  | "enum" | "date" | "email" | "phone";

export interface Localized { ar: string; en: string }

export interface HelpContent {
  /** Level 1: a nudge that points at what to think about. */
  hint: Localized;
  /** Level 2: the concept behind the question (from the template glossaries). */
  concept: Localized;
  /** Level 3: a worked example from a DIFFERENT industry. */
  example: Localized;
  /** Level 4: 3-4 generic options to react to, never the founder's answer. */
  options: Localized[];
}

export interface FieldDef {
  key: string;
  kind: FieldKind;
  stage: StageId;
  question: Localized;
  /** Set for list-item fields. */
  list?: string;
  enumValues?: readonly string[];
  /** Financial number: the assistant may never supply it (only the founder). */
  financial?: boolean;
  /** AI research may propose a sourced value (still needs founder confirmation). */
  factAllowed?: boolean;
  evidence?: "source_required" | "two_quotes" | "none";
  optional?: boolean;
  appliesWhen?: (ctx: ApplyContext) => boolean;
  /** Value used when nothing has been entered (template defaults). */
  defaultValue?: number | string;
  maxItems?: number;
  help?: HelpContent;
}

export interface ListDef {
  key: string;
  stage: StageId;
  question: Localized;
  minItems: number;
  /** Largest count any official template can hold; extra items are reported, not exported. */
  maxExport: number;
  appliesWhen?: (ctx: ApplyContext) => boolean;
}

export interface ApplyContext {
  businessType?: BusinessType;
  status?: VentureStatus;
}

export function applyContext(v: Venture): ApplyContext {
  const type = v.fields["profile.businessType"]?.value;
  const status = v.fields["profile.status"]?.value;
  return {
    businessType: typeof type === "string" ? type as BusinessType : undefined,
    status: typeof status === "string" ? status as VentureStatus : undefined,
  };
}

const physical = (c: ApplyContext) => c.businessType !== "digital";
const makesGoods = (c: ApplyContext) => c.businessType === "manufacturing" || c.businessType === "trade" || c.businessType === undefined;
const existing = (c: ApplyContext) => c.status === "existing";

const L = (ar: string, en: string): Localized => ({ ar, en });

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

export const LISTS: ListDef[] = [
  { key: "owners", stage: "idea", minItems: 1, maxExport: 1,
    question: L("من هم ملاك المشروع؟ أضف كل شريك.", "Who owns the business? Add each owner.") },
  { key: "products", stage: "operations", minItems: 1, maxExport: 10,
    question: L("ما المنتجات أو الخدمات التي ستبيعها؟ أضف كل واحدة على حدة.", "What products or services will you sell? Add each one separately.") },
  { key: "competitors", stage: "market", minItems: 1, maxExport: 4,
    question: L("من يخدم زبائنك اليوم؟ أضف أقرب المنافسين.", "Who serves your customers today? Add your closest competitors.") },
  { key: "licences", stage: "operations", minItems: 0, maxExport: 6,
    question: L("ما التراخيص التي تحتاجها لتبدأ العمل؟", "Which licences do you need before you can operate?") },
  { key: "assets", stage: "operations", minItems: 0, maxExport: 29,
    question: L("ما الذي يجب أن تشتريه أو تبنيه قبل الافتتاح (معدات، أثاث، مركبات، أعمال إنشائية)؟", "What must you buy or build before opening (equipment, furniture, vehicles, fit-out)?") },
  { key: "assetQuotes", stage: "operations", minItems: 0, maxExport: 4,
    question: L("لكل فئة أصول: ما العرض الذي اخترته وما العرض المنافس؟", "For each asset category: which supplier quote did you choose, and what was the competing quote?") },
  { key: "materials", stage: "operations", minItems: 0, maxExport: 12, appliesWhen: physical,
    question: L("ما المواد أو المشتريات التي تستهلكها كل شهر؟", "What materials or stock do you use up every month?") },
  { key: "staff", stage: "operations", minItems: 0, maxExport: 9,
    question: L("من ستوظف؟ أضف كل وظيفة.", "Who will you employ? Add each role.") },
  { key: "equipmentRentals", stage: "operations", minItems: 0, maxExport: 3,
    question: L("هل ستستأجر معدات أو مركبات أو أنظمة؟", "Will you rent any equipment, vehicles or systems?") },
  { key: "timeline", stage: "money", minItems: 1, maxExport: 10,
    question: L("ما الخطوات حتى الافتتاح ومتى تبدأ وتنتهي كل خطوة؟", "What are the steps until opening, and when does each start and end?") },
];

export const LIST_BY_KEY = new Map(LISTS.map((l) => [l.key, l]));

// ---------------------------------------------------------------------------
// Help (generic per kind, overridden per field where it matters)
// ---------------------------------------------------------------------------

const GENERIC_HELP: Record<"text" | "list" | "number", HelpContent> = {
  text: {
    hint: L("اكتب بكلماتك كما تشرحها لصديق، جملة أو جملتين تكفي.", "Write it in your own words, the way you'd explain it to a friend. One or two sentences is enough."),
    concept: L("النموذج يحتاج إجابة محددة يمكن للمقيّم أن يتحقق منها.", "The form needs a specific answer an assessor can check."),
    example: L("مثال من مجال آخر: مغسلة سيارات متنقلة تكتب «نغسل السيارات في مواقف المكاتب أثناء الدوام».", "Example from another field: a mobile car wash writes \"we wash cars in office car parks during work hours\"."),
    options: [],
  },
  list: {
    hint: L("اكتب نقاطًا قصيرة، كل نقطة فكرة واحدة.", "Write short points, one idea per point."),
    concept: L("القوائم في النماذج الرسمية تُقرأ بسرعة؛ النقاط المحددة أقوى من العامة.", "Lists in the official forms are skimmed; specific points beat generic ones."),
    example: L("مثال من مجال آخر (مخبز): «خبز طازج قبل ٧ صباحًا»، «توصيل للمكاتب».", "Example from another field (a bakery): \"fresh bread before 7am\", \"delivery to offices\"."),
    options: [],
  },
  number: {
    hint: L("قدّر أنت أولاً، حتى لو كان تقديرًا تقريبيًا. يمكن تحسينه لاحقًا.", "Give your own estimate first, even a rough one. You can refine it later."),
    concept: L("الأرقام في دراسة الجدوى تُحسب منها كل القوائم المالية؛ اذكر هل هو رقم معروف أم تقدير.", "Every financial statement is computed from these numbers; say whether it is known or estimated."),
    example: L("مثال من مجال آخر: صالون حلاقة يقدّر «٣ كراسي × ١٢ زبونًا يوميًا × ٣٠٠ يوم».", "Example from another field: a barber estimates \"3 chairs × 12 customers a day × 300 days\"."),
    options: [],
  },
};

export function helpFor(def: FieldDef): HelpContent {
  if (def.help) return def.help;
  if (def.kind === "list") return GENERIC_HELP.list;
  if (["number", "integer", "money", "percent"].includes(def.kind)) return GENERIC_HELP.number;
  return GENERIC_HELP.text;
}

// ---------------------------------------------------------------------------
// Fields
// ---------------------------------------------------------------------------

const f = (key: string, kind: FieldKind, stage: StageId, ar: string, en: string, extra: Partial<FieldDef> = {}): FieldDef =>
  ({ key, kind, stage, question: L(ar, en), ...extra });

const item = (list: string, name: string, kind: FieldKind, ar: string, en: string, extra: Partial<FieldDef> = {}): FieldDef => {
  const stage = LIST_BY_KEY.get(list)!.stage;
  return { key: `${list}.${name}`, list, kind, stage, question: L(ar, en), ...extra };
};

const money = { financial: true } as const;

export const FIELDS: FieldDef[] = [
  // ---- Stage 1: idea --------------------------------------------------------
  f("profile.tradeName", "text", "idea", "ما الاسم التجاري لمشروعك؟", "What is your business's trade name?"),
  f("profile.idea", "longtext", "idea", "صف فكرة مشروعك: ماذا ستفعل ولمن؟", "Describe your idea: what will you do, and for whom?", {
    help: {
      hint: L("ابدأ بالمشكلة التي تحلها، ثم من يعاني منها.", "Start with the problem you solve, then who has it."),
      concept: L("فكرة المشروع = مشكلة حقيقية + زبون محدد + طريقتك في الحل.", "A business idea = a real problem + a specific customer + your way of solving it."),
      example: L("مثال (مجال آخر): «ورشة تصليح هواتف تأتي إلى المنزل لكبار السن الذين يصعب عليهم الخروج».", "Example (another field): \"a phone-repair service that comes to the homes of elderly people who find it hard to go out\"."),
      options: [
        L("منتج جديد لسوق موجود", "A new product for an existing market"),
        L("منتج موجود لسوق لا يخدمه أحد", "An existing product for an unserved market"),
        L("طريقة أرخص أو أسرع لخدمة معروفة", "A cheaper or faster way to deliver a known service"),
      ],
    },
  }),
  f("profile.businessType", "enum", "idea", "ما نوع نشاطك: تصنيع، خدمات، تجارة، أم رقمي؟", "What kind of business is it: manufacturing, service, trade, or digital?", {
    enumValues: ["manufacturing", "service", "trade", "digital"],
  }),
  f("profile.status", "enum", "idea", "هل هو مشروع جديد (تأسيس) أم قائم وتريد توسعته؟", "Is this a new business, or an existing one you want to expand?", {
    enumValues: ["new", "existing"],
  }),
  f("profile.productDescription", "longtext", "idea", "صف المنتج أو الخدمة كما يراها الزبون.", "Describe the product or service the way a customer would see it."),
  f("profile.location", "text", "idea", "أين سيكون موقع المشروع (الولاية والمنطقة)؟", "Where will the business be located (wilayat and area)?"),
  f("profile.preparedBy", "text", "idea", "باسم من تُعد هذه النماذج؟", "Whose name should appear as the preparer of these forms?"),
  f("profile.version", "text", "idea", "رقم إصدار النماذج", "Form version number", { optional: true, defaultValue: "1" }),
  f("profile.financingProgramme", "text", "money", "ما برنامج التمويل الذي ستتقدم له؟", "Which financing programme are you applying to?"),

  // ---- Stage 2: customer & value ------------------------------------------
  f("customers.segments", "list", "customer", "من هم زبائنك؟ اذكر كل شريحة في نقطة.", "Who are your customers? One segment per point.", {
    help: {
      hint: L("فكّر في من يدفع، ومن يستخدم، وهل هما الشخص نفسه.", "Think about who pays, who uses it, and whether they are the same person."),
      concept: L("شرائح العملاء: مجموعات من العملاء لديهم احتياجات ورغبات متشابهة.", "Customer segments: groups of customers with similar needs and wants."),
      example: L("مثال (نادي رياضي): «موظفات بين ٢٥–٤٠ سنة قرب مكان العمل»، «طلاب الجامعة».", "Example (a gym): \"working women aged 25-40 near offices\", \"university students\"."),
      options: [L("أفراد (B2C)", "Individuals (B2C)"), L("شركات (B2B)", "Businesses (B2B)"), L("جهات حكومية", "Government bodies"), L("سياح وزوار", "Tourists and visitors")],
    },
  }),
  f("profile.targetCustomers", "longtext", "customer", "صف زبونك المستهدف: من هو، أين يعيش، كم ينفق؟", "Describe your target customer: who they are, where they live, how much they spend."),
  f("customers.idealCustomer", "longtext", "customer", "لو كان لك زبون واحد مثالي، من هو؟", "If you could have one ideal customer, who would it be?"),
  f("customers.jobs", "list", "customer", "ماذا يحاول زبونك أن ينجز عندما يحتاج منتجك؟", "What is your customer trying to get done when they need what you sell?", {
    help: {
      hint: L("اكتب أفعالاً: «يريد أن…».", "Write verbs: \"they want to…\"."),
      concept: L("المهام/الوظائف: ما يحاول العميل إنجازه في عمله أو حياته (سبب الاستخدام).", "Customer jobs: what the customer is trying to get done in work or life (the reason to use)."),
      example: L("مثال (مغسلة ملابس): «يريد ملابس نظيفة دون أن يخسر عطلة نهاية الأسبوع».", "Example (a laundry): \"wants clean clothes without losing the weekend\"."),
      options: [L("مهمة وظيفية", "A functional task"), L("حاجة اجتماعية (كيف يراه الناس)", "A social need (how others see them)"), L("حاجة عاطفية (كيف يشعر)", "An emotional need (how they feel)")],
    },
  }),
  f("customers.pains", "list", "customer", "ما الذي يزعج زبونك أو يمنعه اليوم؟", "What annoys or blocks your customer today?", {
    help: {
      hint: L("فكّر في الوقت، والمال، والمخاطر، والإحراج.", "Think about time, money, risk and embarrassment."),
      concept: L("الآلام: النتائج السيئة والعقبات والمخاطر التي يواجهها العميل.", "Pains: bad outcomes, obstacles and risks the customer faces."),
      example: L("مثال (عيادة أسنان): «الانتظار ساعة رغم الموعد»، «لا يعرف السعر مسبقًا».", "Example (a dental clinic): \"waits an hour despite an appointment\", \"doesn't know the price in advance\"."),
      options: [L("مكلف جدًا", "Too expensive"), L("بطيء", "Too slow"), L("غير موثوق", "Unreliable"), L("صعب الوصول إليه", "Hard to access")],
    },
  }),
  f("customers.gains", "list", "customer", "ما الذي يسعد زبونك أو يتمناه؟", "What would delight your customer or what do they wish for?"),
  f("valueProp.productsServices", "list", "customer", "ما الذي تقدمه بالضبط ليلبي هذه المهام؟", "What exactly do you offer to serve those jobs?"),
  f("valueProp.painRelievers", "list", "customer", "كيف يزيل منتجك كل ألم ذكرته؟", "How does your offer remove each pain you listed?"),
  f("valueProp.gainCreators", "list", "customer", "كيف يحقق منتجك المكاسب التي يريدها الزبون؟", "How does your offer create the gains your customer wants?"),
  f("valueProp.statement", "longtext", "customer", "في جملة واحدة: لماذا يختارك الزبون؟", "In one sentence: why would a customer choose you?", {
    help: {
      hint: L("جرّب الصيغة: «نساعد [من] على [ماذا] عن طريق [كيف] بخلاف [البديل]».", "Try: \"We help [who] to [do what] by [how], unlike [alternative].\""),
      concept: L("القيمة المقترحة عبارة واضحة وبسيطة تعكس جوهر القيمة التي ستوفرها للعميل.", "A value proposition is a clear, simple statement of the core value you deliver."),
      example: L("مثال (مدرسة قيادة): «نعلّم الموظفين القيادة مساءً وفي عطلة الأسبوع ليجتازوا الاختبار من أول مرة».", "Example (a driving school): \"We teach working people to drive in evenings and weekends so they pass first time.\""),
      options: [],
    },
  }),
  f("valueProp.companyDescription", "longtext", "customer", "عرّف بمشروعك في سطرين: ما الذي يميزه كشركة؟", "Introduce your business in two lines: what makes it distinctive as a company?"),
  f("valueProp.alternatives", "list", "customer", "ماذا يفعل زبونك اليوم بدلاً منك؟", "What does your customer do today instead of using you?"),
  f("canvas.relationships", "list", "customer", "كيف ستبني علاقتك مع الزبون وتحافظ عليها؟", "How will you build and keep the relationship with customers?"),
  f("canvas.channels", "list", "customer", "كيف سيصل منتجك إلى الزبون وكيف سيعرف عنه؟", "How will customers hear about you and receive what you sell?"),

  // ---- Stage 3: market & competitors ---------------------------------------
  f("market.demand", "longtext", "market", "كم عدد من يشتري هذا المنتج اليوم، وكيف سيتغير الطلب؟ (اذكر المصدر)", "How many people buy this today, and how will demand change? (cite a source)", {
    evidence: "source_required", factAllowed: true,
  }),
  f("market.imports", "longtext", "market", "كم يُستورد من هذا المنتج إلى عُمان؟ (اذكر المصدر)", "How much of this product is imported into Oman? (cite a source)", {
    evidence: "source_required", factAllowed: true, appliesWhen: makesGoods,
  }),
  f("market.supply", "longtext", "market", "من يوفّر هذا المنتج حاليًا وما حجم العرض المتوقع؟ (اذكر المصدر)", "Who supplies this today, and how much supply is expected? (cite a source)", {
    evidence: "source_required", factAllowed: true,
  }),
  f("market.importPriceComparison", "longtext", "market", "كم سعر المنتج المستورد مقارنة بسعرك؟ (اذكر المصدر)", "How does the imported product's price compare with yours? (cite a source)", {
    evidence: "source_required", factAllowed: true, appliesWhen: makesGoods,
  }),
  f("market.customerNature", "longtext", "market", "كيف يشتري زبائنك: كم مرة، بأي كمية، ومن يقرر الشراء؟", "How do your customers buy: how often, how much, and who decides?"),
  f("market.pricingStrategy", "enum", "market", "كيف ستحدد سعرك؟", "How will you set your price?", {
    enumValues: ["cost_based", "competitor_based", "global_price"],
  }),
  f("market.nationalValue", "longtext", "market", "ما الفائدة التي يقدمها مشروعك لعُمان (وظائف، تقليل استيراد، …)؟", "What does your business add to Oman (jobs, fewer imports, …)?"),
  f("market.vision2040", "list", "market", "أي أولويات رؤية عُمان ٢٠٤٠ يدعمها مشروعك؟", "Which Oman Vision 2040 priorities does your business support?", { optional: true, maxItems: 5 }),
  f("brand.advantage", "longtext", "market", "ما ميزتك التنافسية التي يصعب على غيرك تقليدها؟", "What is your competitive advantage that others can't easily copy?"),
  f("brand.socialMedia", "text", "market", "أين ستتواجد على وسائل التواصل الاجتماعي؟", "Where will you be present on social media?"),
  f("competition.strategy", "longtext", "market", "ما خطتك للتنافس مع هؤلاء المنافسين؟", "What is your plan to compete with these competitors?"),
  f("beat.advantage", "text", "market", "كيف تتفوق على ميزتهم التنافسية؟", "How will you beat their competitive advantage?", { optional: true }),
  f("beat.targetMarket", "text", "market", "كيف تتفوق عليهم في السوق المستهدفة؟", "How will you beat them in the target market?", { optional: true }),
  f("beat.reach", "text", "market", "كيف تصل للزبون أفضل منهم؟", "How will you reach customers better than they do?", { optional: true }),
  f("beat.products", "text", "market", "كيف تتفوق على منتجاتهم وخدماتهم؟", "How will you beat their products and services?", { optional: true }),
  f("beat.pricing", "text", "market", "كيف تتفوق عليهم في السعر أو التكلفة؟", "How will you beat them on price or cost?", { optional: true }),
  f("beat.socialMedia", "text", "market", "كيف تتفوق عليهم في وسائل التواصل؟", "How will you beat them on social media?", { optional: true }),
  f("beat.swot", "text", "market", "كيف تستغل نقاط ضعفهم وتتجنب نقاط قوتهم؟", "How will you exploit their weaknesses and avoid their strengths?", { optional: true }),
  f("environment.political", "longtext", "market", "هل القوانين والسياسات تدعم مشروعك أم تعرقله؟", "Do laws and policies help or hinder your business?"),
  f("environment.economic", "longtext", "market", "كيف يؤثر الوضع الاقتصادي (الأسعار، الدخل) على مشروعك؟", "How does the economy (prices, incomes) affect your business?"),
  f("environment.social", "longtext", "market", "هل عادات الناس وثقافتهم تدعم الطلب على منتجك؟", "Do people's habits and culture support demand for what you sell?"),
  f("environment.technological", "longtext", "market", "ما التقنيات التي تساعدك أو تهددك؟", "Which technologies help or threaten your business?"),
  f("swot.strengths", "list", "market", "ما نقاط قوتك (أنت ومشروعك)؟", "What are your strengths (you and the business)?", { maxItems: 9 }),
  f("swot.weaknesses", "list", "market", "ما نقاط ضعفك بصراحة؟", "What are your weaknesses, honestly?", { maxItems: 9 }),
  f("swot.opportunities", "list", "market", "ما الفرص في السوق التي يمكنك استغلالها؟", "What opportunities in the market can you use?", { maxItems: 9 }),
  f("swot.threats", "list", "market", "ما المخاطر والتهديدات الخارجية؟", "What external threats and risks do you face?", { maxItems: 9 }),
  f("swot.mitigation", "longtext", "market", "كيف ستتغلب على نقاط الضعف والتهديدات؟", "How will you overcome the weaknesses and threats?"),
  f("marketing.quality", "longtext", "market", "كيف تضمن جودة منتجك؟", "How will you ensure the quality of what you sell?"),
  f("marketing.packaging", "text", "market", "كيف سيُعبأ أو يُقدَّم منتجك؟", "How will your product be packaged or presented?", { appliesWhen: physical }),
  f("marketing.competitorPrice", "text", "market", "بكم يبيع المنافسون منتجًا مشابهًا؟", "What do competitors charge for a similar product?", { evidence: "source_required", factAllowed: true }),
  f("marketing.paymentTerms", "text", "market", "كيف سيدفع الزبائن (نقدًا، آجل، اشتراك…)؟", "How will customers pay (cash, credit, subscription…)?"),
  f("marketing.promotion", "longtext", "market", "كيف ستعلن عن مشروعك وتروّج له؟", "How will you advertise and promote the business?"),

  // ---- Stage 4: operations --------------------------------------------------
  f("profile.rawMaterialsType", "text", "operations", "ما نوع المواد الخام التي تستخدمها؟", "What kind of raw materials do you use?", { appliesWhen: physical, optional: true }),
  f("profile.technology", "text", "operations", "ما التقنيات والآلات والمعدات التي ستستخدمها؟", "Which technology, machines and equipment will you use?"),
  f("profile.laborSkills", "text", "operations", "ما المهارات الفنية التي يحتاجها العاملون؟", "What technical skills do your workers need?"),
  f("canvas.activities", "list", "operations", "ما الأعمال الأساسية التي يجب أن تتقنها يوميًا؟", "What are the core activities you must do well every day?"),
  f("canvas.resources", "list", "operations", "ما الموارد التي لا يعمل المشروع بدونها؟", "Which resources can't the business work without?"),
  f("canvas.partners", "list", "operations", "من الشركاء والموردون الذين تعتمد عليهم؟", "Which partners and suppliers do you depend on?"),
  f("rent.locationDetails", "longtext", "operations", "صف موقع المشروع ومساحته.", "Describe the site and its size."),
  f("rent.factory", "money", "operations", "كم إيجار المصنع شهريًا؟ (صفر إن لا يوجد)", "Monthly rent for a factory? (0 if none)", { ...money, optional: true }),
  f("rent.workshop", "money", "operations", "كم إيجار الورشة أو المحل شهريًا؟", "Monthly rent for a workshop or shop?", { ...money, optional: true }),
  f("rent.showroom", "money", "operations", "كم إيجار المعرض أو المكتب شهريًا؟", "Monthly rent for a showroom or office?", { ...money, optional: true }),
  f("insurance.expatCount", "integer", "operations", "كم عدد العمال الوافدين المؤمَّن عليهم؟", "How many expat workers need insurance?", { optional: true }),
  f("insurance.expatCost", "money", "operations", "كم تكلفة تأمين العمالة الوافدة في السنة الأولى؟", "First-year cost of expat worker insurance?", { ...money, optional: true }),
  f("insurance.omaniCount", "integer", "operations", "كم عدد الموظفين العمانيين المسجلين في التأمينات؟", "How many Omani employees are registered for social insurance?", { optional: true }),
  f("insurance.omaniCost", "money", "operations", "كم تكلفة التأمينات الاجتماعية للعمانيين في السنة الأولى؟", "First-year social insurance cost for Omani staff?", { ...money, optional: true }),
  f("assets.contingency", "money", "operations", "كم تخصص للطوارئ والأصول الأخرى؟", "How much do you set aside for contingencies and other assets?", { ...money, optional: true }),
  f("assets.buildingPurchase", "money", "operations", "إذا ستشتري مبنى، كم سعره؟ (صفر إن لا)", "If you will buy a building, what does it cost? (0 if not)", { ...money, optional: true }),

  // ---- Stage 5: money -------------------------------------------------------
  f("opex.admin", "money", "money", "كم تتوقع المصاريف الإدارية في السنة (قرطاسية، رسوم، محاسب…)؟", "Yearly admin expenses (stationery, fees, accountant…)?", money),
  f("opex.utilities", "money", "money", "كم فواتير الكهرباء والماء والإنترنت في السنة؟", "Yearly electricity, water and internet bills?", money),
  f("opex.marketing", "money", "money", "كم ستنفق على التسويق في السنة؟", "How much will you spend on marketing per year?", money),
  f("preOpening.consulting", "money", "money", "كم تكلفة الاستشارات قبل الافتتاح؟", "Pre-opening consulting costs?", { ...money, optional: true }),
  f("preOpening.design", "money", "money", "كم تكلفة المخططات الهندسية والتصاميم؟", "Engineering drawings and design costs?", { ...money, optional: true }),
  f("preOpening.permits", "money", "money", "كم تكلفة مأذونيات استقدام العمالة الوافدة؟", "Cost of expat labour permits?", { ...money, optional: true }),
  f("preOpening.misc", "money", "money", "مصاريف أخرى قبل الافتتاح (نقل، اتصالات، سفر)؟", "Other pre-opening costs (transport, phone, travel)?", { ...money, optional: true }),
  f("profile.requestedLoan", "money", "money", "كم مبلغ القرض الذي تطلبه؟", "How much loan are you requesting?", money),
  f("funding.equity", "money", "money", "كم ستساهم أنت من مالك الخاص؟", "How much of your own money will you put in?", money),
  f("funding.rate", "percent", "money", "نسبة الفائدة السنوية على القرض", "Annual loan interest rate", { ...money, defaultValue: 0.02, optional: true }),
  f("funding.instalments", "integer", "money", "عدد الأقساط الربع سنوية", "Number of quarterly instalments", { defaultValue: 36, optional: true }),
  f("funding.graceYears", "integer", "money", "فترة السماح بالسنوات", "Grace period in years", { defaultValue: 1, optional: true }),
  ...[0.3, 0.35, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8].map((d, i) =>
    f(`funding.ramp.y${i + 1}`, "percent", "money", `نسبة التشغيل المتوقعة في السنة ${i + 1}`, `Expected utilisation in year ${i + 1}`,
      { ...money, defaultValue: d, optional: true })),

  // ---- Legal / applicant (existing businesses) ------------------------------
  ...([
    ["legal.activity", "text", "نشاط المشروع كما في السجل التجاري", "Business activity as on the Commercial Registration"],
    ["legal.crName", "text", "المسمى التجاري في السجل", "Trade name on the CR"],
    ["legal.crNumber", "text", "رقم السجل التجاري", "CR number"],
    ["legal.crDate", "date", "تاريخ التأسيس في السجل", "CR establishment date"],
    ["legal.startDate", "date", "تاريخ البدء الفعلي للنشاط", "Actual start date of activity"],
    ["legal.paidCapital", "money", "رأس المال المدفوع", "Paid-up capital"],
    ["legal.registeredActivities", "longtext", "الأنشطة التجارية المسجلة", "Registered business activities"],
    ["legal.legalForm", "text", "الشكل القانوني للشركة", "Legal form of the company"],
    ["legal.address", "text", "موقع المشروع في السجل", "Business location on the CR"],
    ["legal.email", "email", "البريد الإلكتروني للمشروع", "Business email"],
    ["legal.phone", "phone", "رقم التواصل", "Contact number"],
  ] as const).map(([key, kind, ar, en]) => f(key, kind, "idea", ar, en, {
    appliesWhen: existing, ...(kind === "money" ? money : {}),
  })),

  // ---- List items -------------------------------------------------------
  item("owners", "name", "text", "اسم المالك", "Owner's name"),
  item("owners", "nationality", "text", "الجنسية", "Nationality"),
  item("owners", "age", "integer", "العمر", "Age"),
  item("owners", "sharePct", "percent", "نسبة الحصة", "Share percentage"),
  item("owners", "birthYear", "integer", "سنة الميلاد", "Year of birth", { optional: true }),
  item("owners", "currentAddress", "text", "العنوان الحالي (الولاية)", "Current address (wilayat)", { optional: true }),
  item("owners", "permanentAddress", "text", "العنوان الدائم (الولاية)", "Permanent address (wilayat)", { optional: true }),
  item("owners", "career", "longtext", "خبرتك العملية باختصار", "Your work history, briefly"),
  item("owners", "qualification", "text", "المؤهل الدراسي", "Education"),
  item("owners", "skills", "longtext", "مهاراتك وخبراتك المتعلقة بالمشروع", "Your skills and experience relevant to this business"),

  item("products", "name", "text", "اسم المنتج أو الخدمة", "Product or service name"),
  item("products", "advantage", "text", "ما الذي يميزه؟", "What makes it stand out?", { optional: true }),
  item("products", "description", "longtext", "صف خصائصه", "Describe its features"),
  item("products", "capacityMethod", "enum", "كيف تقيس طاقتك؟", "How do you measure your capacity?", {
    enumValues: ["per_day", "per_month", "per_batch", "direct"],
  }),
  item("products", "unitsPerPeriod", "number", "كم وحدة أو زبونًا تستطيع خدمته كحد أقصى في اليوم/الشهر/الدفعة بمواردك الحالية؟", "At most, how many units or customers can you serve per day/month/batch with your resources?", {
    help: {
      hint: L("فكّر بالحد الأقصى وليس بالمبيعات المتوقعة: لو كان الطلب غير محدود، كم تستطيع أن تنتج؟", "Think maximum, not expected sales: if demand were unlimited, how much could you produce?"),
      concept: L("النموذج الرسمي يضرب الطاقة القصوى في نسبة تشغيل تبدأ من ٣٠٪. إدخال المبيعات المتوقعة بدل الطاقة يقلل إيراداتك بنحو ٧٠٪.", "The official form multiplies MAX capacity by a utilisation ramp starting at 30%. Entering expected sales instead understates revenue by about 70%."),
      example: L("مثال (مطعم): ٢٠ طاولة × ٣ دورات في اليوم = ٦٠ وجبة يوميًا كحد أقصى.", "Example (a restaurant): 20 tables × 3 sittings a day = 60 meals a day at most."),
      options: [],
    },
  }),
  item("products", "periodsPerYear", "number", "كم يومًا (أو شهرًا أو دفعة) تعمل في السنة؟", "How many days (or months or batches) do you operate per year?"),
  item("products", "maxAnnualCapacity", "number", "الطاقة السنوية القصوى (إن أدخلتها مباشرة)", "Maximum annual capacity (if entering it directly)", { optional: true }),
  item("products", "price", "money", "بكم ستبيع الوحدة؟", "What will you charge per unit?", money),

  item("competitors", "name", "text", "اسم المنافس", "Competitor name"),
  item("competitors", "branches", "integer", "عدد الفروع", "Number of branches", { optional: true, factAllowed: true }),
  item("competitors", "location", "text", "الموقع", "Location", { factAllowed: true }),
  item("competitors", "advantage", "text", "ما ميزته التنافسية؟", "What is their competitive advantage?"),
  item("competitors", "targetMarket", "text", "من زبائنه؟", "Who are their customers?", { optional: true }),
  item("competitors", "reach", "text", "كيف يصل للزبائن؟", "How do they reach customers?", { optional: true }),
  item("competitors", "products", "text", "ماذا يبيع؟", "What do they sell?", { factAllowed: true }),
  item("competitors", "pricing", "text", "بكم يبيع؟", "What do they charge?", { factAllowed: true, evidence: "source_required" }),
  item("competitors", "socialMedia", "text", "تواجده على وسائل التواصل", "Their social media presence", { optional: true, factAllowed: true }),
  item("competitors", "strengths", "text", "نقاط قوته", "Their strengths"),
  item("competitors", "weaknesses", "text", "نقاط ضعفه", "Their weaknesses"),
  item("competitors", "opportunities", "text", "الفرص المتاحة له", "Opportunities open to them", { optional: true }),
  item("competitors", "threats", "text", "التهديدات التي يواجهها", "Threats they face", { optional: true }),

  item("licences", "name", "text", "اسم الترخيص", "Licence name"),
  item("licences", "authority", "text", "الجهة المانحة", "Issuing authority", { factAllowed: true }),
  item("licences", "cost", "money", "رسوم الإصدار", "Issuing fee", money),
  item("licences", "requirements", "text", "متطلبات الحصول عليه", "Requirements to obtain it", { optional: true, factAllowed: true }),

  item("assets", "category", "enum", "الفئة", "Category", { enumValues: ["construction", "equipment", "furniture", "vehicles"] }),
  item("assets", "description", "text", "ما هو؟", "What is it?"),
  item("assets", "quantity", "number", "الكمية أو المساحة (م²)", "Quantity or area (m²)", { optional: true }),
  item("assets", "unitPrice", "money", "سعر الوحدة أو المتر", "Price per unit or m²", { ...money, optional: true }),
  item("assets", "cost", "money", "التكلفة الإجمالية", "Total cost", money),

  item("assetQuotes", "category", "enum", "الفئة", "Category", { enumValues: ["construction", "equipment", "furniture", "vehicles"] }),
  item("assetQuotes", "chosenAmount", "money", "قيمة العرض المختار", "Chosen quote amount", { ...money, evidence: "two_quotes" }),
  item("assetQuotes", "chosenSupplier", "text", "المورد المختار", "Chosen supplier"),
  item("assetQuotes", "competingAmount", "money", "قيمة العرض المنافس", "Competing quote amount", money),
  item("assetQuotes", "competingSupplier", "text", "المورد المنافس", "Competing supplier"),

  item("materials", "name", "text", "اسم المادة", "Material"),
  item("materials", "supplier", "text", "المورد", "Supplier", { optional: true }),
  item("materials", "unitsPerMonth", "number", "كم وحدة تحتاج شهريًا عند أقصى تشغيل؟", "Units needed per month at full operation?"),
  item("materials", "unitPrice", "money", "سعر الوحدة", "Price per unit", money),

  item("staff", "group", "enum", "إدارية أم فنية؟", "Admin or technical?", { enumValues: ["admin", "technical"] }),
  item("staff", "role", "text", "المسمى الوظيفي", "Job title"),
  item("staff", "nationality", "enum", "عماني أم وافد؟", "Omani or expat?", { enumValues: ["omani", "expat"] }),
  item("staff", "count", "integer", "العدد", "How many?"),
  item("staff", "monthlySalary", "money", "الراتب الشهري للفرد", "Monthly salary per person", money),

  item("equipmentRentals", "name", "text", "اسم المعدة", "Equipment"),
  item("equipmentRentals", "price", "money", "قيمة الإيجار في كل مرة", "Rent per time", money),
  item("equipmentRentals", "timesPerYear", "integer", "كم مرة تستأجرها في السنة؟", "How many times a year?"),

  item("timeline", "task", "text", "المهمة", "Task"),
  item("timeline", "start", "date", "تاريخ البداية", "Start date"),
  item("timeline", "end", "date", "تاريخ النهاية", "End date"),
];

export const FIELD_BY_KEY = new Map(FIELDS.map((d) => [d.key, d]));

export function fieldDef(key: string): FieldDef {
  const def = FIELD_BY_KEY.get(key);
  if (!def) throw new Error(`Unknown venture field: ${key}`);
  return def;
}

export function listFields(listKey: string): FieldDef[] {
  return FIELDS.filter((d) => d.list === listKey);
}

/** "products.price" -> "price" */
export function itemFieldName(def: FieldDef): string {
  return def.key.slice(def.list!.length + 1);
}

export function applies(def: { appliesWhen?: (c: ApplyContext) => boolean }, ctx: ApplyContext): boolean {
  return def.appliesWhen ? def.appliesWhen(ctx) : true;
}

export function isNumericKind(kind: FieldKind): boolean {
  return kind === "number" || kind === "integer" || kind === "money" || kind === "percent";
}

/** Display labels for enum values (stored values stay language-neutral). */
export const ENUM_LABELS: Record<string, Localized> = {
  manufacturing: { ar: "تصنيع", en: "Manufacturing" },
  service: { ar: "خدمات", en: "Service" },
  trade: { ar: "تجارة", en: "Trade" },
  digital: { ar: "رقمي", en: "Digital" },
  new: { ar: "مشروع جديد", en: "New business" },
  existing: { ar: "مشروع قائم", en: "Existing business" },
  cost_based: { ar: "على أساس التكلفة", en: "Cost-based" },
  competitor_based: { ar: "على أساس أسعار المنافسين", en: "Based on competitors" },
  global_price: { ar: "على أساس السعر العالمي", en: "Global price" },
  per_day: { ar: "وحدات في اليوم", en: "Units per day" },
  per_month: { ar: "وحدات في الشهر", en: "Units per month" },
  per_batch: { ar: "دفعات إنتاج", en: "Production batches" },
  direct: { ar: "أعرف الرقم السنوي مباشرة", en: "I know the yearly number" },
  construction: { ar: "إنشاءات وتجهيز موقع", en: "Construction & fit-out" },
  equipment: { ar: "آلات ومعدات", en: "Machinery & equipment" },
  furniture: { ar: "أثاث ومستلزمات مكتبية", en: "Furniture & office" },
  vehicles: { ar: "مركبات", en: "Vehicles" },
  admin: { ar: "إدارية", en: "Admin" },
  technical: { ar: "فنية", en: "Technical" },
  omani: { ar: "عماني", en: "Omani" },
  expat: { ar: "وافد", en: "Expat" },
};

export const LIST_TITLES: Record<string, Localized> = {
  owners: { ar: "الملاك", en: "Owners" },
  products: { ar: "المنتجات والخدمات", en: "Products & services" },
  competitors: { ar: "المنافسون", en: "Competitors" },
  licences: { ar: "التراخيص", en: "Licences" },
  assets: { ar: "الأصول", en: "Assets" },
  assetQuotes: { ar: "عروض الأسعار", en: "Price quotes" },
  materials: { ar: "المواد الخام", en: "Materials" },
  staff: { ar: "الموظفون", en: "Staff" },
  equipmentRentals: { ar: "استئجار معدات", en: "Equipment rentals" },
  timeline: { ar: "الجدول الزمني", en: "Timeline" },
};
