> **Implementation notes (as built, 2026-12-07)**
> - The corrected feasibility file is a generated workbook (`5-feasibility-corrected-NOT-OFFICIAL.xlsx`: summary of fixes, corrected income statement, cash flow, loan schedule), not a copy of the template with rewritten formulas. Rewriting shared formulas inside the official file risked repair prompts.
> - No defined-name repair: the `#REF!` names in `feasibility.xlsx` are sheet-scoped (`localSheetId`), not duplicates.
> - Golden recalculation uses the Python `formulas` package (`scripts/venture/golden.sh`), not LibreOffice/Docker. Fixtures are committed.
> - New template problems found while replicating it: yearly interest sums only three quarters (`interest_three_quarters`), the grace/instalment inputs are ignored (`grace_input_ignored`), contingency is missing from cash flow (`contingency_missing_cashflow`). `H14` in الأصول is a merged cell, not a skipped column.
> - Web founder actions go through `POST /api/projects/[id]/venture`; the generic project `PUT` keeps the stored `venture` so other forms cannot overwrite it.
> - Elicitation uses the 2026 `inputRequired` multi-round-trip, which works with the stateless MCP route; the relay + confirmation path covers every other client.
> - The built-in coach defaults to `claude-opus-5-5` (override with `COACH_MODEL`) with server-side refusal fallback.

# Implementation plan: Founder Coach & Official Business Pack

## Context

`docs/founder-coach-plan.md` defines a feature: a founder starts with only an idea. Working through the app, alone or with their own AI over MCP, they end up with structured, sourced data and four completed official forms from Oman's SME Authority: the Business Model Canvas, the Value Matrix, the Competitor Analysis and the Feasibility Study 2026. The server enforces the rules that keep the founder as the author. The AI only asks questions, explains, challenges the founder and brings researched facts. Code does all the math.

This plan turns that spec into ordered, verifiable work against the current codebase. It uses the product owner's decisions and facts checked in the template files.

### Product-owner decisions (answered)
1. **Feasibility export:** ship the **official file with formulas untouched**, plus a **second "corrected" workbook**. The corrected workbook uses the same template with the bad formulas rewritten and a notes sheet that explains each fix.
2. **Templates:** commit them in the repo under `templates/sme-oman/2026/`, renamed to ASCII file names (`bmc.xlsx`, `value-matrix.xlsx`, `competitors.xlsx`, `feasibility.xlsx`). A manifest records the original Arabic names and SHA-256 hashes.
3. **AI clients:** Claude and ChatGPT get equal support. Do **not** rely on elicitation. The main path to `founder` authorship is a confirmation step in the web app (or elicitation when the client supports it). The fallback for everything else is `via_assistant` plus confirmation.
4. **Phase 9 is in scope:** MCP App screens and a built-in fallback coach that uses the Anthropic SDK. Both sit behind feature flags.
5. **Truncation (default, adjustable):** export the first N items in the founder's stored order, warn about the dropped items, and let the founder reorder. Overflow goes into an appendix sheet in the corrected workbook only.

