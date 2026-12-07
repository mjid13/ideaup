/**
 * The "business file" (venture): structured, sourced data a founder builds up
 * while working through the coach. Template-independent field keys hold the
 * data once; per-template cell maps (see ./requirements) decide where each
 * value lands in each official document ("ask once, use everywhere").
 */
import type { DataQuality } from "@/types";

export type Author = "founder" | "founder_edited_ai" | "ai_fact" | "document" | "computed";

export type FieldValue = string | number | boolean | string[];

export interface Source {
  label: string;
  url?: string;
  note?: string;
}

/**
 * Something the assistant proposed but the founder has not accepted yet. It
 * never replaces `value`: a suggestion only becomes founder content through
 * `confirmPending` (web UI or elicitation).
 */
export interface PendingSuggestion<T extends FieldValue = FieldValue> {
  value: T;
  /** `via_assistant`: founder words relayed by the AI. `ai_fact`: AI research. */
  kind: "via_assistant" | "ai_fact";
  sources?: Source[];
  note?: string;
  at: string;
}

export interface Sourced<T extends FieldValue = FieldValue> {
  value: T;
  author: Author;
  quality: DataQuality;
  sources?: Source[];
  confirmedByFounder: boolean;
  updatedAt: string;
  pending?: PendingSuggestion<T>;
}

/** A field slot may hold only a pending suggestion before the founder answers. */
export type FieldSlot = Partial<Sourced> & { pending?: PendingSuggestion; updatedAt: string };

export interface VentureListItem {
  id: string;
  fields: Record<string, FieldSlot>;
}

export const STAGES = ["idea", "customer", "market", "operations", "money", "review"] as const;
export type StageId = (typeof STAGES)[number];

export const BUSINESS_TYPES = ["manufacturing", "service", "trade", "digital"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const VENTURE_STATUSES = ["new", "existing"] as const;
export type VentureStatus = (typeof VENTURE_STATUSES)[number];

export const HELP_LEVELS = [1, 2, 3, 4] as const;
export type HelpLevel = (typeof HELP_LEVELS)[number];

export interface CoachState {
  stage: StageId;
  /** requirement key -> number of founder attempts (answers or partial answers). */
  attempts: Record<string, number>;
  /** requirement key -> highest help level released so far (0 = none). */
  helpReleased: Record<string, number>;
  finishedStages: StageId[];
  quiz?: QuizState;
}

export interface QuizState {
  questions: { id: string; key: string; expected: number; tolerancePct: number }[];
  answers: Record<string, { value: number; correct: boolean; at: string }>;
  passedAt?: string;
}

export interface Reflection {
  id: string;
  stage: StageId;
  text: string;
  at: string;
  /** `assistant` when an AI relayed the founder's words over MCP. */
  via?: "founder" | "assistant";
}

export interface CoachNote {
  id: string;
  /** Field or list key the note is about, if any. */
  target?: string;
  kind: "challenge" | "question" | "benchmark" | "observation";
  text: string;
  sources?: Source[];
  at: string;
  resolved?: boolean;
}

export interface Evidence {
  id: string;
  kind: "interview" | "quote" | "price_check" | "survey" | "document" | "other";
  summary: string;
  date?: string;
  source?: Source;
  /** Field keys (or `list:<key>:<itemId>`) this evidence supports. */
  supports: string[];
}

export type DocStatus = "missing" | "ready" | "not_applicable";

export interface Venture {
  templateKey: TemplateKey;
  createdAt: string;
  fields: Record<string, FieldSlot>;
  lists: Record<string, VentureListItem[]>;
  coach: CoachState;
  reflections: Reflection[];
  coachNotes: CoachNote[];
  evidence: Evidence[];
  /** Required-documents checklist: status only. Never store files or ID numbers. */
  docsChecklist: Record<string, DocStatus>;
}

export const TEMPLATE_KEYS = ["sme-oman-2026"] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

export const DOC_IDS = ["bmc", "valueMatrix", "competitors", "feasibility"] as const;
export type DocId = (typeof DOC_IDS)[number];
