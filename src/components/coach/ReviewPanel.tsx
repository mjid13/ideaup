"use client";

import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAppTranslations } from "@/components/i18n/use-app-translations";
import { cn } from "@/lib/utils";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { reviewVenture, buildQuiz, type ReviewIssue } from "@/lib/venture/review";
import { compareFeasibility, TEMPLATE_ISSUES } from "@/lib/venture/calc/diff";
import { feasibilityInputs, formatOmr } from "@/lib/venture/derive";
import { applicableDocuments } from "@/lib/venture/requirements/sme-oman-2026/requiredDocuments";
import { pendingItems } from "@/lib/venture/mutations";
import { text } from "@/lib/venture/access";
import type { DocStatus, Venture } from "@/lib/venture/types";
import { fieldLabel, useL, type Dispatch } from "./CoachParts";

const SEVERITY_STYLE: Record<ReviewIssue["severity"], string> = {
  error: "border-s-destructive",
  warning: "border-s-amber-500",
  info: "border-s-sky-500",
};

const CATEGORY_TITLES: Record<ReviewIssue["category"], string> = {
  consistency: "Does it add up?",
  evidence: "Evidence the forms ask for",
  loan: "Would a lender fund this?",
  template: "Known problems in the official feasibility form",
  documents: "Required documents",
};

