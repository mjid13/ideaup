import { FIELD_BY_KEY, fieldDef, itemFieldName, isNumericKind, type FieldDef } from "./catalog";
import type { FieldSlot, FieldValue, Venture, VentureListItem } from "./types";

export function emptyVenture(now = new Date().toISOString()): Venture {
  return {
    templateKey: "sme-oman-2026",
    createdAt: now,
    fields: {},
    lists: {},
    coach: { stage: "idea", attempts: {}, helpReleased: {}, finishedStages: [] },
    reflections: [],
    coachNotes: [],
    evidence: [],
    docsChecklist: {},
  };
}

export function items(v: Venture, listKey: string): VentureListItem[] {
  return v.lists[listKey] ?? [];
}

export function slotOf(v: Venture, key: string, itemId?: string): FieldSlot | undefined {
  const def = FIELD_BY_KEY.get(key);
  if (!def) return undefined;
  if (!def.list) return v.fields[key];
  const item = items(v, def.list).find((i) => i.id === itemId);
  return item?.fields[itemFieldName(def)];
}

export function isFilled(value: FieldValue | undefined): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.some((s) => s.trim().length > 0);
  if (typeof value === "number") return Number.isFinite(value);
  return true;
}

/** A field counts as answered only when a confirmed value exists (pending suggestions don't count). */
export function isAnswered(slot: FieldSlot | undefined): boolean {
  return !!slot && slot.author !== undefined && isFilled(slot.value);
}

/** Confirmed value, else the catalog default, else undefined. Pending suggestions are never returned. */
export function valueOf(v: Venture, key: string, itemId?: string): FieldValue | undefined {
  const slot = slotOf(v, key, itemId);
  if (isAnswered(slot)) return slot!.value;
  return fieldDef(key).defaultValue;
}

export function num(v: Venture, key: string, itemId?: string): number {
  const value = valueOf(v, key, itemId);
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return 0;
}

export function text(v: Venture, key: string, itemId?: string): string {
  const value = valueOf(v, key, itemId);
  if (value === undefined) return "";
  if (Array.isArray(value)) return value.filter((s) => s.trim()).join("\n");
  return String(value);
}

export function textList(v: Venture, key: string, itemId?: string): string[] {
  const value = valueOf(v, key, itemId);
  if (Array.isArray(value)) return value.filter((s) => s.trim());
  if (typeof value === "string" && value.trim()) return [value];
  return [];
}

export function itemNum(v: Venture, listKey: string, item: VentureListItem, name: string): number {
  return num(v, `${listKey}.${name}`, item.id);
}

export function itemText(v: Venture, listKey: string, item: VentureListItem, name: string): string {
  return text(v, `${listKey}.${name}`, item.id);
}

/** Normalizes raw input to the field's kind; throws a readable error on mismatch. */
export function coerceValue(def: FieldDef, raw: unknown): FieldValue {
  if (isNumericKind(def.kind)) {
    const n = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw.replace(/[,\s]/g, "")) : NaN;
    if (!Number.isFinite(n)) throw new Error(`${def.key} expects a number.`);
    if (def.kind === "integer" && !Number.isInteger(n)) throw new Error(`${def.key} expects a whole number.`);
    if (n < 0) throw new Error(`${def.key} cannot be negative.`);
    if (def.kind === "percent" && n > 1) throw new Error(`${def.key} is a fraction between 0 and 1.`);
    return n;
  }
  if (def.kind === "list") {
    const list = Array.isArray(raw) ? raw.map(String) : typeof raw === "string" ? raw.split(/\n+/) : null;
    if (!list) throw new Error(`${def.key} expects a list of short texts.`);
    const cleaned = list.map((s) => s.replace(/^[-•*\d.)\s]+/, "").trim()).filter(Boolean);
    if (def.maxItems && cleaned.length > def.maxItems) throw new Error(`${def.key} holds at most ${def.maxItems} items.`);
    return cleaned;
  }
  if (typeof raw !== "string") throw new Error(`${def.key} expects text.`);
  const value = raw.trim();
  if (def.kind === "enum" && def.enumValues && !def.enumValues.includes(value)) {
    throw new Error(`${def.key} must be one of: ${def.enumValues.join(", ")}.`);
  }
  if (def.kind === "date" && value && !/^\d{4}-\d{2}(-\d{2})?$/.test(value)) throw new Error(`${def.key} expects a date like 2027-03-01.`);
  if (def.kind === "email" && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error(`${def.key} expects an email address.`);
  return value;
}
