/**
 * Founder Coach tools. The server — not the prompt — enforces the coaching
 * rules: founder answers arrive only by elicitation or confirmation in the app,
 * help unlocks one level at a time after an attempt, and AI facts need sources.
 * Every result repeats `yourRole` to resist instruction drift.
 */
import { z } from "zod";
import { acceptedContent, inputRequired, type McpServer } from "@modelcontextprotocol/server";
import { DomainError } from "@/lib/projects/errors";
import type { Project } from "@/types";
import { emptyVenture } from "@/lib/venture/access";
import { FIELD_BY_KEY, LIST_BY_KEY, helpFor, isNumericKind } from "@/lib/venture/catalog";
import { YOUR_ROLE, finishStage, nextStep, requestHelp, sessionSummary, STAGE_TITLES } from "@/lib/venture/coach/engine";
import {
  VentureRuleError, addCoachNote, addItem, pendingItems, recordAnswer, removeItem, suggestFact, type FieldRef,
} from "@/lib/venture/mutations";
import { completeness } from "@/lib/venture/requirements";
import { reviewVenture } from "@/lib/venture/review";
import { STAGES, type StageId, type Venture } from "@/lib/venture/types";
import { canonicalMcpUrl } from "@/lib/supabase/env";
import type { McpToolContext } from "../context";
import { guard } from "../errors";
import { result } from "../result";
import { commitProjectMutation } from "./persist";
import { jsonOutput, projectId, readOnly, writeHints } from "./shared";
import { coachAppMeta, registerCoachApp } from "./coachApp";

const guards = {
  expected_revision: z.number().int().positive(),
  idempotency_key: z.string().min(8).max(200),
};
const fieldKey = z.string().min(3).max(80).refine((k) => FIELD_BY_KEY.has(k), "Unknown field key; use the key from coach_get_next_step.");
const itemId = z.string().min(1).max(80).optional();
const stage = z.enum(STAGES);
const source = z.object({ label: z.string().min(1).max(300), url: z.url({ protocol: /^https?$/ }).max(2000).optional(), note: z.string().max(500).optional() });

export function appBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "");
  return configured || canonicalMcpUrl().replace(/\/mcp$/, "");
}

export function coachLinks(projectIdValue: string) {
  const base = `${appBaseUrl()}/project/${projectIdValue}/coach`;
  return { coach: base, confirm: `${base}/confirm`, export: `${appBaseUrl()}/api/projects/${projectIdValue}/venture/export` };
}

function requireVenture(project: Project): Venture {
  if (!project.venture) throw new DomainError("VALIDATION_FAILED", "The founder coach has not started for this project.", { hint: "Call coach_start_session first." });
  return project.venture;
}

function ruled<T>(fn: () => T): T {
  try {
    return fn();
  } catch (error) {
    if (error instanceof VentureRuleError) throw new DomainError("VALIDATION_FAILED", error.message, { rule: error.rule });
    throw error;
  }
}

function coachResult(project: Project, data: Record<string, unknown>, summary: string) {
  return result({ yourRole: YOUR_ROLE, revision: project.revision, ...data }, summary, { meta: { "ideaup/revision": project.revision } });
}

/** Elicitation is only possible on 2026-era requests whose client declared it. */
function canElicit(ctx: unknown): boolean {
  const req = (ctx as { mcpReq?: { envelope?: { clientCapabilities?: { elicitation?: unknown } } } })?.mcpReq;
  return !!req?.envelope?.clientCapabilities?.elicitation;
}

function inputResponses(ctx: unknown): Record<string, unknown> | undefined {
  return (ctx as { mcpReq?: { inputResponses?: Record<string, unknown> } })?.mcpReq?.inputResponses;
}

function elicitSchema(key: string): Record<string, unknown> {
  const def = FIELD_BY_KEY.get(key)!;
  const title = def.question.ar;
  if (def.enumValues) return { type: "object", properties: { answer: { type: "string", title, enum: [...def.enumValues] } }, required: ["answer"] };
  if (isNumericKind(def.kind)) return { type: "object", properties: { answer: { type: "number", title, minimum: 0 } }, required: ["answer"] };
  return { type: "object", properties: { answer: { type: "string", title, maxLength: 4000 } }, required: ["answer"] };
}

const answerSchema = z.object({ answer: z.union([z.string(), z.number()]) });

