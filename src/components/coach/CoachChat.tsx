"use client";

import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAppTranslations } from "@/components/i18n/use-app-translations";
import { cn } from "@/lib/utils";
import type { Venture } from "@/lib/venture/types";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { projectRepository } from "@/lib/storage/browserRepository";
import type { Project } from "@/types";
import type { Dispatch } from "./CoachParts";
import { PendingCard } from "./PendingCard";

interface Recorded { key: string; itemId?: string }
interface Turn { role: "user" | "assistant"; content: string; recorded?: Recorded[] }

const chatUrl = (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}/venture/chat`;
const storageKey = (projectId: string) => `ideaup:coach-chat:${projectId}`;

/** Whether the server has the built-in coach switched on (FEATURE_BUILTIN_COACH). */
export function useBuiltinCoachEnabled(projectId: string): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetch(chatUrl(projectId), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then((body: { enabled?: boolean }) => { if (!cancelled) setEnabled(!!body.enabled); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [projectId]);
  return enabled;
}

function loadTurns(projectId: string): Turn[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(storageKey(projectId));
    return raw ? (JSON.parse(raw) as Turn[]).slice(-60) : [];
  } catch {
    return [];
  }
}

/**
 * Built-in coach chat (chat-first mode). Answers the coach records show up
 * inline as cards the founder confirms without leaving the conversation.
 */
export function CoachChat({ project, venture, dispatch, busy: actionBusy, onProject }: {
  project: Project; venture: Venture; dispatch: Dispatch; busy: boolean; onProject: (p: Project) => void;
}) {
  const t = useAppTranslations();
  const [turns, setTurns] = useState<Turn[]>(() => loadTurns(project.id));
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const busy = sending || actionBusy;

  useEffect(() => {
    try { window.sessionStorage.setItem(storageKey(project.id), JSON.stringify(turns.slice(-60))); } catch { /* storage full or blocked */ }
    end.current?.scrollIntoView({ block: "nearest" });
  }, [turns, project.id]);

  async function send(text?: string) {
    const message = (text ?? draft).trim();
    if (!message || busy) return;
    setSending(true);
    setError(null);
    if (!text) setDraft("");
    const history = turns.map(({ role, content }) => ({ role, content }));
    setTurns((all) => [...all, { role: "user", content: message }]);
    try {
      const response = await fetch(chatUrl(project.id), {
        method: "POST", headers: { "content-type": "application/json" }, cache: "no-store",
        // Browser-only dev mode has no database: send the locally stored file.
        body: JSON.stringify(isSupabaseConfigured()
          ? { revision: project.revision, message, history: history.slice(-40) }
          : { venture, message, history: history.slice(-40) }),
      });
      const body = await response.json().catch(() => ({})) as { reply?: string; project?: Project; venture?: Venture; recorded?: Recorded[]; error?: { message?: string } };
      if (!response.ok) throw new Error(body.error?.message ?? "Request failed.");
      if (body.project) onProject(body.project);
      if (body.venture) {
        const next = { ...project, venture: body.venture, updatedAt: new Date().toISOString() };
        await projectRepository.save(next);
        onProject({ ...next });
      }
      setTurns((all) => [...all, {
        role: "assistant",
        content: body.reply || t("The coach could not answer that. Try rephrasing."),
        recorded: body.recorded?.length ? body.recorded : undefined,
      }]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  const conversation = (
    <div className={"flex min-h-[60vh] flex-col gap-3"}>
      <p className="text-xs text-muted-foreground">{t("The coach asks and challenges; it doesn't write your answers. Confirm each answer it saves, right here in the chat.")}</p>
      <div className={"max-h-[65vh] flex-1 space-y-3 overflow-y-auto"} aria-live="polite">
        {turns.length === 0 && (
          <div className="space-y-3 rounded-md border border-dashed p-4 text-sm">
            <p>{t("Tell the coach about your idea in your own words. It will ask one question at a time.")}</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void send(t("Let's start where I left off."))}>{t("Start where I left off")}</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void send(t("What does this stage need from me?"))}>{t("What does this stage need?")}</Button>
            </div>
          </div>
        )}
        {turns.map((turn, i) => (
          <div key={i} className={cn("space-y-2", turn.role === "user" ? "ms-8" : "me-8")}>
            <p className={cn("rounded-md p-2.5 text-sm leading-relaxed whitespace-pre-line", turn.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted")}>{turn.content}</p>
            {turn.recorded?.map((r) => (
              <PendingCard key={`${r.key}:${r.itemId ?? ""}`} venture={venture} fieldKey={r.key} itemId={r.itemId} dispatch={dispatch} busy={busy} compact />
            ))}
          </div>
        ))}
        {sending && <p className="me-8 animate-pulse rounded-md bg-muted p-2.5 text-sm text-muted-foreground motion-reduce:animate-none">{t("The coach is thinking…")}</p>}
        <div ref={end} />
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <Textarea rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label={t("Message to the coach")} autoFocus
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} />
        <Button type="submit" size="icon" disabled={busy || !draft.trim()} aria-label={t("Send")}><Send className="rtl:-scale-x-100" /></Button>
      </form>
    </div>
  );

  return <section className="rounded-lg border bg-card p-4">{conversation}</section>;
}
