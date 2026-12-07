"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Inbox, MessageCircle } from "lucide-react";
import { Header } from "@/components/layout/header";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAppTranslations } from "@/components/i18n/use-app-translations";
import { useVenture } from "@/components/coach/useVenture";
import {
  AuthorBadge, DocumentRail, FieldEditor, HelpLadder, ListEditor, StageStepper, authorEdge, formatValue, useL, type Dispatch,
} from "@/components/coach/CoachParts";
import { ReviewPanel } from "@/components/coach/ReviewPanel";
import { CoachChat, useBuiltinCoachEnabled } from "@/components/coach/CoachChat";
import type { Project } from "@/types";
import { cn } from "@/lib/utils";
import { FIELD_BY_KEY, LISTS, LIST_TITLES, applies, applyContext } from "@/lib/venture/catalog";
import { STAGE_TITLES, nextStep, stageFields, type NextStep } from "@/lib/venture/coach/engine";
import { completeness } from "@/lib/venture/requirements";
import { pendingItems } from "@/lib/venture/mutations";
import type { StageId, Venture } from "@/lib/venture/types";

export default function CoachPage() {
  const params = useParams<{ id: string }>();
  const t = useAppTranslations();
  const { project, venture, busy, error, dispatch, replaceProject } = useVenture(params.id);

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex-1">
        {project === undefined && <p className="p-10 text-center text-sm text-muted-foreground">{t("Loading…")}</p>}
        {project === null && <p className="p-10 text-center text-sm text-muted-foreground">{t("Project not found.")}</p>}
        {project && (
          <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
            <Button variant="ghost" size="sm" render={<Link href={`/project/${project.id}`} />}>
              <ArrowLeft className="rtl:rotate-180" /> {project.basicInfo.name || t("Untitled project")}
            </Button>
            {error && <p role="alert" className="mt-4 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
            {venture
              ? <>
                  <Coach project={project} venture={venture} dispatch={dispatch} busy={busy} onProject={replaceProject} />
                </>
              : <StartScreen projectId={project.id} busy={busy} onStart={(mode) => { rememberMode(mode); void dispatch({ type: "start" }); }} />}
          </div>
        )}
      </main>
    </div>
  );
}

function StartScreen({ projectId, onStart, busy }: { projectId: string; onStart: (mode: "form" | "chat") => void; busy: boolean }) {
  const t = useAppTranslations();
  const chatEnabled = useBuiltinCoachEnabled(projectId);
  return (
    <section className="mx-auto mt-10 max-w-2xl space-y-5">
      <h1 className="text-3xl font-semibold tracking-tight">{t("From your idea to the SME Authority forms")}</h1>
      <p className="text-lg leading-relaxed text-muted-foreground">{t("Answer one question at a time. Your answers fill the Business Model Canvas, the Value Matrix, the Competitor Analysis, and the Feasibility Study, and every number is calculated for you.")}</p>
      <ul className="list-disc space-y-2 ps-5 leading-relaxed">
        <li>{t("You write the answers. Help opens only after your own first try.")}</li>
        <li>{t("If you use your own AI assistant, what it sends waits here until you confirm it.")}</li>
        <li>{t("At the end you download the official forms, filled, plus a corrected feasibility calculation.")}</li>
      </ul>
      <div className="flex flex-wrap gap-3">
        {chatEnabled && <Button size="lg" onClick={() => onStart("chat")} disabled={busy}><MessageCircle /> {t("Start by chatting")}</Button>}
        <Button size="lg" variant={chatEnabled ? "outline" : "default"} onClick={() => onStart("form")} disabled={busy}>{t("Start with my idea")}</Button>
      </div>
      {chatEnabled && <p className="text-sm text-muted-foreground">{t("Chat or form: both fill the same file, and you can switch at any time.")}</p>}
    </section>
  );
}

type Mode = "form" | "chat";
const MODE_KEY = "ideaup:coach-mode";

function rememberMode(mode: Mode) {
  try { window.localStorage.setItem(MODE_KEY, mode); } catch { /* storage blocked */ }
}

/** `?mode=chat` (from the dashboard) wins over the remembered choice. */
function initialMode(): Mode {
  if (typeof window === "undefined") return "form";
  const requested = new URLSearchParams(window.location.search).get("mode");
  if (requested === "chat" || requested === "form") {
    rememberMode(requested);
    return requested;
  }
  return window.localStorage.getItem(MODE_KEY) === "chat" ? "chat" : "form";
}

