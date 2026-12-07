# Implementation Plan: Founder Coach & Official Business Pack

> Hand-off document for the implementing agent. Read it fully before writing code.
> The four official Excel templates are attached separately. They are the source of truth
> for fields, layout, and formulas. Section 4 summarises them, but always check the files.

---

## 1. Goal

A founder opens the app with **only an idea**. By working through the app, they come out
with **structured, sourced data** and four **completed official documents**, the ones
required by Oman's SME Development Authority (هيئة تنمية المؤسسات الصغيرة والمتوسطة):

| # | Document | File |
|---|---|---|
| 1 | Business Model Canvas (مخطط نموذج العمل التجاري) | `نموذج العمل التجاري- 55.xlsx` |
| 2 | Value Proposition / Competitive Value Matrix (مصفوفة القيمة التنافسية) | `مصفوفه القيمة التنافسية (2).xlsx` |
| 3 | Competitor Analysis (نموذج تحليل المنافسين) | `نموذج تحليل المنافسيين.xlsx` |
| 4 | Feasibility Study 2026 (نموذج دراسة الجدوى، QMS-DSME-DE-03-07) | `نموذج دراسة الجدوى ٢٠٢٦.xlsx` |

### Product principles (non-negotiable)

1. **AI works *with* the founder, it does not think *for* them.** The founder answers first.
   The AI asks, explains, challenges, and finds facts. It never writes the founder's business
   content into the file.
2. **Ask once, use everywhere.** One structured fact can fill cells in several documents.
3. **Ask in the founder's language, not the template's.** For example, ask "how many customers
   per day?", then compute "max annual capacity".
4. **AI does facts and form. The founder does judgment. Code does math.** An LLM never produces
   a financial number.
5. **Every value records its source.** That means who wrote it, the evidence behind it, and its
   quality (`known | estimated | unknown`, which already exists in the app).
6. **Use the user's own AI subscription through MCP.** The app does not need its own LLM client
   for the main flow. The app's MCP server steers the AI, and the **server enforces the rules**.
   Prompts alone are not enough.

---

## 2. Current app (what exists)

Next.js (App Router, **non-standard version**: read `node_modules/next/dist/docs/` before
writing Next code, per `AGENTS.md`), TypeScript, Tailwind, shadcn/ui, Supabase, next-intl
(Arabic and English), vitest. Read `README.md` first.

| Area | Location | Notes |
|---|---|---|
| Domain types | `src/types/index.ts` | `Project` and the `Assumption<T>` type (`value`, `quality`, `range`). Projects are SaaS/startup-oriented: market, pricing, churn, CAC, opex totals. |
| Calculation engine | `src/lib/calculations/*` | Pure functions with tests. `debt.ts` has a loan schedule and DSCR. Forecast supports up to 120 months. |
| Scoring and insights | `src/lib/scoring`, `src/lib/insights` (incl. `contradictions.ts`) | Deterministic. |
| Lender view | `src/lib/lender/assessment.ts` | Bank-style checks. Reuse in the review phase. |
| Business documents | `src/lib/documents/*` (`registry.ts`, `sections.ts`, `derive.ts`), pages `src/app/project/[id]/<doc>/` | 10 startup docs (one-pager, ICP, …). The pattern is narrative fields plus computed sections. |
| Wizard | `src/components/forms/ProjectWizard.tsx` and `steps/*` | Multi-step form. |
| Persistence | `src/lib/projects/*` (repository, codec, mutations, revision-based concurrency), `src/lib/security/projectEncryption.ts` | Projects are encrypted at rest. Schema versioning is in the codec. |
| Hosted MCP server | `src/app/mcp/route.ts`, `src/lib/mcp/*` | OAuth, rate limits, server `INSTRUCTIONS` in `server.ts`, tools in `tools/read.ts` and `tools/write.ts`, 10 prompts in `tools/prompts.ts`, views in `views/*`. Writes use `update_project` with revision and an idempotency key. |
| i18n | `src/messages/ar.json`, `en.json` | All UI text must be translated. Arabic is primary for this feature. |

There is **no LLM SDK** in the app today. Keep it that way for the main flow (see Phase 9 for
the optional fallback).

---

## 3. Target architecture

