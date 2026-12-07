import { FIELDS, LISTS, LIST_BY_KEY, applies, applyContext, fieldDef, itemFieldName, listFields, FIELD_BY_KEY, type FieldDef } from "../catalog";
import { isAnswered, items } from "../access";
import type { DocId, StageId, TemplateKey, Venture } from "../types";
import type { DocMap } from "./types";
import { BMC_MAP, COMPETITORS_MAP, VALUE_MATRIX_MAP } from "./sme-oman-2026/textDocs";
import { FEASIBILITY_MAP } from "./sme-oman-2026/feasibility";

/** Template version is part of the key: a 2027 form is a new map, not new code. */
export const DOC_MAPS: Record<TemplateKey, Record<DocId, DocMap>> = {
  "sme-oman-2026": {
    bmc: BMC_MAP,
    valueMatrix: VALUE_MATRIX_MAP,
    competitors: COMPETITORS_MAP,
    feasibility: FEASIBILITY_MAP,
  },
};

export function docMaps(v: Pick<Venture, "templateKey">): DocMap[] {
  return Object.values(DOC_MAPS[v.templateKey]);
}

/** A requirement in the spec's sense: one field plus every cell it lands in. */
export interface Requirement {
  id: string;
  def: FieldDef;
  docs: { doc: DocId; sheet: string; cell: string }[];
}

export function requirements(templateKey: TemplateKey = "sme-oman-2026"): Requirement[] {
  const maps = Object.values(DOC_MAPS[templateKey]);
  return FIELDS.map((def) => ({
    id: def.key,
    def,
    docs: maps.flatMap((m) => m.cells.filter((c) => c.keys.includes(def.key)).map((c) => ({ doc: m.doc, sheet: c.sheet, cell: c.cell }))),
  }));
}

/** Field keys a document depends on (direct keys and every field of referenced lists). */
export function docFieldKeys(map: DocMap): Set<string> {
  const keys = new Set<string>();
  for (const cell of map.cells) {
    for (const key of cell.keys) {
      if (key.startsWith("list:")) listFields(key.slice(5)).forEach((d) => keys.add(d.key));
      else if (FIELD_BY_KEY.has(key)) keys.add(key);
    }
  }
  return keys;
}

export interface Progress {
  done: number;
  total: number;
  pct: number;
  missing: string[];
}

function progress(v: Venture, keys: Iterable<string>): Progress {
  const ctx = applyContext(v);
  const missing: string[] = [];
  let done = 0;
  let total = 0;
  const seenLists = new Set<string>();
  for (const key of keys) {
    const def = fieldDef(key);
    if (!applies(def, ctx) || def.optional || def.defaultValue !== undefined) continue;
    if (!def.list) {
      total++;
      if (isAnswered(v.fields[key])) done++; else missing.push(key);
      continue;
    }
    const list = LIST_BY_KEY.get(def.list)!;
    if (!applies(list, ctx)) continue;
    const listItems = items(v, def.list).slice(0, Math.max(list.maxExport, list.minItems));
    if (!seenLists.has(def.list) && list.minItems > 0) {
      seenLists.add(def.list);
      total++;
      if (listItems.length >= list.minItems) done++; else missing.push(`list:${def.list}`);
    }
    for (const item of listItems) {
      total++;
      if (isAnswered(item.fields[itemFieldName(def)])) done++; else missing.push(`${key}#${item.id}`);
    }
  }
  return { done, total, pct: total === 0 ? 100 : Math.round((done / total) * 100), missing };
}

export function docCompleteness(v: Venture, doc: DocId): Progress {
  return progress(v, docFieldKeys(DOC_MAPS[v.templateKey][doc]));
}

export function stageCompleteness(v: Venture, stage: StageId): Progress {
  return progress(v, FIELDS.filter((d) => d.stage === stage).map((d) => d.key));
}

export function completeness(v: Venture): { docs: Record<DocId, Progress>; stages: Record<StageId, Progress> } {
  return {
    docs: {
      bmc: docCompleteness(v, "bmc"),
      valueMatrix: docCompleteness(v, "valueMatrix"),
      competitors: docCompleteness(v, "competitors"),
      feasibility: docCompleteness(v, "feasibility"),
    },
    stages: {
      idea: stageCompleteness(v, "idea"),
      customer: stageCompleteness(v, "customer"),
      market: stageCompleteness(v, "market"),
      operations: stageCompleteness(v, "operations"),
      money: stageCompleteness(v, "money"),
      review: { done: 0, total: 0, pct: 100, missing: [] },
    },
  };
}

export { LISTS };
