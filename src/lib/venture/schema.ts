import { z } from "zod";
import { STAGES, TEMPLATE_KEYS } from "./types";

/** Caps keep the single encrypted project row bounded. */
export const VENTURE_LIMITS = {
  textLength: 4000,
  listValueItems: 40,
  listItems: 40,
  fieldsPerItem: 40,
  fields: 600,
  sources: 10,
  coachNotes: 300,
  evidence: 200,
  reflections: 30,
} as const;

const iso = z.iso.datetime({ offset: true });

export const sourceSchema = z.object({
  label: z.string().min(1).max(300),
  url: z.url({ protocol: /^https?$/ }).max(2000).optional(),
  note: z.string().max(1000).optional(),
});

export const fieldValueSchema = z.union([
  z.string().max(VENTURE_LIMITS.textLength),
  z.number().finite(),
  z.boolean(),
  z.array(z.string().max(1000)).max(VENTURE_LIMITS.listValueItems),
]);

const qualitySchema = z.enum(["known", "estimated", "unknown"]);
const authorSchema = z.enum(["founder", "founder_edited_ai", "ai_fact", "document", "computed"]);

export const pendingSchema = z.object({
  value: fieldValueSchema,
  kind: z.enum(["via_assistant", "ai_fact"]),
  sources: z.array(sourceSchema).max(VENTURE_LIMITS.sources).optional(),
  note: z.string().max(1000).optional(),
  at: iso,
});

export const fieldSlotSchema = z.object({
  value: fieldValueSchema.optional(),
  author: authorSchema.optional(),
  quality: qualitySchema.optional(),
  sources: z.array(sourceSchema).max(VENTURE_LIMITS.sources).optional(),
  confirmedByFounder: z.boolean().optional(),
  updatedAt: iso,
  pending: pendingSchema.optional(),
});

const fieldMap = z.record(z.string().min(1).max(120), fieldSlotSchema);

export const listItemSchema = z.object({
  id: z.string().min(1).max(80),
  fields: fieldMap.refine((f) => Object.keys(f).length <= VENTURE_LIMITS.fieldsPerItem, "Too many fields."),
});

const stageSchema = z.enum(STAGES);

export const coachStateSchema = z.object({
  stage: stageSchema,
  attempts: z.record(z.string(), z.number().int().nonnegative()),
  helpReleased: z.record(z.string(), z.number().int().min(0).max(4)),
  finishedStages: z.array(stageSchema),
  quiz: z.object({
    questions: z.array(z.object({
      id: z.string(), key: z.string(), expected: z.number(), tolerancePct: z.number().nonnegative(),
    })).max(10),
    answers: z.record(z.string(), z.object({ value: z.number(), correct: z.boolean(), at: iso })),
    passedAt: iso.optional(),
  }).optional(),
});

export const ventureSchema = z.object({
  templateKey: z.enum(TEMPLATE_KEYS),
  createdAt: iso,
  fields: fieldMap.refine((f) => Object.keys(f).length <= VENTURE_LIMITS.fields, "Too many fields."),
  lists: z.record(z.string().min(1).max(80), z.array(listItemSchema).max(VENTURE_LIMITS.listItems)),
  coach: coachStateSchema,
  reflections: z.array(z.object({
    id: z.string(), stage: stageSchema, text: z.string().min(1).max(VENTURE_LIMITS.textLength), at: iso,
    via: z.enum(["founder", "assistant"]).optional(),
  })).max(VENTURE_LIMITS.reflections),
  coachNotes: z.array(z.object({
    id: z.string(),
    target: z.string().max(200).optional(),
    kind: z.enum(["challenge", "question", "benchmark", "observation"]),
    text: z.string().min(1).max(VENTURE_LIMITS.textLength),
    sources: z.array(sourceSchema).max(VENTURE_LIMITS.sources).optional(),
    at: iso,
    resolved: z.boolean().optional(),
  })).max(VENTURE_LIMITS.coachNotes),
  evidence: z.array(z.object({
    id: z.string(),
    kind: z.enum(["interview", "quote", "price_check", "survey", "document", "other"]),
    summary: z.string().min(1).max(VENTURE_LIMITS.textLength),
    date: z.string().max(40).optional(),
    source: sourceSchema.optional(),
    supports: z.array(z.string().max(200)).max(50),
  })).max(VENTURE_LIMITS.evidence),
  docsChecklist: z.record(z.string(), z.enum(["missing", "ready", "not_applicable"])),
});
