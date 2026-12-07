"use client";

import { useState } from "react";
import { useLocale } from "next-intl";
import { Check, CircleHelp, FileSpreadsheet, Plus, Trash2, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAppTranslations } from "@/components/i18n/use-app-translations";
import { cn } from "@/lib/utils";
import { ENUM_LABELS, FIELD_BY_KEY, LIST_TITLES, applies, applyContext, itemFieldName, listFields, type FieldDef, type Localized } from "@/lib/venture/catalog";
import { items as listItems } from "@/lib/venture/access";
import { DOC_MAPS, requirements } from "@/lib/venture/requirements";
import type { Progress as ProgressValue } from "@/lib/venture/requirements";
import { STAGE_TITLES, allowedHelpLevel, type HelpRelease } from "@/lib/venture/coach/engine";
import { STAGES, DOC_IDS, type DocId, type FieldSlot, type FieldValue, type StageId, type Venture } from "@/lib/venture/types";
import type { VentureAction } from "@/lib/venture/actions";
import type { DispatchResult } from "./useVenture";

export type Dispatch = (action: VentureAction) => Promise<DispatchResult>;

export function useL() {
  const locale = useLocale();
  return (text: Localized | undefined) => (text ? (locale === "ar" ? text.ar : text.en) : "");
}

const numericKinds = new Set(["number", "integer", "money", "percent"]);

// ---------------------------------------------------------------------------
// The four official forms, shown as sheets that fill as answers come in.
// ---------------------------------------------------------------------------