```
Founder ⇄ their AI (Claude / ChatGPT / …) ⇄ App MCP server ⇄ Business file (DB)
                                                │
         ┌──────────────────────────────────────┼─────────────────────────────┐
   Requirement registry      Coaching engine (state machine)      Official calc engine
   (what each doc needs)     (stage, next question, help gates)   (capacity → statements)
         └──────────────► Review engine ◄───────┴──────────► Exporters (.xlsx / PDF)
```

- **Business file** (`venture`): a structured, typed record of the business. It is new and
  sits next to the existing `Project` data.
- **Requirement registry**: a typed, versioned list of every field the four templates need.
  It drives questions, completeness, and export mapping.
- **Coaching engine**: server-side. It decides stage, next question, and allowed help level,
  and it stores founder answers separately from AI notes.
- **Official calc engine**: a faithful re-implementation of the feasibility template's math,
  plus a corrected variant (see 4.5).
- **Review engine**: checks consistency, evidence, and loan readiness.
- **Exporters**: fill the **original** .xlsx files cell by cell, and produce a PDF.

---

## 4. Template reference (verify against the files)

### 4.1 Business Model Canvas (`نموذج العمل التجاري- 55.xlsx`)

- Single sheet `دليل المستخدم  (2)`. Rows 1–71 are the guide. **The canvas starts at row 74.**
- Header: version field near `T74`.
- Nine blocks, each a merged region. The label cell is listed first and the content area
  sits below it:
  - شرائح العملاء `A79` → `A81:D118`
  - علاقات العملاء `E79` → `E81:H98`
  - قنوات التوزيع `E99` → `E101:H118`
  - عروض القيمة `I79` → `I81:L118`
  - الأنشطة الأساسية `M79` → `M81:P98`
  - الموارد الرئيسية `M99` → `M101:P118`
  - الشركاء الرئيسين `Q79` → `Q81:T118`
  - مصادر تيار الإيرادات `A119` → `A121:J131`
  - هيكل التكاليف `K119` → `K121:T131`
- Contains an image and a drawing. These must survive export.

### 4.2 Value Matrix (`مصفوفه القيمة التنافسية (2).xlsx`)

- The template sheet is `نموذج مصفوفة القيمة التنافسية ` (**note the trailing space**). The guide
  sheet is `دليل المستخدم`, a glossary is in `المصطلحات`, and the guide sheet has cell comments
  with explanations. Reuse those as coaching "concept" text.
- Blocks, with the label cell followed by the content area:
  - محققات المكاسب (gain creators) `B16` → `B18:E35`
  - المنتج/الخدمة (products & services) `F16` → `F18:I55`
  - المكاسب (gains) `N16` → `N18:Q35`
  - المهام/الوظائف (customer jobs) `R16` → `R18:U55`
  - مزيلات الآلام (pain relievers) `B36` → `B38:E55`
  - الآلام (pains) `N36` → `N38:Q55`
  - الشركة (company) `B60` → `B62:I64`
  - البدائل (alternatives) `N60` → `N62:U71`
  - القيمة المقترحة (value proposition statement) `B65` → `F65:I69`
  - العميل المثالي (ideal customer) `B70` → `F70:I71`
- Header: version near `J9` and `R9`/`W9`. **Check the exact header cells in the file.**

### 4.3 Competitor Analysis (`نموذج تحليل المنافسيين.xlsx`)

- The template sheet is `نموذج تحليل المنافسين`. Header: company name `C1`, prepared by `D9`,
  date `E9`, version `G9`.
- Columns: `C` your brand, `D`–`G` competitors 1–4, `H` how you will beat them.
- Rows 12–22: name, competitive advantage, target market, customer reach, products/services,
  pricing & costs, social media presence, SWOT strengths, SWOT weaknesses, SWOT opportunities,
  SWOT threats.
- Rows 23–26: PEST (political, economic, social, technological). `A23` asks whether the
  environment supports the project.
- A glossary is in `قائمة المصطلحات`. Reuse it as concept text.

### 4.4 Feasibility Study (`نموذج دراسة الجدوى ٢٠٢٦.xlsx`)

Sheet names often have **leading or trailing spaces**. Match them exactly.

