"use client";

import { useState } from "react";
import { Check, ExternalLink, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppTranslations } from "@/components/i18n/use-app-translations";
import { cn } from "@/lib/utils";
import { FIELD_BY_KEY, LIST_TITLES, itemFieldName } from "@/lib/venture/catalog";
import type { FieldSlot, Venture } from "@/lib/venture/types";
import { FieldEditor, formatValue, useL, type Dispatch } from "./CoachParts";

export function slotFor(venture: Venture, key: string, itemId?: string): FieldSlot | undefined {
  const def = FIELD_BY_KEY.get(key);
  if (!def) return undefined;
  if (!def.list) return venture.fields[key];
  return venture.lists[def.list]?.find((i) => i.id === itemId)?.fields[itemFieldName(def)];
}

/**
 * One answer the AI recorded, awaiting the founder. Used by the inbox and
 * inline in the chat. Confirming is the only way it becomes the founder's own.
 */
export function PendingCard({ venture, fieldKey, itemId, dispatch, busy, compact }: {
  venture: Venture; fieldKey: string; itemId?: string; dispatch: Dispatch; busy: boolean; compact?: boolean;
}) {
  const t = useAppTranslations();
  const l = useL();
  const [editing, setEditing] = useState(false);
  const [resolved, setResolved] = useState<"confirmed" | "discarded" | null>(null);
  const def = FIELD_BY_KEY.get(fieldKey);
  const slot = slotFor(venture, fieldKey, itemId);
  if (!def) return null;
  const pending = slot?.pending;

  // Already handled (here, in the inbox, or in another tab).
  if (!pending) {
    const state = resolved ?? (slot?.author ? "confirmed" : "discarded");
    return (
      <div className={cn("flex items-start gap-2 rounded-md border p-2 text-sm", compact ? "" : "p-4")}>
        {state === "confirmed" ? <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <X className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
        <div className="min-w-0">
          <p className="text-muted-foreground">{l(def.question)}</p>
          {state === "confirmed"
            ? <p className="leading-relaxed whitespace-pre-line">{formatValue(slot?.value, def, l)}</p>
            : <p className="text-muted-foreground">{t("Discarded")}</p>}
        </div>
      </div>
    );
  }

  const confirm = async (editedValue?: unknown) => {
    const result = await dispatch({ type: "confirm", key: fieldKey, itemId, ...(editedValue !== undefined ? { editedValue: editedValue as never } : {}) });
    if (result.ok) setResolved("confirmed");
    return result;
  };

  return (
    <div className={cn("space-y-3 rounded-lg border border-s-4 border-dashed border-s-amber-500 bg-card", compact ? "p-3" : "p-4")}>
      <div className="space-y-1">
        {def.list && <p className="text-xs text-muted-foreground">{l(LIST_TITLES[def.list])}</p>}
        <p className={cn("leading-relaxed", compact ? "text-sm font-medium" : "font-medium")}>{l(def.question)}</p>
        <p className="text-xs text-muted-foreground">{pending.kind === "ai_fact" ? t("Researched by your AI") : t("Your words, as relayed by your AI")}</p>
      </div>
      {editing ? (
        <FieldEditor def={def} slot={{ updatedAt: pending.at, value: pending.value }} itemId={itemId} busy={busy} autoFocus
          dispatch={(action) => (action.type === "answer" ? confirm(action.value) : dispatch(action))}
          onSaved={() => setEditing(false)} />
      ) : (
        <blockquote className="rounded-md bg-muted/50 p-3 text-sm leading-relaxed whitespace-pre-line">{formatValue(pending.value, def, l)}</blockquote>
      )}
      {slot?.value !== undefined && <p className="text-xs text-muted-foreground">{t("Your current answer: {value}", { value: formatValue(slot.value, def, l) })}</p>}
      {pending.sources?.length ? (
        <ul className="space-y-1 text-xs">
          {pending.sources.map((s, i) => (
            <li key={i}>{s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 underline underline-offset-2">{s.label} <ExternalLink className="size-3" /></a> : s.label}</li>
          ))}
        </ul>
      ) : null}
      {pending.note && <p className="text-xs text-muted-foreground">{pending.note}</p>}
      {!editing && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={busy} onClick={() => void confirm()}>{t("Confirm")}</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setEditing(true)}>{t("Edit, then confirm")}</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={async () => {
            const result = await dispatch({ type: "reject", key: fieldKey, itemId });
            if (result.ok) setResolved("discarded");
          }}>{t("Discard")}</Button>
        </div>
      )}
    </div>
  );
}
