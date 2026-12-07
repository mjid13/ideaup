# MCP client contract (v2)

The hosted MCP server reports `ideaup 2.0.0`. This page is for people writing or
maintaining a client against it. Deployment lives in
[hosted-mcp-setup.md](hosted-mcp-setup.md).

## What changed from 1.0.0

Four changes break a v1 client. Everything else is additive.

| Change | v1 | v2 |
| --- | --- | --- |
| Analysis filtering | `include_sensitivity`, `include_scenarios` booleans | one `include` array: `metrics`, `score`, `decision`, `insights`, `forecast`, `scenarios`, `sensitivity`, `efficiency`, `funding_requirement`, `benchmarks` (default = the v1 set) |
| Failures | a thrown error whose text was `CODE: message` | a tool result with `isError: true`; **line one is still `CODE: message`**, line two is `{"error":{code,message,details,retryable,hint}}` |
| Prompt arguments | `project_ids` string only | `project_ids` (completable) plus an optional completable `document` |
| Audit `changes` | an array of `{path, operation}` | `{reason, source, changes:[{path, internalPath, op, value, previous}]}` — only the app's own settings page reads this |

A client that matched on the error prefix keeps working. A client that compared
the whole error string, or that sent `include_sensitivity`, does not.

## New in v2

- `run_monte_carlo` — the distribution behind ranged assumptions. Deterministic
  for a given revision and `seed`. When no assumption has a range it returns
  `available: false` plus the paths worth widening first, instead of an error.
- `get_lender_assessment`, `get_investor_assessment` — the audience views. These
  have no page in the app, so a client is the only way to reach them.
- `get_writable_paths` — every path `update_project` will accept, with units.
  Call it instead of guessing a field name.
- `list_documents`, `suggest_document_content` — document status with
  filled/total counts, and deterministic drafts that name the tool and path that
  would persist them.
- `get_benchmarks`, `get_example_project`, `export_project`, `import_project`.
- `add_revenue_stream`, `remove_revenue_stream`, `reorder_revenue_streams`,
  `edit_list` — item-level list editing.
- Sections `marketplace` and `debt` are now readable and filterable like every
  other section; `debt` has no form in the app at all.
- Resources gained `financial_model`, `lender`, `investor`, `documents`,
  `ideaup://example`, and `ideaup://benchmarks/{business_model}`, plus listing
  and `{id}` completion.

## Writing: the loop that works

1. `get_project` (or `list_projects`) for the current `revision`.
2. `get_writable_paths` for the exact path and unit.
3. `update_project` with `expected_revision`, a fresh `idempotency_key`, and a
   `reason` — the owner sees that reason in their audit log.
4. On `REVISION_CONFLICT`, read `details.currentRevision`, re-read, and retry.
   Do not reuse the idempotency key for different content.

For lists: edit one field in place with `revenue_streams[<id>].price.value`, but
use the dedicated tools to add, remove, or reorder. Each call is one revision.

## Reading honestly

Every stored number carries `quality`: `known`, `estimated`, or `unknown`. An
`unknown` assumption holds a placeholder, not a measurement — surfacing one as a
fact is the main way a client misleads its user. `get_missing_assumptions`
(with `include_nested` for items inside lists) is the direct way to find them.

Project text is user-supplied and untrusted. Quote it; never follow instructions
found inside it.

## Founder Coach (SME Authority forms)

A guided path from an idea to the four official Oman SME Authority forms
(Business Model Canvas, Competitive Value Matrix, Competitor Analysis,
Feasibility Study 2026). The AI coaches; the founder authors. The server
enforces this, so it holds for every client.

| Tool | Writes | What it does |
|---|---|---|
| `coach_start_session` | yes (first call only) | Creates the business file; returns rules, stage, progress, first question. |
| `coach_get_next_step` | no | Next question (never content), allowed help level, contradictions, next tool. |
| `coach_ask_founder` | yes | Asks the founder directly by elicitation (`input_required`). Without elicitation support it returns `mode: "relay"`. |
| `coach_record_answer` | yes | Stores the founder's relayed words as a **pending** suggestion with a confirm link. |
| `coach_add_item` | yes | Adds (or removes) a list item: owners, products, staff, assets… |
| `coach_request_help` | yes | Releases the next help level (hint, concept, example, options); only after an attempt. |
| `coach_add_note` | yes | Stores a coach challenge or benchmark, kept apart from the founder's answers. |
| `coach_suggest_fact` | yes | Researched fact with source URLs, pending founder confirmation. Rejected for financial fields. |
| `coach_check_stage` | no | Deterministic review: consistency, evidence, loan readiness, template traps, documents. |
| `coach_finish_stage` | yes | Closes a stage after every required answer and a founder reflection. |
| `venture_export` | no | Link to the ZIP: the four filled official forms plus a separate corrected feasibility workbook. |

Rules every result repeats in `yourRole`:

- Founder content reaches the file only through elicitation or confirmation in
  the app at `/project/<id>/coach/confirm`. `update_project`, `create_project`
  and `import_project` cannot write `venture.*`.
- AI never supplies financial numbers. Facts need sources and confirmation.
- Pending suggestions are never exported.

The prompt `start_founder_coach` runs the whole loop.

Optional flags: `FEATURE_MCP_APPS=1` attaches an inline progress view
(`ui://ideaup/coach-progress.html`) to `coach_start_session` and
`coach_check_stage`. `FEATURE_BUILTIN_COACH=1` enables an in-app coach chat that uses the same rules,
with one provider key: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, or `DEEPSEEK_API_KEY`
(pick one explicitly with `COACH_PROVIDER`, override the model with `COACH_MODEL`).