| Sheet | Captures |
|---|---|
| `المستندات المطلوبة` | Required-documents checklist: basic docs, plus a list for existing businesses (rows 13–29) or for new ones (rows 30–37). |
| `تفاصيل ملاك المشروع ` | Shareholders (name, nationality, age, share %) and a CV block per owner. |
| `تفاصيل المشروع` | Trade name, idea, product description, location, target customers, national/economic value, raw materials, technology, labour skills, status (new/expansion), requested loan. |
| `بيانات المتقدم للقرض ` | Financing programme; data from the Commercial Registration (activity, name, CR number, dates, paid capital, activities, legal form, location, email, phone). |
| ` التراخيص ` | Licences: name, issuing authority, cost, requirements (6 rows). Total in `E11`. |
| `تحليل السوق ` | Market trends (demand, imports, supply, import price vs local; **sources required**), customer nature, pricing strategy. |
| `تحليل المنافسين` | Competitor table: name, branches, location, strengths, weaknesses, strategy. |
| `منتجات المشروع ` | Up to 10 products: competitive advantage, description, how capacity is calculated, **MAX annual capacity** (`F7:F16`). |
| `الخطة التسويقية للمشروع ` | Marketing mix (4P). |
| `SWOT` | 9 items per quadrant, plus a mitigation strategy. |
| `الإيرادات` | Quantity (linked to capacity) × price (`C4:C13`). Total in `D14`. |
| `الأصول` | Asset costs (`E4:E9`: construction, equipment, furniture, vehicles, building purchase, contingency), depreciation rates, maintenance %, insurance %, and **two supplier quotes per asset category** (`N:R`). |
| `المواد الخام` | Up to 12 materials: supplier, monthly units × price. Total in `G16`. |
| `الموارد البشرية` | Admin staff (rows 5–8) and technical staff (rows 11–15): Omani/expat, count, monthly salary. |
| `الايجارات` | Monthly site rents (factory, workshop, showroom); equipment rentals (price × times per year). |
| `التأمينات ` | Expat labour insurance, Omani social insurance. Total in `F7`. |
| `رأس المال العامل ` | Annual opex lines, 3-month working capital (`I14`). Admin, utilities, and marketing are entered directly (`G8:G10`). |
| `مصاريف ما قبل التشغيل` | Licences, consulting, design, expat permits, misc. Total in `G9`. |
| `مراحل الخطة التنفيذ` | Timeline: task, start, end, duration. |
| `التكلفة الاستثمارية للمشروع` | Investment cost, financing split, loan ratio, asset coverage. |
| `قائمة الدخل ` | 10-year income statement, utilisation ramp `D3:M3` (30%→80%), loan block (`R2` amount, `R3` rate 2%, `R5` 36 quarterly instalments, 1-year grace), NPV/IRR/payback. |
| `التدفقات النقدية ` | 10-year cash-flow statement. |
| Hidden: `المؤشرات الربحية `, `Sheet1` (Oman Vision 2040 lists), and photo sheets. | |

Key named ranges: `con`, `equp`, `fur`, `veh` (asset costs), `bef` (pre-opening total),
`coF` (annual opex total `G14`), `RAWFirst` (materials total), `reg` (licences), `rentCost`,
`EqRent`, `Fsalary`, `insurancef`. Many other names are `#REF!` (broken). Ignore them.

### 4.5 Known template issues (verify, then implement as described)

1. **Revenue trap:** the quantity is *max capacity*, and year-N revenue = capacity × price ×
   utilisation (`D3:M3`). A founder who enters *expected sales* understates revenue by 70%.
   The app must ask for capacity explicitly.
2. **Operating costs** (`قائمة الدخل` row 5) = year-1 utilisation × materials + technical salaries,
   then grow 5% per year. **Materials do not scale with utilisation**, so later-year profits are
   overstated.
3. **Cash flow double-counts interest.** `التدفقات النقدية` row 5 subtracts interest, but net
   income (row 3) is already after interest.
4. **Working capital mismatch:** the investment sheet uses 3 months (`I14`), while cash flow
   `I13 = -coF` uses the full annual total.
5. **Building purchase** (`الأصول` `E8`) is depreciated but is **not** in the investment cost
   (`C5:C9` excludes it).