### Facts checked in the templates (they differ from the spec or add to it)
- None of the four workbooks has a calculation setting yet (`<calcPr/>` is empty), and every cached value is 0. The exporter must set `fullCalcOnLoad="1"`. The files look like Google Sheets exports.
- The feasibility workbook has **121 defined names, many duplicated**. For example, `coF` appears three times: once as `'رأس المال العامل '!$G$14` and twice as `#REF!`. The same is true for `RAWFirst`, `bef`, `reg`, `equp` and others. Duplicate global names can cause an Excel repair prompt. **Do this first:** open the untouched template in Excel and in LibreOffice. If it raises a repair prompt, the exporter removes only the `#REF!` duplicates whose name also has a valid definition. Record that change in the manifest.
- Feasibility sheet `قائمة الدخل ` (sheet26): the ramp `D3:M3` is a set of hard-coded inputs (0.3…0.8). The loan block uses `R2` (= investment `D13`), `R3` = 0.02, `R4` = 1 (grace period) and `R5` = 36. The quarterly instalments `S8:AA11` = `R2/R5`, and the year-1 cells `R8:R11` are hard-coded to 0. `D5 = D3*RAWFirst + 'الموارد البشرية'!F16`, `E5 = D5*1.05`. `D7 = coF - 'الموارد البشرية'!I6`, then ×1.08, then ×1.02. Depreciation comes from `'الأصول'!B14:L14`, and **`H14` is skipped** (I8 = G14, so the year-6 column may be wrong; check this as template issue #10).
- Hidden `Sheet1` holds Oman Vision 2040 lists that are used as data validation in `تفاصيل المشروع`. The registry must expose these as enum options.
- The MCP route runs **stateless** (`legacy: "stateless"`, `responseMode: "auto"`) in `src/app/mcp/route.ts`. All coaching state must live in the project record. Elicitation can only run inside the same tool call's SSE stream, so it needs a spike (Phase 2a).
- LibreOffice and openpyxl are not installed locally, so golden fixtures need a Docker step (see Phase 5).

---

## Architecture (new code)

```
src/lib/venture/
  types.ts            Venture, Sourced<T>, Author, entities, StageId, DocId
  schema.ts           zod schema (wired into projectSchema as optional `venture`)
  factory.ts          emptyVenture(), sourced() helpers
  mutations.ts        pure: recordAnswer, confirm, suggest, list ops (stable ids)
  requirements/
    index.ts          registry by key "feasibility-2026" etc.; completeness()
    bmc-2026.ts  valueMatrix-2026.ts  competitors-2026.ts  feasibility-2026.ts
    content/{ar,en}/… help-ladder text (hint/concept/example/options)
  coach/
    engine.ts         stage machine, nextStep(), helpLevel gating, rules (yourRole)
    authorship.ts     authorship transitions + invariants
  calc/
    official.ts       exact template replica
    corrected.ts      fixes for template issues #1–#7, #10
    diff.ts           per-line diff + explanations
    finance.ts        npv, irr, payback (pure)
  review/
    consistency.ts  evidence.ts  loanReadiness.ts  traps.ts  quiz.ts  checklist.ts
  export/
    xlsx/zip.ts       fflate unzip/zip
    xlsx/workbook.ts  sheet name → sheetN.xml via workbook.xml + rels
    xlsx/patch.ts     set cell value (inline string / number), skip <f> cells, calcPr
    xlsx/formulas.ts  corrected-mode formula rewrites (corrected workbook only)
    mappers/{bmc,valueMatrix,competitors,feasibility}.ts  venture → CellWrite[]
    pack.ts           build ZIP (4 official + corrected feasibility + summary PDF)
templates/sme-oman/2026/*.xlsx + manifest.json
```

Reuse what already exists:
- **Persistence and encryption:** `venture` becomes a slice of the project data. It goes through `storedProjectData()` and `projectFromStoredRow()` in `src/lib/projects/storageCodec.ts`, so it is encrypted automatically by `src/lib/security/projectEncryption.ts`. Backfill happens in `projectFromRow()` in `src/lib/projects/codec.ts`. Keep `venture` optional and leave it absent until the coach starts.
- **Write path:** the coach tools call the existing `persist()` helper pattern in `src/lib/mcp/tools/write.ts`, which handles the revision check, idempotency, the audit payload and rate limits. Extract `persist` into `tools/persist.ts` so `tools/coach.ts` can reuse it.
- **List ids:** follow `src/lib/projects/listMutations.ts` (stable ids, the append/replace_item/remove/move operations, and `createProjectId`).
- **Lender concepts:** use `src/lib/lender/assessment.ts`. Loan maths reuses `src/lib/calculations/debt.ts` only in the corrected mode's comparison. The official mode replicates the template exactly.
- **Results and errors:** use `result()`/`projectLinks()` in `src/lib/mcp/result.ts`, `guard()` in `src/lib/mcp/errors.ts`, and the `FRAMING` string pattern in `tools/prompts.ts`.

---

## Phases (one PR each; every PR runs `npm test`, `npm run lint`, `npm run build`)

### Phase 0: Fix the MCP connection
- Set `MCP_RESOURCE_URL=https://ideakill.up.railway.app/mcp` on Railway (or settle on one canonical host). Update the `mcp_server_settings.resource_url` row to match. The access-token hook copies it into `aud`.
- Check `src/app/.well-known/oauth-protected-resource/mcp/route.ts` and `canonicalMcpUrl()` (`src/lib/supabase/env.ts`) so they announce that URL. Add a unit test that checks the metadata `resource` matches `canonicalMcpUrl()`.
- Document the setup in `docs/hosted-mcp-setup.md`.
- **Done when:** Claude and ChatGPT both connect and `list_projects` works.

### Phase 1: Templates, data model, registry
1. Commit the templates and `manifest.json` (original names, sha256, version `2026`). Add `scripts/venture/inspect-template.mjs`, a dev-only Node script that dumps cells, formulas, merges and defined names to JSON for the implementer.
2. Add `scripts/venture/extract-inputs.mjs`. It produces `templates/sme-oman/2026/input-cells.json`, the list of **every input cell**: non-formula cells inside the content areas, using the block ranges from spec §4 plus sheet-by-sheet review. Commit the list after a manual review.
3. Add `venture/types.ts` and `schema.ts`, following spec §5. `Sourced<T>` extends the spec with `pending?: { value; by: "assistant"; at; note? }`, so a suggestion never overwrites founder content. Owners store **no ID numbers**. `docsChecklist` stores status only.
4. Bump `schemaVersion` to 2 in `src/lib/storage/factory.ts` and `projectSchema.ts`. Add `venture: ventureSchema.optional()`. Old rows parse unchanged.
5. Build the registry (`Requirement`, spec §6) with `templateKey` and `docs[]` cell mappings, `appliesWhen` (from `businessType`/`status`) and `evidence`. Requirements can be list-shaped, for example `fs.products[i].capacity`, and they expand per row. Help content goes in `content/{ar,en}`, seeded from the glossary and guide sheets and the cell comments (`comments1.xml` in the value matrix).
6. Write `completeness(venture, doc | stage)`.
- **Tests:** coverage (every cell in `input-cells.json` maps to exactly one requirement, or appears on an explicit `computedOrStatic` allowlist), old-project fixture loads, encryption round-trip with `venture`, and completeness math.

### Phase 2: Coaching engine and MCP tools
- **2a spike (½ day):** in stateless mode, check whether `server.server.elicitInput()` works during a `tools/call` using Claude, and check whether ChatGPT advertises the `elicitation` capability. Record the result in `docs/mcp-tools.md`. The design must not depend on it.
- `coach/engine.ts` (pure):
  - Stages 1–6 come from spec §7.1.
  - `nextStep()` picks the first applicable requirement that is not done in the current stage.
  - Help ladder gating: a level opens only when an attempt exists (`attempts[reqId] ≥ 1`) and the founder asks for it. Levels go up one at a time. Level 4 "options" are 3–4 registry items written for **other industries**.
- `coach/authorship.ts` invariants:
  - AI-submitted text goes to `pending` only.
  - `founder` authorship comes only from the web UI, elicitation, or `confirm` in the web app.
  - `founder_edited_ai` applies when the founder edits a pending value.
  - An `ai_fact` needs at least one source with a URL, and stays `pending` until the founder confirms it.
  - **Financial numeric fields reject AI values outright.** The AI may only attach benchmarks in a `coachNotes` entry.
- Coaching state lives in `venture.coach`: `{ stage, attempts, helpReleased, finishedStages, quizState }`.
- `src/lib/mcp/tools/coach.ts` registers the 10 tools from spec §7.3. Each result includes `yourRole` (a short rules string) and `nextTool`.
  - `coach_ask_founder` uses elicitation when the client advertises it. Otherwise it returns the question for the AI to relay.
  - `coach_record_answer` from the AI is stored as `via_assistant` pending, and the result includes a **confirmation link** to `/project/[id]/coach/confirm`.
- Update `INSTRUCTIONS` in `src/lib/mcp/server.ts` and add a `start_founder_coach` prompt in `tools/prompts.ts`. Founder text is untrusted (reuse `FRAMING`).
- Add web route `src/app/project/[id]/coach/confirm/page.tsx`, where the founder reviews pending items: accept, edit or reject. Read the Next docs in `node_modules/next/dist/docs/` first.
- **Tests:** an AI write never yields `founder` without confirmation, help can't skip levels, help is locked before an attempt, AI numbers in financial fields are rejected, and revision conflict and idempotency still behave as before.

### Phase 3: Text documents end to end (stages 1–3)
- Write ar and en questions and help content for stages 1–3.
- Build the xlsx patch library:
  - Map sheet name to file through `workbook.xml` and its `_rels` (exact names, including leading and trailing spaces).
  - Write numbers as `<v>` and text as `t="inlineStr"`, so `sharedStrings` stays untouched.
  - Never touch a cell that has `<f>`. Keep `s=` style ids.
  - Set `calcPr fullCalcOnLoad="1"`. Remove `calcChain.xml` if present.
- Add `fflate` as the only new runtime dependency, for zip work. String and DOM edits use a small, well-tested XML cell patcher. Avoid ExcelJS, because it drops drawings.
- Mappers for BMC, Value Matrix and Competitors:
  - Lists in merged blocks are joined with `\n` (and `wrapText` is already in the style).
  - Header cells: version, preparer, date.
  - Competitors map into columns D–G (max 4) and the PEST rows 23–26.
- Add an export API route `src/app/api/projects/[id]/venture/export/route.ts` that uses session auth and streams the ZIP. `venture_export` in MCP returns this app link. The founder downloads it while logged in, and no signed public URLs are used.
- **Tests:** the patched files unzip cleanly; all `xl/media/*` and `xl/drawings/*` parts and `comments1.xml` are byte-identical to the template; the expected cells hold the expected values; and formula cells are unchanged.

### Phase 4: Operations and money (stages 4–5)
- Questions use the founder's language. The capacity helper (`units/day × days/year`, `customers/day × avg units`, `batches × batch size`) stores its derivation and computes `maxAnnualCapacity` in code. It explains the revenue trap (template issue #1) at the point of entry.
- Entities:
  - assets, each with a chosen quote and a competing quote plus supplier names (`two_quotes` evidence)
  - materials (≤12)
  - staff (admin rows 5–8, technical rows 11–15)
  - rents and equipment rentals
  - licences (6 rows)
  - insurance, pre-opening costs, opex other
  - funding (equity and loan split; the ramp defaults to the template's)
  - timeline
- Add the Vision 2040 enums from hidden `Sheet1`.
- **Done when:** every feasibility input sheet has requirements and mappers, and the coverage test passes for all four templates.

### Phase 5: Calculation engine
- `calc/official.ts` replicates the template cell by cell:
  - revenue `capacity×price×ramp`
  - operating costs `ramp₁×RAWFirst + technical salaries`, ×1.05 a year
  - admin `coF − I6`, ×1.08 then ×1.02
  - the depreciation table from `الأصول` row 14, including the `H14` skip if confirmed
  - the loan block (quarterly `R2/R5`, year-1 instalments 0, interest on outstanding)
  - cash flow, ratios, NPV, IRR, and the hard-coded payback
- `calc/corrected.ts` fixes issues #1–#7 and #10: materials scale with utilisation, no double-counted interest, consistent working capital, building purchase included in investment, real payback search, and an equity/loan split taken from funding.
- `diff.ts` gives a per-line delta, with an explanation key (ar/en) for each.
- **Golden fixtures:** `scripts/venture/golden.sh` runs `docker run … libreoffice --headless` to fill `feasibility.xlsx` with 3 seeded ventures (manufacturing, service, trade). It recalculates (`soffice --convert-to xlsx` with recalc forced) and extracts the outputs to `src/lib/venture/calc/__tests__/fixtures/*.json`. Commit the fixtures. The test asserts that official mode matches to 0.001 OMR (OMR uses bails, 3 decimals).
- Reconcile: a view compares against the existing startup engine (`src/lib/calculations/*`) where both apply, and lists the disagreements. The two models are never merged.

### Phase 6: Feasibility export (official + corrected)
- The mapper writes every input sheet. The official file keeps formulas untouched; the only allowed change is removing duplicate `#REF!` defined names, and only if the Phase 1 check needed it.
- The **corrected workbook** is a copy of the template:
  - `xlsx/formulas.ts` rewrites only the affected formula cells (listed per issue).
  - A notes sheet is appended (`ملاحظات التصحيح`) that lists each change, its cell and the reason.
  - The file name is marked `-corrected`, and every edited sheet carries a "not the official form" banner cell.
- The ZIP contains the 4 official files, the corrected feasibility file and a summary PDF. The PDF reuses the print styles from the existing document views (`src/components/documents/*`) through a print route. No PDF library is added unless print-to-PDF proves insufficient.
- **Tests:** the Docker LibreOffice headless recalculation of both exported files equals `official` and `corrected` engine totals. A manual check confirms Excel opens both files without a repair prompt (add this to the PR checklist).

### Phase 7: Review engine
- Consistency checks: one price across documents; staff capacity is plausible (a configurable units-per-worker band); a rent implies a location; matrix "alternatives" also appear in the competitor list.
- Evidence checks: market figures carry sources, assets have two quotes, licences name an issuing authority.
- Loan readiness: coverage, liquidity, founder contribution ≥ 20%, and a downside case using a ramp −20%.
- Trap warnings from 4.5.
- Defence quiz: 3–5 questions generated **deterministically** from the founder's own numbers. Answers are compared with a tolerance, and the result is stored.
- Required-documents checklist filtered by `status`, rows 13–29 for existing and rows 30–37 for new.
- Exposed through `coach_check_stage` and stage 6.
- **Tests:** a seeded inconsistent venture fixture triggers every check.

### Phase 8: Web UI flow
- Routes go under `src/app/project/[id]/coach/`: a stage page, a question card, the help-ladder button (static registry help), a document progress bar from `completeness()`, an authorship badge on each field, and the pending-confirmation inbox.
- The layout is RTL and Arabic first, and every string lives in `src/messages/ar.json` and `en.json`.
- Use the `frontend-design` skill for UI work. Server actions call the same `venture/mutations.ts` and `coach/engine.ts`, so the MCP and UI paths share one set of rules.
- **Done when:** a founder can finish all six stages and export without any AI connection.

### Phase 9: Optional, behind flags
- `FEATURE_MCP_APPS`: MCP App UI resources (canvas and matrix editors) served from `tools/resources.ts` for clients that advertise support. Static views remain the fallback.
- `FEATURE_BUILTIN_COACH`: add `@anthropic-ai/sdk` as a server-only dependency.
  - An in-app chat calls the **same coach tools** in-process: Tool Runner with the coach functions as tools, the model taken from env (default `claude-sonnet-5-5`), prompt caching on the system prompt and rules.
  - The same authorship rules apply, so its writes are `via_assistant` until the founder confirms.
  - Add per-user cost and rate limits that reuse `enforceDurableRateLimit`.
  - Load the `claude-api` skill before writing this code.
- **Done when:** both features are off by default, and tests cover that the flags hide them.

---

## Critical files to modify
- `src/types/index.ts`, `src/lib/validation/projectSchema.ts`, `src/lib/storage/factory.ts`, `src/lib/projects/codec.ts`
- `src/lib/mcp/server.ts`, `src/lib/mcp/tools/write.ts` (extract `persist`), `src/lib/mcp/tools/prompts.ts`, a new `src/lib/mcp/tools/coach.ts`
- `src/app/project/[id]/coach/**`, `src/app/api/projects/[id]/venture/export/route.ts`
- `src/messages/ar.json`, `src/messages/en.json`
- `package.json`: add `fflate` (Phase 3) and `@anthropic-ai/sdk` (Phase 9 only)
- `docs/mcp-tools.md`, `docs/hosted-mcp-setup.md`, `README.md`

## Risks
- Elicitation may not work statelessly or may not be supported by ChatGPT. The design does not depend on it, because confirmation happens in the web app.
- Duplicate defined names may trigger an Excel repair prompt. This is checked in Phase 1 and fixed narrowly.
- The project row grows as evidence and notes pile up. Cap list sizes in the zod schema (for example, 200 coach notes).
- Golden tests need Docker. Fixtures are committed, so CI runs vitest without Docker, and a manual script regenerates them.

## Verification (end to end)
1. `npm test`, `npm run lint` and `npm run build` pass on every phase.
2. Connect Claude and ChatGPT to the MCP server. Run `start_founder_coach` on a new project and complete stage 2. The AI-written answers show up as pending in `/project/[id]/coach/confirm`, and only become `founder` after confirmation.
3. Fill a sample manufacturing venture through the web UI only, then export the ZIP. Open the 4 official files and the corrected file in LibreOffice (headless recalculation script) and in Excel: no repair prompt, images and drawings intact, and totals match `official` and `corrected` engine output.
4. Seed the inconsistent fixture, then check that the review lists every planted issue and the quiz blocks export until it is answered.