export function ReviewPanel({ projectId, venture, dispatch, busy }: { projectId: string; venture: Venture; dispatch: Dispatch; busy: boolean }) {
  const t = useAppTranslations();
  const l = useL();
  const review = useMemo(() => reviewVenture(venture), [venture]);
  const comparison = useMemo(() => compareFeasibility(feasibilityInputs(venture)), [venture]);
  const pending = pendingItems(venture).length;
  const grouped = (Object.keys(CATEGORY_TITLES) as ReviewIssue["category"][])
    .map((category) => ({ category, issues: review.issues.filter((i) => i.category === category && category !== "documents") }))
    .filter((g) => g.issues.length);

  return (
    <div className="space-y-10">
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">{t("Check your file")}</h2>
        {grouped.length === 0 && <p className="text-sm text-muted-foreground">{t("No problems found in your answers.")}</p>}
        {grouped.map(({ category, issues }) => (
          <div key={category} className="space-y-2">
            <h3 className="text-sm font-medium">{t(CATEGORY_TITLES[category])}</h3>
            <ul className="space-y-2">
              {issues.map((issue) => (
                <li key={issue.id} className={cn("rounded-md border border-s-4 bg-card p-3 text-sm leading-relaxed", SEVERITY_STYLE[issue.severity])}>
                  <p>{l(issue.message)}</p>
                  {issue.keys.length > 0 && <p className="mt-1 text-xs text-muted-foreground">{issue.keys.map((k) => fieldLabel(k, l)).join(" / ")}</p>}
                </li>
              ))}
            </ul>
          </div>
        ))}
        {review.loan.equityShare !== null && (
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            <Stat label={t("Your contribution")} value={`${Math.round(review.loan.equityShare * 100)}%`} />
            <Stat label={t("Weakest debt cover")} value={review.loan.minDscr === null ? "—" : `${review.loan.minDscr.toFixed(2)}×`} />
            <Stat label={t("Year 3 profit if sales are 20% lower")} value={formatOmr(review.loan.downsideNetProfitY3)} />
          </dl>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t("Official form vs corrected calculation")}</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{t("The export keeps the official form exactly as issued. A separate workbook shows the same study with the form's formula problems fixed, so you can explain the difference.")}</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-md text-sm">
            <thead>
              <tr className="border-b text-muted-foreground">
                <th className="py-2 text-start font-normal">{t("Line")}</th>
                <th className="py-2 text-end font-normal">{t("Official form")}</th>
                <th className="py-2 text-end font-normal">{t("Corrected")}</th>
              </tr>
            </thead>
            <tbody>
              {comparison.lines.map((line) => (
                <tr key={line.key} className={cn("border-b last:border-0", line.delta && Math.abs(line.delta) > 0.0005 ? "" : "text-muted-foreground")}>
                  <td className="py-2">{l(line.label)}</td>
                  <td className="py-2 text-end tabular-nums">{line.official === null ? "—" : formatOmr(line.official)}</td>
                  <td className="py-2 text-end font-medium tabular-nums">{line.corrected === null ? "—" : formatOmr(line.corrected)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {comparison.activeIssues.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer">{t("Why they differ")}</summary>
            <ul className="mt-2 list-disc space-y-1 ps-5 leading-relaxed">
              {comparison.activeIssues.map((id) => <li key={id}>{l(TEMPLATE_ISSUES[id].explain)}</li>)}
            </ul>
          </details>
        )}
      </section>

      <Quiz venture={venture} dispatch={dispatch} busy={busy} />
      <DocsChecklist venture={venture} dispatch={dispatch} busy={busy} />

      <section className="space-y-3 rounded-md border p-4">
        <h2 className="text-lg font-semibold">{t("Download the forms")}</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{t("A ZIP with the four official forms filled from your answers, plus the corrected feasibility workbook. Suggestions you haven't confirmed are left out.")}</p>
        {pending > 0 && <p className="text-sm text-amber-700 dark:text-amber-300">{t("{count} suggestions are waiting for you and will not be exported.", { count: pending })}</p>}
        {review.blocking.length > 0 && <p className="text-sm text-destructive">{t("Fix the problems marked in red first: the forms would carry wrong numbers.")}</p>}
        {!review.quizPassed && <p className="text-sm text-muted-foreground">{t("Tip: pass the defence quiz first. The SME Authority will ask you the same questions.")}</p>}
        {isSupabaseConfigured()
          ? <Button render={<a href={`/api/projects/${projectId}/venture/export`} download />} disabled={review.blocking.length > 0}><Download /> {t("Download ZIP")}</Button>
          : <LocalDownload venture={venture} disabled={review.blocking.length > 0} />}
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-muted/50 p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function Quiz({ venture, dispatch, busy }: { venture: Venture; dispatch: Dispatch; busy: boolean }) {
  const t = useAppTranslations();
  const l = useL();
  const quiz = venture.coach.quiz;
  const questions = useMemo(() => buildQuiz(venture), [venture]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  if (!questions.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{t("Defence quiz")}</h2>
      <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{t("Answer from memory, without looking. These are your own numbers; a reviewer will expect you to know them.")}</p>
      {!quiz ? (
        <Button variant="outline" disabled={busy} onClick={() => void dispatch({ type: "startQuiz" })}>{t("Start the quiz")}</Button>
      ) : (
        <ol className="space-y-3">
          {questions.filter((q) => quiz.questions.some((x) => x.id === q.id)).map((q) => {
            const answer = quiz.answers[q.id];
            return (
              <li key={q.id} className="space-y-2">
                <p className="text-sm">{l(q.question)}</p>
                {answer ? (
                  <p className={cn("text-sm", answer.correct ? "text-emerald-700 dark:text-emerald-400" : "text-destructive")}>
                    {answer.correct ? t("Correct") : t("Not quite: your file says {value}", { value: formatOmr(q.expected) })}
                  </p>
                ) : (
                  <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const n = Number((drafts[q.id] ?? "").replace(/,/g, "")); if (Number.isFinite(n) && drafts[q.id]) void dispatch({ type: "answerQuiz", questionId: q.id, value: n }); }}>
                    <Input inputMode="decimal" className="max-w-40 tabular-nums" value={drafts[q.id] ?? ""} onChange={(e) => setDrafts((d) => ({ ...d, [q.id]: e.target.value }))} aria-label={l(q.question)} />
                    <Button type="submit" variant="outline" disabled={busy}>{t("Answer")}</Button>
                  </form>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {quiz?.passedAt && <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">{t("Quiz passed.")}</p>}
    </section>
  );
}

const STATUS_OPTIONS: DocStatus[] = ["missing", "ready", "not_applicable"];
const STATUS_LABELS: Record<DocStatus, string> = { missing: "Not ready", ready: "Ready", not_applicable: "Doesn't apply" };

function DocsChecklist({ venture, dispatch, busy }: { venture: Venture; dispatch: Dispatch; busy: boolean }) {
  const t = useAppTranslations();
  const l = useL();
  const docs = applicableDocuments(text(venture, "profile.status"));
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{t("Required documents")}</h2>
      <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{t("Track what you have ready. Only the status is saved: never upload IDs or personal documents here.")}</p>
      <ul className="divide-y rounded-md border">
        {docs.map((doc) => {
          const status = venture.docsChecklist[doc.id] ?? "missing";
          return (
            <li key={doc.id} className="flex flex-wrap items-center justify-between gap-2 p-2 text-sm">
              <span className="min-w-0 flex-1">{l(doc.label)}</span>
              <div className="flex gap-1" role="radiogroup" aria-label={l(doc.label)}>
                {STATUS_OPTIONS.map((option) => (
                  <button key={option} type="button" role="radio" aria-checked={status === option} disabled={busy}
                    onClick={() => void dispatch({ type: "docStatus", docId: doc.id, status: option })}
                    className={cn("rounded px-2 py-1 text-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", status === option ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-muted/70")}>
                    {t(STATUS_LABELS[option])}
                  </button>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Browser-only dev mode: post the local business file and save the ZIP it returns. */
function LocalDownload({ venture, disabled }: { venture: Venture; disabled: boolean }) {
  const t = useAppTranslations();
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  async function download() {
    setWorking(true);
    setError(null);
    try {
      const response = await fetch("/api/projects/local/venture/export", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ venture, name: "business" }),
      });
      if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { error?: { message?: string } }).error?.message ?? "Download failed.");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "business-sme-pack.zip";
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  return (
    <div className="space-y-2">
      <Button onClick={() => void download()} disabled={disabled || working}><Download /> {t("Download ZIP")}</Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