export function registerCoachTools(server: McpServer, ctx: McpToolContext) {
  registerCoachApp(server);
  const appMeta = coachAppMeta();
  async function mutate(input: {
    projectId: string; expectedRevision: number; idempotencyKey: string; reason: string; operation?: string;
    change: (v: Venture) => Venture; paths: string[];
  }) {
    const { updated } = await commitProjectMutation(ctx, {
      projectId: input.projectId, expectedRevision: input.expectedRevision, idempotencyKey: input.idempotencyKey,
      reason: input.reason, operation: input.operation,
      apply: (previous) => {
        const venture = ruled(() => input.change(requireVenture(previous)));
        return { project: { ...previous, venture }, diff: input.paths.map((path) => ({ path: `venture.${path}`, value: null })) };
      },
    });
    return updated;
  }

  server.registerTool("coach_start_session", {
    title: "Start or resume the founder coach",
    description: "Create (or resume) the founder's business file for the four SME Authority documents (Business Model Canvas, Value Matrix, Competitor Analysis, Feasibility Study 2026). Returns the coaching rules, the current stage, progress per document, and the first question. Revision and idempotency key are needed only when the session does not exist yet.",
    inputSchema: projectId.extend({ expected_revision: guards.expected_revision.optional(), idempotency_key: guards.idempotency_key.optional() }),
    ...(appMeta ? { _meta: appMeta } : {}),
    outputSchema: jsonOutput, annotations: writeHints,
  }, guard(async ({ project_id, expected_revision, idempotency_key }, extra) => {
    let project = await ctx.readProject(project_id);
    if (!project.venture) {
      if (!expected_revision || !idempotency_key) {
        return coachResult(project, { started: false, needs: "Call again with expected_revision and idempotency_key to create the business file." }, "Coach not started yet.");
      }
      const { updated } = await commitProjectMutation(ctx, {
        projectId: project_id, expectedRevision: expected_revision, idempotencyKey: idempotency_key,
        reason: "Start founder coach", operation: "create",
        apply: (previous) => ({ project: { ...previous, venture: emptyVenture() }, diff: [{ path: "venture", value: null }] }),
      });
      project = updated;
    }
    const v = project.venture!;
    return coachResult(project, {
      started: true, ...sessionSummary(v), links: coachLinks(project_id),
      stages: STAGES.map((s) => ({ id: s, title: STAGE_TITLES[s] })),
      elicitation: canElicit(extra) ? "supported: use coach_ask_founder" : "not available: relay questions in chat, then coach_record_answer; the founder confirms at links.confirm",
    }, "Coach session ready.");
  }));

  server.registerTool("coach_get_next_step", {
    title: "Next coaching step",
    description: "The next question for the founder (never content to write), the help level they may request, contradictions found so far, and which tool to call next.",
    inputSchema: projectId.extend({ stage: stage.optional() }),
    outputSchema: jsonOutput, annotations: readOnly,
  }, guard(async ({ project_id, stage: requested }) => {
    const project = await ctx.readProject(project_id);
    const v = requireVenture(project);
    const step = nextStep(v, requested ?? v.coach.stage);
    const review = reviewVenture(v);
    const key = step.kind === "question" ? step.key : undefined;
    const released = key ? v.coach.helpReleased[key] ?? 0 : 0;
    const nextTool = step.kind === "question" ? "coach_ask_founder"
      : step.kind === "add_item" ? "coach_add_item"
      : step.kind === "finish_stage" ? "coach_finish_stage (ask the founder for a reflection first)"
      : "coach_check_stage, then venture_export";
    return coachResult(project, {
      step,
      founderAnswer: key ? v.fields[key]?.value : undefined,
      help: key && released > 0 ? { releasedLevel: released, content: helpFor(FIELD_BY_KEY.get(key)!) } : undefined,
      contradictions: review.issues.filter((i) => i.category === "consistency" && (!key || i.keys.includes(key))).map((i) => i.message),
      pendingConfirmations: pendingItems(v).length,
      nextTool,
    }, "Next step.");
  }));

  server.registerTool("coach_ask_founder", {
    title: "Ask the founder directly",
    description: "Ask one question so the answer reaches the business file straight from the founder (MCP elicitation). If the client cannot elicit, the result says so: ask in chat and use coach_record_answer.",
    inputSchema: projectId.extend({ ...guards, key: fieldKey, item_id: itemId }),
    outputSchema: jsonOutput, annotations: writeHints,
  }, guard(async ({ project_id, expected_revision, idempotency_key, key, item_id }, extra) => {
    const def = FIELD_BY_KEY.get(key)!;
    const accepted = acceptedContent(inputResponses(extra), "answer", answerSchema);
    if (accepted) {
      const updated = await mutate({
        projectId: project_id, expectedRevision: expected_revision, idempotencyKey: idempotency_key,
        reason: "Founder answered via elicitation", paths: [key],
        change: (v) => recordAnswer(v, { key, itemId: item_id }, accepted.answer, { channel: "founder" }),
      });
      return coachResult(updated, { recorded: "founder", key, next: nextStep(updated.venture!) }, "Founder answer recorded.");
    }
    if (canElicit(extra)) {
      return inputRequired({
        inputRequests: { answer: inputRequired.elicit({ message: `${def.question.ar}\n${def.question.en}`, requestedSchema: elicitSchema(key) as never }) },
      });
    }
    return result({
      yourRole: YOUR_ROLE, mode: "relay", key, question: def.question,
      instructions: "This client cannot collect answers directly. Ask the question in chat in the founder's language, wait for their own answer, then call coach_record_answer with their words. It stays pending until they confirm it in the app.",
      confirmUrl: coachLinks(project_id).confirm,
    }, "Relay the question.");
  }));

  server.registerTool("coach_record_answer", {
    title: "Record the founder's relayed answer",
    description: "Store what the founder said in chat for one field. Stored as a pending suggestion (via_assistant) until the founder confirms or edits it in the app — it never counts as founder content on your word alone.",
    inputSchema: projectId.extend({ ...guards, key: fieldKey, item_id: itemId, value: z.union([z.string().max(4000), z.number(), z.array(z.string().max(1000)).max(40)]), note: z.string().max(500).optional() }),
    outputSchema: jsonOutput, annotations: writeHints,
  }, guard(async ({ project_id, expected_revision, idempotency_key, key, item_id, value, note }) => {
    const updated = await mutate({
      projectId: project_id, expectedRevision: expected_revision, idempotencyKey: idempotency_key,
      reason: "Assistant relayed founder answer", paths: [key],
      change: (v) => recordAnswer(v, { key, itemId: item_id }, value, { channel: "assistant", note }),
    });
    return coachResult(updated, {
      recorded: "pending", key, confirmUrl: coachLinks(project_id).confirm,
      reminder: "Tell the founder to confirm it in the app. Continue with coach_get_next_step.",
    }, "Answer stored as pending.");
  }));

  server.registerTool("coach_add_item", {
    title: "Add a list item",
    description: `Add an empty item to a list (${[...LIST_BY_KEY.keys()].join(", ")}), then ask its fields one by one. Or remove one with remove_item_id.`,
    inputSchema: projectId.extend({ ...guards, list: z.enum([...LIST_BY_KEY.keys()] as [string, ...string[]]), remove_item_id: itemId }),
    outputSchema: jsonOutput, annotations: writeHints,
  }, guard(async ({ project_id, expected_revision, idempotency_key, list, remove_item_id }) => {
    let created = "";
    const updated = await mutate({
      projectId: project_id, expectedRevision: expected_revision, idempotencyKey: idempotency_key,
      reason: remove_item_id ? `Remove ${list} item` : `Add ${list} item`, operation: remove_item_id ? "remove" : "append", paths: [`lists.${list}`],
      change: (v) => {
        if (remove_item_id) return removeItem(v, list, remove_item_id);
        const added = addItem(v, list);
        created = added.itemId;
        return added.venture;
      },
    });
    return coachResult(updated, { list, itemId: created || undefined, removed: remove_item_id, next: nextStep(updated.venture!) }, "List updated.");
  }));

  server.registerTool("coach_request_help", {
    title: "Release the next help level",
    description: "Only after the founder attempted the question and asked for help. Levels: 1 hint, 2 concept, 3 example from another industry, 4 options to react to. One level per call; levels can't be skipped.",
    inputSchema: projectId.extend({ ...guards, key: fieldKey }),
    outputSchema: jsonOutput, annotations: writeHints,
  }, guard(async ({ project_id, expected_revision, idempotency_key, key }) => {
    let help: unknown;
    const updated = await mutate({
      projectId: project_id, expectedRevision: expected_revision, idempotencyKey: idempotency_key,
      reason: "Help level released", paths: [`coach.helpReleased.${key}`],
      change: (v) => {
        const released = requestHelp(v, key);
        help = released.help;
        return released.venture;
      },
    });
    return coachResult(updated, { key, help, reminder: "Share this help, then let the founder answer in their own words." }, "Help released.");
  }));

  server.registerTool("coach_add_note", {
    title: "Add a coach note",
    description: "Store your challenge, question, benchmark, or observation. Notes are kept apart from the founder's answers and never exported as founder content.",
    inputSchema: projectId.extend({
      ...guards, kind: z.enum(["challenge", "question", "benchmark", "observation"]), text: z.string().min(1).max(4000),
      target: z.string().max(200).optional(), sources: z.array(source).max(10).optional(),
    }),
    outputSchema: jsonOutput, annotations: writeHints,
  }, guard(async ({ project_id, expected_revision, idempotency_key, kind, text, target, sources }) => {
    const updated = await mutate({
      projectId: project_id, expectedRevision: expected_revision, idempotencyKey: idempotency_key,
      reason: "Coach note", paths: ["coachNotes"], operation: "append",
      change: (v) => addCoachNote(v, { kind, text, target, sources }),
    });
    return coachResult(updated, { stored: true }, "Note stored.");
  }));

  server.registerTool("coach_suggest_fact", {
    title: "Suggest a researched fact",
    description: "Propose a researched, sourced fact for a fact field (market demand, imports, supply, competitor details, licence authority). Needs at least one source URL. Never for financial numbers or the founder's judgment. Pending until the founder confirms.",
    inputSchema: projectId.extend({
      ...guards, key: fieldKey, item_id: itemId, value: z.union([z.string().max(4000), z.number()]),
      sources: z.array(source).min(1).max(10), note: z.string().max(500).optional(),
    }),
    outputSchema: jsonOutput, annotations: writeHints,
  }, guard(async ({ project_id, expected_revision, idempotency_key, key, item_id, value, sources, note }) => {
    const ref: FieldRef = { key, itemId: item_id };
    const updated = await mutate({
      projectId: project_id, expectedRevision: expected_revision, idempotencyKey: idempotency_key,
      reason: "AI research fact suggested", paths: [key],
      change: (v) => suggestFact(v, ref, value, sources, { note }),
    });
    return coachResult(updated, { pending: true, key, confirmUrl: coachLinks(project_id).confirm }, "Fact stored for confirmation.");
  }));

  server.registerTool("coach_check_stage", {
    title: "Check a stage",
    description: "Deterministic checks: stage progress, consistency, evidence gaps, loan readiness, template traps, and the required-documents checklist.",
    inputSchema: projectId.extend({ stage: stage.optional() }),
    ...(appMeta ? { _meta: appMeta } : {}),
    outputSchema: jsonOutput, annotations: readOnly,
  }, guard(async ({ project_id, stage: requested }) => {
    const project = await ctx.readProject(project_id);
    const v = requireVenture(project);
    const target: StageId = requested ?? v.coach.stage;
    const progress = completeness(v);
    const review = reviewVenture(v);
    const relevant = target === "review" ? review.issues
      : target === "money" ? review.issues.filter((i) => i.category !== "documents")
      : review.issues.filter((i) => i.category === "consistency" || i.category === "evidence");
    return coachResult(project, { stage: target, stageProgress: progress.stages[target], documents: progress.docs, issues: relevant, loan: review.loan, quizPassed: review.quizPassed }, "Stage checked.");
  }));

  server.registerTool("coach_finish_stage", {
    title: "Finish a stage",
    description: "Close a stage once every required answer is in. Requires the founder's reflection in their own words (what they learned, what still worries them). Returns progress per document.",
    inputSchema: projectId.extend({ ...guards, stage, reflection: z.string().min(20).max(4000) }),
    outputSchema: jsonOutput, annotations: writeHints,
  }, guard(async ({ project_id, expected_revision, idempotency_key, stage: target, reflection }) => {
    const updated = await mutate({
      projectId: project_id, expectedRevision: expected_revision, idempotencyKey: idempotency_key,
      reason: `Finish stage ${target}`, paths: ["coach.stage", "reflections"],
      change: (v) => finishStage(v, target, reflection, "assistant"),
    });
    return coachResult(updated, { finished: target, ...sessionSummary(updated.venture!) }, "Stage finished.");
  }));

  server.registerTool("venture_export", {
    title: "Export the official documents",
    description: "Download link for a ZIP of the four filled SME Authority templates (formulas untouched) plus a separate corrected feasibility workbook. The founder downloads it while signed in.",
    inputSchema: projectId,
    outputSchema: jsonOutput, annotations: readOnly,
  }, guard(async ({ project_id }) => {
    const project = await ctx.readProject(project_id);
    const v = requireVenture(project);
    const review = reviewVenture(v);
    return coachResult(project, {
      downloadUrl: coachLinks(project_id).export,
      documents: completeness(v).docs,
      blockingIssues: review.blocking.map((i) => i.message),
      quizPassed: review.quizPassed,
      pendingConfirmations: pendingItems(v).length,
      note: "Pending suggestions are not exported until the founder confirms them.",
    }, "Export ready.");
  }));
}
