"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Header } from "@/components/layout/header";
import { Button } from "@/components/ui/button";
import { useAppTranslations } from "@/components/i18n/use-app-translations";
import { useVenture } from "@/components/coach/useVenture";
import type { Dispatch } from "@/components/coach/CoachParts";
import { PendingCard } from "@/components/coach/PendingCard";
import { pendingItems } from "@/lib/venture/mutations";
import type { Venture } from "@/lib/venture/types";

/**
 * The founder's inbox: everything an AI assistant sent over MCP waits here.
 * Only a confirmation (or an edit) turns it into the founder's own answer.
 */
export default function ConfirmPage() {
  const params = useParams<{ id: string }>();
  const t = useAppTranslations();
  const { project, venture, busy, error, dispatch } = useVenture(params.id);

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6">
        <Button variant="ghost" size="sm" render={<Link href={`/project/${params.id}/coach`} />}>
          <ArrowLeft className="rtl:rotate-180" /> {t("Back to the coach")}
        </Button>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">{t("Waiting for your confirmation")}</h1>
        <p className="mt-2 max-w-prose leading-relaxed text-muted-foreground">{t("Your AI assistant sent these. Nothing goes into your forms until you confirm it. Fix anything it got wrong: this is your file.")}</p>
        {error && <p role="alert" className="mt-4 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
        {project === undefined && <p className="mt-8 text-sm text-muted-foreground">{t("Loading…")}</p>}
        {project && !venture && <p className="mt-8 text-sm text-muted-foreground">{t("The founder coach has not started for this project.")}</p>}
        {venture && <Inbox venture={venture} dispatch={dispatch} busy={busy} />}
      </main>
    </div>
  );
}

function Inbox({ venture, dispatch, busy }: { venture: Venture; dispatch: Dispatch; busy: boolean }) {
  const t = useAppTranslations();
  const items = pendingItems(venture);
  if (!items.length) return <p className="mt-8 rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">{t("Nothing is waiting. New suggestions from your assistant will appear here.")}</p>;
  return (
    <ul className="mt-8 space-y-4">
      {items.map((item) => (
        <li key={`${item.key}:${item.itemId ?? ""}`}>
          <PendingCard venture={venture} fieldKey={item.key} itemId={item.itemId} dispatch={dispatch} busy={busy} />
        </li>
      ))}
    </ul>
  );
}