export function DocumentRail({ docs, venture }: { docs: Record<DocId, ProgressValue>; venture: Venture }) {
  const l = useL();
  const t = useAppTranslations();
  return (
    <section aria-label={t("Official forms")} className="space-y-3">
      <h2 className="text-sm font-medium text-muted-foreground">{t("Official forms")}</h2>
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-1">
        {DOC_IDS.map((doc) => {
          const p = docs[doc];
          return (
            <li key={doc} className="relative overflow-hidden rounded-md border bg-card p-3">
              {/* Fill level rises like ink on a paper form. */}
              <div aria-hidden className="absolute inset-x-0 bottom-0 bg-emerald-500/10 transition-[height] duration-500 motion-reduce:transition-none" style={{ height: `${p.pct}%` }} />
              <div className="relative flex items-start gap-2">
                <FileSpreadsheet className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="text-sm leading-snug font-medium">{l(DOC_MAPS[venture.templateKey][doc].title)}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">{t("{done} of {total} answers", { done: p.done, total: p.total })}</p>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function StageStepper({ venture, current, onSelect, stages }: {
  venture: Venture; current: StageId; onSelect: (s: StageId) => void; stages: Record<StageId, ProgressValue>;
}) {
  const l = useL();
  return (
    <ol className="flex flex-wrap gap-2">
      {STAGES.map((stage, index) => {
        const finished = venture.coach.finishedStages.includes(stage);
        const active = stage === current;
        return (
          <li key={stage}>
            <button
              type="button"
              onClick={() => onSelect(stage)}
              aria-current={active ? "step" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                active ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
              )}
            >
              <span className={cn("flex size-5 items-center justify-center rounded-full text-xs tabular-nums", active ? "bg-primary-foreground/20" : "bg-muted")}>
                {finished ? <Check className="size-3" /> : index + 1}
              </span>
              {l(STAGE_TITLES[stage])}
              {stage !== "review" && <span className="text-xs opacity-70 tabular-nums">{stages[stage].pct}%</span>}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

// ---------------------------------------------------------------------------
// Authorship: who wrote this answer. Encoded on the inline-start edge too.
// ---------------------------------------------------------------------------

export function authorEdge(slot?: FieldSlot) {
  if (slot?.pending) return "border-s-4 border-s-amber-500 border-dashed";
  if (slot?.author === "ai_fact") return "border-s-4 border-s-sky-500";
  if (slot?.author === "founder_edited_ai") return "border-s-4 border-s-emerald-400";
  if (slot?.author) return "border-s-4 border-s-emerald-600";
  return "border-s-4 border-s-transparent";
}

export function AuthorBadge({ slot }: { slot?: FieldSlot }) {
  const t = useAppTranslations();
  if (slot?.pending) return <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-xs text-amber-800 dark:text-amber-300">{slot.pending.kind === "ai_fact" ? t("AI research, awaiting you") : t("Relayed by your AI, awaiting you")}</span>;
  if (!slot?.author) return null;
  const label = slot.author === "ai_fact" ? t("Sourced fact you confirmed")
    : slot.author === "founder_edited_ai" ? t("Your edit of a suggestion")
    : t("Your answer");
  return <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{label}</span>;
}

export function formatValue(value: FieldValue | undefined, def: FieldDef | undefined, l: (x: Localized | undefined) => string): string {
  if (value === undefined || value === "") return "";
  if (Array.isArray(value)) return value.join("، ");
  if (def?.kind === "percent" && typeof value === "number") return `${Math.round(value * 1000) / 10}%`;
  if (def?.kind === "enum" && typeof value === "string") return l(ENUM_LABELS[value]) || value;
  return String(value);
}

// ---------------------------------------------------------------------------
// "?" next to every question, like the app's other forms: what the answer is
// for and where it lands. It never hints at the answer (that is the help ladder).
// ---------------------------------------------------------------------------

const REQUIREMENTS = new Map(requirements().map((r) => [r.id, r]));

function docsUsing(def: FieldDef): DocId[] {
  const direct = REQUIREMENTS.get(def.key)?.docs.map((d) => d.doc) ?? [];
  const viaList = def.list
    ? DOC_IDS.filter((doc) => DOC_MAPS["sme-oman-2026"][doc].cells.some((c) => c.keys.includes(`list:${def.list}`)))
    : [];
  return DOC_IDS.filter((doc) => direct.includes(doc) || viaList.includes(doc));
}

export function FieldInfo({ def }: { def: FieldDef }) {
  const t = useAppTranslations();
  const l = useL();
  const docs = docsUsing(def);
  const kindNote = def.kind === "money" ? t("An amount in Omani rials.")
    : def.kind === "percent" ? t("A percentage, for example 20.")
    : def.kind === "list" ? t("A short list, one item per line.")
    : def.financial ? t("Your own estimate.") : null;
  return (
    <Tooltip>
      <TooltipTrigger type="button" aria-label={t("About this question")} className="inline-flex shrink-0 align-middle text-muted-foreground hover:text-foreground focus-visible:text-foreground focus-visible:outline-none">
        <CircleHelp className="size-4" />
      </TooltipTrigger>
      <TooltipContent className="max-w-72">
        <div className="space-y-1.5">
          {docs.length > 0
            ? <p>{t("Used in: {docs}", { docs: docs.map((d) => l(DOC_MAPS["sme-oman-2026"][d].title)).join("، ") })}</p>
            : <p>{t("Used to calculate your study; it does not appear on a form by itself.")}</p>}
          {kindNote && <p>{kindNote}</p>}
          {def.factAllowed && <p>{t("A fact you can check. Add where you found it.")}</p>}
          {def.optional && <p>{t("Optional.")}</p>}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

// ---------------------------------------------------------------------------
// Inputs by field kind.
// ---------------------------------------------------------------------------

function initialDraft(def: FieldDef, value: FieldValue | undefined): string {
  if (value === undefined) return "";
  if (Array.isArray(value)) return value.join("\n");
  if (def.kind === "percent" && typeof value === "number") return String(Math.round(value * 10000) / 100);
  return String(value);
}

function parseDraft(def: FieldDef, draft: string): FieldValue {
  if (def.kind === "list") return draft.split("\n").map((s) => s.trim()).filter(Boolean);
  if (def.kind === "percent") return Number(draft.replace(/,/g, "")) / 100;
  if (numericKinds.has(def.kind)) return Number(draft.replace(/,/g, ""));
  return draft.trim();
}

export function FieldEditor({ def, slot, itemId, dispatch, busy, autoFocus, onSaved }: {
  def: FieldDef; slot?: FieldSlot; itemId?: string; dispatch: Dispatch; busy: boolean; autoFocus?: boolean; onSaved?: () => void;
}) {
  const t = useAppTranslations();
  const l = useL();
  const [draft, setDraft] = useState(() => initialDraft(def, slot?.value ?? slot?.pending?.value));
  const id = `f-${def.key}-${itemId ?? "root"}`;
  const valid = draft.trim() !== "" && (!numericKinds.has(def.kind) || Number.isFinite(Number(draft.replace(/,/g, ""))));

  async function save() {
    if (!valid) return;
    const result = await dispatch({ type: "answer", key: def.key, itemId, value: parseDraft(def, draft) });
    if (result.ok) onSaved?.();
  }

  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div className="flex items-start gap-1.5">
        <label htmlFor={id} className="text-base leading-relaxed font-medium">{l(def.question)}</label>
        <FieldInfo def={def} />
      </div>
      {def.kind === "enum" && def.enumValues ? (
        <div role="radiogroup" aria-labelledby={id} className="flex flex-wrap gap-2" id={id}>
          {def.enumValues.map((value) => (
            <button
              key={value} type="button" role="radio" aria-checked={draft === value}
              onClick={() => setDraft(value)}
              className={cn("rounded-md border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", draft === value ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}
            >
              {l(ENUM_LABELS[value]) || value}
            </button>
          ))}
        </div>
      ) : def.kind === "longtext" || def.kind === "list" ? (
        <Textarea id={id} value={draft} autoFocus={autoFocus} rows={def.kind === "list" ? 5 : 4} onChange={(e) => setDraft(e.target.value)} />
      ) : (
        <div className="flex items-center gap-2">
          <Input
            id={id} value={draft} autoFocus={autoFocus} onChange={(e) => setDraft(e.target.value)}
            inputMode={numericKinds.has(def.kind) ? "decimal" : undefined}
            type={def.kind === "date" ? "date" : def.kind === "email" ? "email" : def.kind === "phone" ? "tel" : "text"}
            className={numericKinds.has(def.kind) ? "max-w-48 tabular-nums" : undefined}
          />
          {def.kind === "money" && <span className="text-sm text-muted-foreground">{t("OMR")}</span>}
          {def.kind === "percent" && <span className="text-sm text-muted-foreground">%</span>}
        </div>
      )}
      {def.kind === "list" && <p className="text-xs text-muted-foreground">{t("One item per line.")}</p>}
      {def.financial && <p className="text-xs text-muted-foreground">{t("Your own estimate. Nobody else can enter this number for you.")}</p>}
      <Button type="submit" disabled={!valid || busy}>{t("Save answer")}</Button>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Help ladder: one level at a time, only after a first attempt.
// ---------------------------------------------------------------------------

const LEVEL_NAMES = ["Hint", "Concept", "Example from another business", "Options to react to"];

export function HelpLadder({ venture, fieldKey, dispatch, busy }: { venture: Venture; fieldKey: string; dispatch: Dispatch; busy: boolean }) {
  const t = useAppTranslations();
  const l = useL();
  const [shown, setShown] = useState<HelpRelease[]>([]);
  const released = venture.coach.helpReleased[fieldKey] ?? 0;
  const next = allowedHelpLevel(venture, fieldKey);
  const canAsk = next > released && released < 4;

  async function ask() {
    const result = await dispatch({ type: "help", key: fieldKey });
    if (result.ok && result.help) setShown((s) => [...s, result.help!]);
  }

  return (
    <div className="space-y-3 rounded-md bg-muted/50 p-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" size="sm" onClick={() => void ask()} disabled={!canAsk || busy}>
          <CircleHelp /> {released >= 4 ? t("All help shown") : t("Show {level}", { level: t(LEVEL_NAMES[released]) })}
        </Button>
        {next === 0 && <p className="text-xs text-muted-foreground">{t("Write your own first try, even a rough one. Help opens after that.")}</p>}
      </div>
      {shown.map((help) => (
        <div key={help.level} className="text-sm leading-relaxed">
          <p className="mb-1 text-xs font-medium text-muted-foreground">{t(LEVEL_NAMES[help.level - 1])}</p>
          {Array.isArray(help.content)
            ? <ul className="list-disc space-y-1 ps-5">{help.content.map((o, i) => <li key={i}>{l(o)}</li>)}</ul>
            : <p>{l(help.content)}</p>}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Lists (products, staff, assets…): add, remove, reorder, edit each field.
// ---------------------------------------------------------------------------

export function ListEditor({ venture, list, dispatch, busy }: { venture: Venture; list: string; dispatch: Dispatch; busy: boolean }) {
  const t = useAppTranslations();
  const l = useL();
  const ctx = applyContext(venture);
  const defs = listFields(list).filter((d) => applies(d, ctx));
  const rows = listItems(venture, list);
  const [open, setOpen] = useState<string | null>(null);

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-medium">{l(LIST_TITLES[list])} <span className="text-sm text-muted-foreground tabular-nums">({rows.length})</span></h3>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={async () => {
          const r = await dispatch({ type: "addItem", list });
          if (r.ok && r.itemId) setOpen(r.itemId);
        }}><Plus /> {t("Add")}</Button>
      </div>
      {rows.length === 0 && <p className="text-sm text-muted-foreground">{t("Nothing here yet. Add the first one if it applies to your business.")}</p>}
      <ul className="space-y-2">
        {rows.map((row, index) => {
          const title = defs.map((d) => row.fields[itemFieldName(d)]?.value).find((v) => typeof v === "string" && v) as string | undefined;
          const filled = defs.filter((d) => row.fields[itemFieldName(d)]?.author).length;
          return (
            <li key={row.id} className="rounded-md border">
              <div className="flex items-center gap-2 p-2">
                <button type="button" className="min-w-0 flex-1 truncate text-start text-sm focus-visible:underline focus-visible:outline-none" onClick={() => setOpen(open === row.id ? null : row.id)} aria-expanded={open === row.id}>
                  <span className="tabular-nums text-muted-foreground">{index + 1}.</span> {title ?? t("New item")}
                  <span className="ms-2 text-xs text-muted-foreground tabular-nums">{filled}/{defs.length}</span>
                </button>
                {index > 0 && <Button type="button" size="icon-sm" variant="ghost" aria-label={t("Move up")} disabled={busy} onClick={() => void dispatch({ type: "moveItem", list, itemId: row.id, toIndex: index - 1 })}><ArrowUp /></Button>}
                <Button type="button" size="icon-sm" variant="ghost" aria-label={t("Remove")} disabled={busy} onClick={() => { if (confirm(t("Remove this item?"))) void dispatch({ type: "removeItem", list, itemId: row.id }); }}><Trash2 /></Button>
              </div>
              {open === row.id && (
                <div className="space-y-5 border-t p-3">
                  {defs.map((def) => {
                    const slot = row.fields[itemFieldName(def)];
                    return (
                      <div key={def.key} className={cn("ps-3", authorEdge(slot))}>
                        <FieldEditor def={def} slot={slot} itemId={row.id} dispatch={dispatch} busy={busy} />
                        <div className="mt-1"><AuthorBadge slot={slot} /></div>
                        <details className="mt-2 text-sm">
                          <summary className="cursor-pointer text-muted-foreground">{t("Need help with this?")}</summary>
                          <div className="mt-2"><HelpLadder venture={venture} fieldKey={def.key} dispatch={dispatch} busy={busy} /></div>
                        </details>
                      </div>
                    );
                  })}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function fieldLabel(key: string, l: (x: Localized | undefined) => string): string {
  if (key.startsWith("list:")) return l(LIST_TITLES[key.slice(5)]);
  return l(FIELD_BY_KEY.get(key)?.question) || key;
}

export function ProgressLine({ value, label }: { value: number; label: string }) {
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-muted-foreground"><span>{label}</span><span className="tabular-nums">{value}%</span></div>
      <Progress value={value} />
    </div>
  );
}
