/**
 * Pure venture mutations. Every write goes through here so the authorship
 * rules hold for the web UI, MCP, and the built-in coach alike:
 *
 * - `founder` channel (web UI, MCP elicitation): the value is the founder's own.
 * - `assistant` channel (text relayed by an AI): stored only as a pending
 *   suggestion until the founder confirms or edits it in the app.
 * - AI research facts need sources and are pending until confirmed.
 * - Financial numbers can never be suggested as facts.
 */
import type { DataQuality } from "@/types";
import { FIELD_BY_KEY, LIST_BY_KEY, itemFieldName, type FieldDef } from "./catalog";
import { coerceValue, isFilled } from "./access";
import type {
  CoachNote, DocStatus, Evidence, FieldSlot, PendingSuggestion, Source, StageId, Venture, VentureListItem,
} from "./types";
import { VENTURE_LIMITS } from "./schema";

export class VentureRuleError extends Error {
  constructor(public readonly rule: string, message: string) {
    super(message);
  }
}

export interface FieldRef { key: string; itemId?: string }
export type Channel = "founder" | "assistant";

function newId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `v-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function def(key: string): FieldDef {
  const found = FIELD_BY_KEY.get(key);
  if (!found) throw new VentureRuleError("unknown_field", `Unknown field: ${key}`);
  return found;
}

/** Returns a cloned venture and a setter for the addressed slot. */
function locate(v: Venture, ref: FieldRef): { next: Venture; get(): FieldSlot | undefined; set(slot: FieldSlot): void } {
  const next = structuredClone(v);
  const d = def(ref.key);
  if (!d.list) {
    if (ref.itemId) throw new VentureRuleError("not_a_list", `${ref.key} is not a list field.`);
    return { next, get: () => next.fields[ref.key], set: (slot) => { next.fields[ref.key] = slot; } };
  }
  if (!ref.itemId) throw new VentureRuleError("item_required", `${ref.key} needs an item id.`);
  const item = (next.lists[d.list] ?? []).find((i) => i.id === ref.itemId);
  if (!item) throw new VentureRuleError("item_not_found", `No ${d.list} item ${ref.itemId}.`);
  const name = itemFieldName(d);
  return { next, get: () => item.fields[name], set: (slot) => { item.fields[name] = slot; } };
}

function coerce(d: FieldDef, raw: unknown) {
  try {
    return coerceValue(d, raw);
  } catch (error) {
    throw new VentureRuleError("invalid_value", (error as Error).message);
  }
}

function countAttempt(v: Venture, key: string) {
  v.coach.attempts[key] = (v.coach.attempts[key] ?? 0) + 1;
}

export function recordAnswer(v: Venture, ref: FieldRef, raw: unknown, opts: {
  channel: Channel; quality?: DataQuality; sources?: Source[]; note?: string; now?: string;
}): Venture {
  const d = def(ref.key);
  const value = coerce(d, raw);
  const now = opts.now ?? new Date().toISOString();
  const { next, get, set } = locate(v, ref);
  const current = get();
  if (opts.channel === "assistant") {
    const pending: PendingSuggestion = { value, kind: "via_assistant", at: now, ...(opts.note ? { note: opts.note } : {}) };
    set({ ...(current ?? {}), updatedAt: now, pending });
  } else {
    set({
      value,
      author: current?.pending && JSON.stringify(current.pending.value) !== JSON.stringify(value) ? "founder_edited_ai" : "founder",
      quality: opts.quality ?? (d.financial ? "estimated" : "known"),
      ...(opts.sources?.length ? { sources: opts.sources } : current?.sources ? { sources: current.sources } : {}),
      confirmedByFounder: true,
      updatedAt: now,
    });
  }
  if (isFilled(value)) countAttempt(next, ref.key);
  return next;
}

export function suggestFact(v: Venture, ref: FieldRef, raw: unknown, sources: Source[], opts: { note?: string; now?: string } = {}): Venture {
  const d = def(ref.key);
  if (d.financial) throw new VentureRuleError("financial_fact", `${ref.key} is a financial number; only the founder can enter it.`);
  if (!d.factAllowed) throw new VentureRuleError("fact_not_allowed", `${ref.key} is the founder's judgment, not a researchable fact. Ask the founder instead.`);
  if (!sources.some((s) => s.url)) throw new VentureRuleError("source_required", "A research fact needs at least one source with a URL.");
  const value = coerce(d, raw);
  const now = opts.now ?? new Date().toISOString();
  const { next, get, set } = locate(v, ref);
  set({ ...(get() ?? {}), updatedAt: now, pending: { value, kind: "ai_fact", sources, at: now, ...(opts.note ? { note: opts.note } : {}) } });
  return next;
}

