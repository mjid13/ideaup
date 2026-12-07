/**
 * Founder actions from the web app (signed-in session = the founder). The
 * same pure mutations the MCP tools use, on the founder channel.
 */
import { z } from "zod";
import { emptyVenture } from "./access";
import { FIELD_BY_KEY, LIST_BY_KEY } from "./catalog";
import { finishStage, goToStage, requestHelp, type HelpRelease } from "./coach/engine";
import {
  VentureRuleError, addEvidence, addItem, confirmPending, moveItem, recordAnswer, rejectPending, removeItem, setDocStatus,
} from "./mutations";
import { answerQuiz, startQuiz } from "./review";
import { sourceSchema } from "./schema";
import { STAGES, type Venture } from "./types";

const key = z.string().refine((k) => FIELD_BY_KEY.has(k), "Unknown field.");
const list = z.string().refine((k) => LIST_BY_KEY.has(k), "Unknown list.");
const itemId = z.string().min(1).max(80).optional();
const value = z.union([z.string().max(4000), z.number().finite(), z.boolean(), z.array(z.string().max(1000)).max(40)]);

export const ventureActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("start") }),
  z.object({ type: z.literal("answer"), key, itemId, value, sources: z.array(sourceSchema).max(10).optional() }),
  z.object({ type: z.literal("confirm"), key, itemId, editedValue: value.optional() }),
  z.object({ type: z.literal("reject"), key, itemId }),
  z.object({ type: z.literal("addItem"), list }),
  z.object({ type: z.literal("removeItem"), list, itemId: z.string().min(1).max(80) }),
  z.object({ type: z.literal("moveItem"), list, itemId: z.string().min(1).max(80), toIndex: z.number().int().min(0).max(100) }),
  z.object({ type: z.literal("help"), key }),
  z.object({ type: z.literal("finishStage"), stage: z.enum(STAGES), reflection: z.string().min(20).max(4000) }),
  z.object({ type: z.literal("goToStage"), stage: z.enum(STAGES) }),
  z.object({ type: z.literal("docStatus"), docId: z.string().min(1).max(80), status: z.enum(["missing", "ready", "not_applicable"]) }),
  z.object({
    type: z.literal("addEvidence"), kind: z.enum(["interview", "quote", "price_check", "survey", "document", "other"]),
    summary: z.string().min(1).max(4000), date: z.string().max(40).optional(), supports: z.array(z.string().max(200)).max(50),
  }),
  z.object({ type: z.literal("resolveNote"), noteId: z.string().min(1).max(80) }),
  z.object({ type: z.literal("startQuiz") }),
  z.object({ type: z.literal("answerQuiz"), questionId: z.string().min(1).max(40), value: z.number().finite() }),
]);

export type VentureAction = z.infer<typeof ventureActionSchema>;

export interface ActionOutcome { venture: Venture; help?: HelpRelease; itemId?: string }

export function applyVentureAction(current: Venture | undefined, action: VentureAction): ActionOutcome {
  if (action.type === "start") return { venture: current ?? emptyVenture() };
  if (!current) throw new VentureRuleError("not_started", "The founder coach has not started.");
  const v = current;
  switch (action.type) {
    case "answer": return { venture: recordAnswer(v, { key: action.key, itemId: action.itemId }, action.value, { channel: "founder", sources: action.sources }) };
    case "confirm": return { venture: confirmPending(v, { key: action.key, itemId: action.itemId }, { editedValue: action.editedValue }) };
    case "reject": return { venture: rejectPending(v, { key: action.key, itemId: action.itemId }) };
    case "addItem": { const added = addItem(v, action.list); return { venture: added.venture, itemId: added.itemId }; }
    case "removeItem": return { venture: removeItem(v, action.list, action.itemId) };
    case "moveItem": return { venture: moveItem(v, action.list, action.itemId, action.toIndex) };
    case "help": { const released = requestHelp(v, action.key); return { venture: released.venture, help: released.help }; }
    case "finishStage": return { venture: finishStage(v, action.stage, action.reflection, "founder") };
    case "goToStage": return { venture: goToStage(v, action.stage) };
    case "docStatus": return { venture: setDocStatus(v, action.docId, action.status) };
    case "addEvidence": return { venture: addEvidence(v, { kind: action.kind, summary: action.summary, date: action.date, supports: action.supports }) };
    case "resolveNote": {
      const next = structuredClone(v);
      const note = next.coachNotes.find((n) => n.id === action.noteId);
      if (!note) throw new VentureRuleError("note_not_found", "No such note.");
      note.resolved = true;
      return { venture: next };
    }
    case "startQuiz": return { venture: startQuiz(v) };
    case "answerQuiz": return { venture: answerQuiz(v, action.questionId, action.value) };
  }
}