function Coach({ project, venture, dispatch, busy, onProject }: {
  project: Project; venture: Venture; dispatch: Dispatch; busy: boolean; onProject: (p: Project) => void;
}) {
  const t = useAppTranslations();
  const l = useL();
  const projectId = project.id;
  const chatEnabled = useBuiltinCoachEnabled(projectId);
  const [stage, setStage] = useState<StageId>(venture.coach.stage);
  const [preferred, setPreferred] = useState<Mode>(initialMode);
  const mode: Mode = chatEnabled ? preferred : "form";
  const choose = (next: Mode) => {
    setPreferred(next);
    rememberMode(next);
  };
  const progress = useMemo(() => completeness(venture), [venture]);
  const pending = pendingItems(venture).length;

  return (
    <div className="mt-4 grid gap-8 lg:grid-cols-[1fr_16rem]">
      <div className="min-w-0 space-y-8">
        <header className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{mode === "chat" ? t("Talk with your coach") : l(STAGE_TITLES[stage])}</h1>
            {chatEnabled && (
              <div role="radiogroup" aria-label={t("How do you want to work?")} className="inline-flex rounded-md border p-0.5">
                {(["chat", "form"] as const).map((option) => (
                  <button key={option} type="button" role="radio" aria-checked={mode === option} onClick={() => choose(option)}
                    className={cn("rounded px-3 py-1 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", mode === option ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>
                    {option === "chat" ? t("Chat") : t("Form")}
                  </button>
                ))}
              </div>
            )}
          </div>
          <StageStepper venture={venture} current={stage} stages={progress.stages} onSelect={(next) => { setStage(next); if (mode === "chat") choose("form"); }} />
          {pending > 0 && (
            <Link href={`/project/${projectId}/coach/confirm`} className="flex items-center gap-2 rounded-md border border-dashed border-amber-500 bg-amber-500/10 p-3 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
              <Inbox className="size-4" />
              {t("{count} answers from your AI assistant are waiting for you to confirm", { count: pending })}
            </Link>
          )}
        </header>
        {mode === "chat"
          ? <CoachChat project={project} venture={venture} dispatch={dispatch} busy={busy} onProject={onProject} />
          : stage === "review"
            ? <ReviewPanel projectId={projectId} venture={venture} dispatch={dispatch} busy={busy} />
            : <StageWork key={stage} stage={stage} venture={venture} dispatch={dispatch} busy={busy} onFinished={(next) => setStage(next)} />}
      </div>
      <aside className="order-first lg:order-none">
        <DocumentRail docs={progress.docs} venture={venture} />
      </aside>
    </div>
  );
}

function StageWork({ stage, venture, dispatch, busy, onFinished }: {
  stage: StageId; venture: Venture; dispatch: Dispatch; busy: boolean; onFinished: (next: StageId) => void;
}) {
  const t = useAppTranslations();
  const step = nextStep(venture, stage);
  const ctx = applyContext(venture);
  const lists = LISTS.filter((list) => list.stage === stage && applies(list, ctx));
  const fields = stageFields(stage, venture).filter((d) => !d.list);

  return (
    <div className="space-y-10">
      <StepCard step={step} venture={venture} dispatch={dispatch} busy={busy} onFinished={onFinished} />
      {lists.length > 0 && (
        <section className="space-y-6">
          <h2 className="text-lg font-semibold">{t("Lists in this stage")}</h2>
          {lists.map((list) => <ListEditor key={list.key} venture={venture} list={list.key} dispatch={dispatch} busy={busy} />)}
        </section>
      )}
      <AnswersOverview fields={fields.map((d) => d.key)} venture={venture} dispatch={dispatch} busy={busy} />
    </div>
  );
}

function StepCard({ step, venture, dispatch, busy, onFinished }: {
  step: NextStep; venture: Venture; dispatch: Dispatch; busy: boolean; onFinished: (next: StageId) => void;
}) {
  const t = useAppTranslations();
  const l = useL();
  const [reflection, setReflection] = useState("");

  if (step.kind === "question") {
    const def = FIELD_BY_KEY.get(step.key)!;
    const slot = step.itemId ? venture.lists[step.list!]?.find((i) => i.id === step.itemId)?.fields[step.key.slice(step.list!.length + 1)] : venture.fields[step.key];
    const notes = venture.coachNotes.filter((n) => n.target === step.key && !n.resolved);
    return (
      <section aria-live="polite" className={cn("space-y-4 rounded-lg border bg-card p-5 shadow-xs", authorEdge(slot))}>
        {step.list && <p className="text-sm text-muted-foreground">{t("{list}, item {n}", { list: l(LIST_TITLES[step.list]), n: (step.itemIndex ?? 0) + 1 })}</p>}
        <FieldEditor key={`${step.key}-${step.itemId}`} def={def} slot={slot} itemId={step.itemId} dispatch={dispatch} busy={busy} autoFocus />
        <AuthorBadge slot={slot} />
        {notes.map((note) => (
          <div key={note.id} className="flex items-start justify-between gap-3 rounded-md border-s-4 border-s-sky-500 bg-sky-500/5 p-3 text-sm">
            <p className="leading-relaxed"><span className="font-medium">{t("Your coach asks:")}</span> {note.text}</p>
            <Button variant="ghost" size="xs" disabled={busy} onClick={() => void dispatch({ type: "resolveNote", noteId: note.id })}>{t("Done")}</Button>
          </div>
        ))}
        <HelpLadder key={step.key} venture={venture} fieldKey={step.key} dispatch={dispatch} busy={busy} />
      </section>
    );
  }

  if (step.kind === "add_item") {
    return (
      <section className="space-y-4 rounded-lg border bg-card p-5 shadow-xs">
        <p className="text-base leading-relaxed font-medium">{l(step.question)}</p>
        <p className="text-sm text-muted-foreground">{t("The forms need at least {n}. Add one, then answer its questions.", { n: step.minItems })}</p>
        <Button disabled={busy} onClick={() => void dispatch({ type: "addItem", list: step.list })}>{t("Add")}</Button>
      </section>
    );
  }

  if (step.kind === "finish_stage") {
    const finished = venture.coach.finishedStages.includes(step.stage);
    return (
      <section className="space-y-4 rounded-lg border bg-card p-5 shadow-xs">
        <h2 className="text-lg font-semibold">{finished ? t("Stage finished") : t("Every question in this stage is answered")}</h2>
        <label htmlFor="reflection" className="block text-sm leading-relaxed">{t("Before moving on: what did you learn in this stage, and what still worries you? Two or three sentences in your own words.")}</label>
        <Textarea id="reflection" rows={4} value={reflection} onChange={(e) => setReflection(e.target.value)} />
        <Button disabled={busy || reflection.trim().length < 20} onClick={async () => {
          const result = await dispatch({ type: "finishStage", stage: step.stage, reflection });
          if (result.ok) { setReflection(""); onFinished(nextStage(step.stage)); }
        }}>{finished ? t("Update reflection") : t("Finish stage")}</Button>
      </section>
    );
  }
  return null;
}

function nextStage(stage: StageId): StageId {
  const order: StageId[] = ["idea", "customer", "market", "operations", "money", "review"];
  return order[Math.min(order.indexOf(stage) + 1, order.length - 1)];
}

function AnswersOverview({ fields, venture, dispatch, busy }: { fields: string[]; venture: Venture; dispatch: Dispatch; busy: boolean }) {
  const t = useAppTranslations();
  const l = useL();
  const [editing, setEditing] = useState<string | null>(null);
  const answered = fields.filter((key) => venture.fields[key]?.author || venture.fields[key]?.pending);
  if (!answered.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{t("Your answers in this stage")}</h2>
      <ul className="space-y-2">
        {answered.map((key) => {
          const def = FIELD_BY_KEY.get(key)!;
          const slot = venture.fields[key];
          return (
            <li key={key} className={cn("rounded-md border bg-card p-3", authorEdge(slot))}>
              {editing === key ? (
                <div className="space-y-3">
                  <FieldEditor def={def} slot={slot} dispatch={dispatch} busy={busy} autoFocus onSaved={() => setEditing(null)} />
                  <HelpLadder venture={venture} fieldKey={key} dispatch={dispatch} busy={busy} />
                </div>
              ) : (
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm text-muted-foreground">{l(def.question)}</p>
                    <p className="text-sm leading-relaxed whitespace-pre-line">{formatValue(slot.value, def, l) || formatValue(slot.pending?.value, def, l)}</p>
                    <AuthorBadge slot={slot} />
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setEditing(key)}>{t("Edit")}</Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