/** Founder-only (web UI / elicitation): accept, or accept with an edit, a pending suggestion. */
export function confirmPending(v: Venture, ref: FieldRef, opts: { editedValue?: unknown; quality?: DataQuality; now?: string } = {}): Venture {
  const d = def(ref.key);
  const now = opts.now ?? new Date().toISOString();
  const { next, get, set } = locate(v, ref);
  const current = get();
  if (!current?.pending) throw new VentureRuleError("nothing_pending", `Nothing pending for ${ref.key}.`);
  const pending = current.pending;
  const edited = opts.editedValue !== undefined ? coerce(d, opts.editedValue) : undefined;
  const changed = edited !== undefined && JSON.stringify(edited) !== JSON.stringify(pending.value);
  set({
    value: edited ?? pending.value,
    author: changed ? "founder_edited_ai" : pending.kind === "ai_fact" ? "ai_fact" : "founder",
    quality: opts.quality ?? (pending.kind === "ai_fact" ? "estimated" : d.financial ? "estimated" : "known"),
    ...(pending.sources?.length ? { sources: pending.sources } : {}),
    confirmedByFounder: true,
    updatedAt: now,
  });
  if (pending.kind === "via_assistant") countAttempt(next, ref.key);
  return next;
}

export function rejectPending(v: Venture, ref: FieldRef, now = new Date().toISOString()): Venture {
  const { next, get, set } = locate(v, ref);
  const current = get();
  if (!current?.pending) throw new VentureRuleError("nothing_pending", `Nothing pending for ${ref.key}.`);
  const rest = { ...current };
  delete rest.pending;
  set({ ...rest, updatedAt: now });
  return next;
}

export function addItem(v: Venture, listKey: string): { venture: Venture; itemId: string } {
  const list = LIST_BY_KEY.get(listKey);
  if (!list) throw new VentureRuleError("unknown_list", `Unknown list: ${listKey}`);
  const next = structuredClone(v);
  const current = next.lists[listKey] ?? [];
  if (current.length >= VENTURE_LIMITS.listItems) throw new VentureRuleError("list_full", `${listKey} is full.`);
  const itemId = newId();
  const item: VentureListItem = { id: itemId, fields: {} };
  next.lists[listKey] = [...current, item];
  return { venture: next, itemId };
}

export function removeItem(v: Venture, listKey: string, itemId: string): Venture {
  const next = structuredClone(v);
  const current = next.lists[listKey] ?? [];
  if (!current.some((i) => i.id === itemId)) throw new VentureRuleError("item_not_found", `No ${listKey} item ${itemId}.`);
  next.lists[listKey] = current.filter((i) => i.id !== itemId);
  return next;
}

export function moveItem(v: Venture, listKey: string, itemId: string, toIndex: number): Venture {
  const next = structuredClone(v);
  const current = [...(next.lists[listKey] ?? [])];
  const from = current.findIndex((i) => i.id === itemId);
  if (from < 0) throw new VentureRuleError("item_not_found", `No ${listKey} item ${itemId}.`);
  const [moved] = current.splice(from, 1);
  current.splice(Math.max(0, Math.min(toIndex, current.length)), 0, moved);
  next.lists[listKey] = current;
  return next;
}

export function addCoachNote(v: Venture, note: Omit<CoachNote, "id" | "at">, now = new Date().toISOString()): Venture {
  const next = structuredClone(v);
  if (next.coachNotes.length >= VENTURE_LIMITS.coachNotes) next.coachNotes.shift();
  next.coachNotes.push({ ...note, id: newId(), at: now });
  return next;
}

export function addEvidence(v: Venture, evidence: Omit<Evidence, "id">): Venture {
  const next = structuredClone(v);
  if (next.evidence.length >= VENTURE_LIMITS.evidence) throw new VentureRuleError("evidence_full", "Evidence list is full.");
  next.evidence.push({ ...evidence, id: newId() });
  return next;
}

export function addReflection(v: Venture, stage: StageId, text: string, now = new Date().toISOString(), via: "founder" | "assistant" = "founder"): Venture {
  if (text.trim().length < 20) throw new VentureRuleError("reflection_too_short", "A reflection needs at least a couple of sentences in the founder's words.");
  const next = structuredClone(v);
  next.reflections = [...next.reflections.filter((r) => r.stage !== stage), { id: newId(), stage, text: text.trim(), at: now, via }];
  return next;
}

export function setDocStatus(v: Venture, docId: string, status: DocStatus): Venture {
  const next = structuredClone(v);
  next.docsChecklist[docId] = status;
  return next;
}

/** All pending suggestions, for the founder's confirmation inbox. */
export function pendingItems(v: Venture): Array<FieldRef & { pending: PendingSuggestion; current?: FieldSlot }> {
  const out: Array<FieldRef & { pending: PendingSuggestion; current?: FieldSlot }> = [];
  for (const [key, slot] of Object.entries(v.fields)) if (slot.pending) out.push({ key, pending: slot.pending, current: slot });
  for (const [listKey, list] of Object.entries(v.lists)) {
    for (const item of list) {
      for (const [name, slot] of Object.entries(item.fields)) {
        if (slot.pending) out.push({ key: `${listKey}.${name}`, itemId: item.id, pending: slot.pending, current: slot });
      }
    }
  }
  return out;
}