6. **Payback** formula `D23 = 5+(C34-B34)/C34` is hard-coded to year 6.
7. **Loan defaults to 100% of cost.** Column D equals column C, so founder equity is 0.
   The app's lender check expects ≥ 20%.
8. **Balance sheet** (5.4) is listed in the index but no sheet exists.
9. Broken formulas: `تفاصيل المشروع` `F21:F25`, the hidden `المؤشرات الربحية` `R18:R23`, and many `#REF!` named ranges.

**Policy:** export the official template with its **formulas untouched**. In the app, compute
both the *official* result (replicating the template exactly) and a *corrected* result, then
show the differences with an explanation. Whether to submit corrected numbers is an open
decision for the product owner (Section 10).

---

## 5. Data model: the "Business file" (`venture`)

Add a new optional slice to `Project` (for example `project.venture`), versioned through the
existing codec and encrypted like the rest. Do not break existing projects.

Every founder-facing field is wrapped:

```ts
type Author = "founder" | "founder_edited_ai" | "ai_fact" | "document" | "computed";
interface Sourced<T> {
  value: T;
  author: Author;
  quality: DataQuality;          // reuse existing type
  sources?: { label: string; url?: string; note?: string }[];
  confirmedByFounder: boolean;
  updatedAt: string;
}
```

Entities (lists use stable ids, following the existing list-mutation pattern):

- **profile**: trade name, idea, business type (`manufacturing | service | trade | digital`),
  status (`new | existing`), location, financing programme.
- **owners[]**: name, nationality, age, share %, and CV fields. **Store no ID numbers or document scans.**
- **legal**: CR data fields (for existing businesses), legal form.
- **customers**: segments, ideal customer, jobs, pains, gains.
- **valueProp**: products & services, pain relievers, gain creators, statement, alternatives.
- **canvas**: activities, resources, partners, relationships, channels (all other blocks are derived).
- **competitors[]**: name, branches, location, advantage, target market, reach, products, pricing,
  social media, SWOT, and how to beat them.
- **environment**: PEST (4), SWOT (4 lists), mitigation strategy.
- **market**: demand, imports, supply, import price comparison, customer nature, pricing strategy (each with sources).
- **marketing**: 4P fields.
- **products[]** (≤10 for export): name, advantage, description, capacity derivation
  (units/day × days/year, or similar), max annual capacity, price.
- **assets[]**: category, description, chosen quote, competing quote, supplier names.
- **materials[]**, **staff[]** (role group admin/technical, Omani/expat, count, salary),
  **rents[]**, **equipmentRentals[]**, **licences[]**, **insurance**, **preOpening**, **opexOther** (admin, utilities, marketing).
- **funding**: total cost, equity, loan, rate, instalments, grace period, utilisation ramp (default to the template's).
- **timeline[]**: task, start, end.
- **reflections[]**: the founder's end-of-stage reflections.
- **coachNotes[]**: AI challenges and questions, **kept separate and never exported as founder content**.
- **evidence[]**: interviews, quotes, price checks, linked to the fields they support.
- **docsChecklist**: required-documents status only (no files).

---

## 6. Requirement registry

`src/lib/venture/requirements/*.ts`: a typed, versioned list. This is the backbone of the
feature, so build it first.

```ts
interface Requirement {
  id: string;                          // "vm.pains"
  docs: { doc: DocId; sheet: string; range: string; format?: "list" | "text" | "number" }[];
  reads: string;                       // path in venture, e.g. "customers.pains"
  appliesWhen?: (v: Venture) => boolean; // business type / status filters
  stage: StageId;
  question: { ar: string; en: string };  // founder-language question
  help: { hint; concept; example }[];    // help ladder content (ar/en), examples from OTHER industries
  evidence?: "source_required" | "two_quotes" | "none";
  validate?: (value) => Issue[];
}
```

- Cover **every** input cell in the four templates. Computed cells are *not* requirements, but
  they are mapped in the exporter.
- Provide `completeness(venture, doc)`, which returns % complete per document and per stage.
- Template version (for example `feasibility-2026`) is part of the registry key, so a 2027 template means a new map, not new code.

---

## 7. Coaching engine and MCP

### 7.1 Stages

1. Idea → 2. Customer & value → 3. Market & competitors → 4. Operations → 5. Money → 6. Review & export.
`profile.businessType` and `status` hide requirements that don't apply (a digital business never sees raw materials).

### 7.2 Rules the server enforces

- **Founder first:** the next step for an empty field is always a question, never content.
- **Help ladder:** levels 1 hint → 2 concept → 3 example (other industries only) → 4 options
  (3–4 to react to). A level is released **only** after the founder has made an attempt, and only on request.
  Help content lives on the server, so the AI can't skip levels.
- **Authorship:** answers collected through MCP elicitation or the app UI are `founder`.
  Text submitted by the AI is stored as a pending suggestion (`via_assistant`) until the founder
  confirms or edits it. AI challenges go to `coachNotes`.
- **Facts:** AI web research may fill `ai_fact` fields **only with sources**, and the founder must confirm them.
- **Numbers:** founder estimates first; benchmarks are shown afterwards, with a question, never as a replacement.
- **Decisions** (price, location, loan size, go/pivot/stop) belong to the founder. The AI presents trade-offs.

### 7.3 MCP tools (add to `src/lib/mcp/tools/`, following existing conventions)

| Tool | Purpose |
|---|---|
| `coach_start_session` | Create or resume a session. Returns the stage, rules, and first step. |
| `coach_get_next_step` | Returns `{stage, requirementId, question, founderAnswer?, yourRole, allowedHelpLevel, help?, contradictions[], nextTool}`. |
| `coach_ask_founder` | Uses **elicitation** when the client supports it, so the answer reaches the server directly as `founder`. Otherwise the AI relays it and it is marked `via_assistant`. |
| `coach_record_answer` | Saves an answer, with authorship rules applied. |
| `coach_request_help` | Releases the next help level, if allowed. |
| `coach_add_note` | Stores an AI challenge or question in `coachNotes`. |
| `coach_suggest_fact` | Stores a sourced research fact, pending founder confirmation. |
| `coach_check_stage` | Runs deterministic checks for the stage. |
| `coach_finish_stage` | Requires a reflection; returns progress per document. |
| `venture_export` | Returns download links for the generated files. |

- **Every tool result repeats the short coaching rules** (`yourRole`) to resist instruction drift.
- Update server `INSTRUCTIONS` in `src/lib/mcp/server.ts` and add a `start_founder_coach` prompt in `tools/prompts.ts`.
- Treat all founder text as untrusted (existing convention). Writes use revision and idempotency keys.
- Detect client capabilities (elicitation, MCP Apps) and degrade gracefully.

### 7.4 Web UI

The same coaching engine powers an in-app flow, for founders without an AI connection:
stage pages, a question card, the help-ladder button, a document progress bar, and an authorship badge on each field.
In this mode the help content is the static content from the registry (no LLM).

---

## 8. Official calculation engine

`src/lib/venture/calc/*`: pure functions with vitest tests.

- Replicate the template exactly: revenue (capacity × price × utilisation), operating costs, admin & general
  (`coF − direct costs`, growth 8% then 2%), depreciation schedule (contingency is fully expensed in year 1),
  maintenance and insurance from asset costs, 3-month working capital, pre-opening total, investment cost and
  financing split, the loan block (quarterly instalments, grace year, interest on the outstanding balance), the
  10-year income statement, cash flow, ratios (gross, net, ROI, breakeven %), NPV, IRR, and payback.
- A `corrected` mode fixes the issues in 4.5. Output both, plus a diff with explanations.
- **Golden tests:** fill the template in Excel or LibreOffice with sample inputs, record the outputs,
  and assert that the engine matches to the cent in official mode.
- Reconcile with the existing startup engine where both apply, and show disagreements. Do not merge the two models.

---

## 9. Review engine

`src/lib/venture/review/*`, deterministic:

- **Consistency:** the same price across documents; staff count can plausibly deliver the capacity; rent exists ⇒ location exists;
  competitors in the matrix's "alternatives" also appear in the competitor analysis.
- **Evidence:** market figures without sources; assets without a second quote; licences without an issuing authority.
- **Loan readiness:** reuse `src/lib/lender/assessment.ts` concepts (coverage, liquidity, founder contribution ≥20%, downside).
- **Template-trap warnings** from 4.5.
- **Defence quiz:** before export, ask the founder 3–5 questions about their own numbers.
- **Required-documents checklist**, by status (new or existing).

---

## 10. Export

- Patch cells **inside the original .xlsx** (unzip, edit `xl/worksheets/sheetN.xml` and `sharedStrings`
  or inline strings, re-zip). This preserves logos, drawings, merged cells, styles, comments, and formulas.
  Libraries that rebuild the workbook (for example ExcelJS) may drop drawings, so verify before using one.
- Write inputs only. Leave formula cells alone and set `fullCalcOnLoad` so Excel recalculates.
- Handle sheet names with spaces; map sheet name → `sheetN.xml` through `workbook.xml` and its rels.
- Lists longer than template rows (for example >10 products or >4 competitors): warn and truncate deterministically.
- Long text in merged canvas blocks: join list items with line breaks.
- Output a ZIP of the 4 files, plus a PDF summary (the existing document views can be reused).
- **Tests:** open the exported files, check the expected cells and that drawings and images are still present, and verify that LibreOffice
  headless recalculation gives the same totals as the calc engine.

---

## 11. Phases and acceptance criteria

| Phase | Work | Done when |
|---|---|---|
| **0. Fix MCP connection** | The MCP resource URL doesn't match: the client expected `https://ideakill.up.railway.app`, but the server announced `https://ideaup.mjidhub.com`. Check `MCP_RESOURCE_URL`, `canonicalMcpUrl()` in `src/lib/supabase/env.ts`, `.well-known/oauth-protected-resource/mcp/route.ts`, and the `mcp_server_settings` row (migration `202608180004`). | Claude connects and `list_projects` works. |
| **1. Registry and data model** | `venture` types, codec version bump, encryption, requirement registry covering all 4 templates, `completeness()`. | Every input cell in the 4 templates maps to a requirement (a test asserts the coverage list); old projects still load. |
| **2. Coaching engine and MCP** | Stage machine, rules, help ladder, authorship, `coach_*` tools, prompt, instructions. | Through Claude, a founder completes stage 2; AI text cannot become `founder` without confirmation (tested). |
| **3. Text documents end to end** | Stages 1–3 content (ar/en), exporters for BMC, value matrix, and competitor analysis. | An idea becomes 3 valid exported .xlsx files with images intact. |
| **4. Operations and money** | Stages 4–5 questions, the capacity helper, assets with quotes, staff, rents, materials, licences, funding. | All feasibility input sheets fillable. |
| **5. Official calc engine** | Official and corrected modes, diff. | Golden tests pass to the cent. |
| **6. Feasibility export** | Patch all sheets. | Excel or LibreOffice opens the file without repair prompts and totals match the engine. |
| **7. Review engine** | Checks, quiz, checklist. | Seeded inconsistencies are all detected. |
| **8. Web UI flow** | In-app stages using the same engine, progress, authorship badges, Arabic RTL. | A founder can finish without any AI connection. |
| **9. Optional** | MCP App screens (canvas, matrix) where supported; built-in fallback coach using the Anthropic SDK and the app's API key. | Behind feature flags. |

Work in small PRs, one phase at a time. Add tests for every pure function. Run `npm test`, `npm run lint`, and `npm run build`.

---

## 12. Constraints

- Read `AGENTS.md` and the Next.js docs in `node_modules/next/dist/docs/` before writing route or page code.
- No PII documents are stored: the required-documents list is status only. Encrypt the venture data like existing project data.
- All UI strings go in `ar.json` and `en.json`. Arabic is primary and the layout is RTL.
- Don't change existing scoring or startup flows except to read shared data.
- An LLM never generates numbers that land in financial cells.
- Do not commit the template files if their licence is unclear; keep them in a private storage location or a configured path.

## 13. Open decisions (ask the product owner)

1. Export official formulas only, or offer corrected numbers too? (Confirm with the SME Authority.)
2. Where the templates are stored (repository or private storage).
3. Which AI clients to support first (Claude, ChatGPT, …). This decides whether elicitation and MCP Apps can be relied on.
4. Whether the built-in fallback coach (paid by the app) is in scope.
5. Truncation policy when a founder has more than 10 products or more than 4 competitors.
