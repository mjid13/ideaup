"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useAppTranslations } from "@/components/i18n/use-app-translations";
import { ArrowRight, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { calculateMetrics, calculateMetricsForView, forecastProject, generateScenarios, type MetricsView } from "@/lib/calculations";
import { formatCurrency } from "@/lib/format";
import { HEALTH_TEXT_COLOR } from "@/lib/health";
import { calculateScoreBreakdown } from "@/lib/scoring";
import { generateInsights, generateDecisionSummary } from "@/lib/insights";
import { BUSINESS_MODEL_LABELS } from "@/lib/constants";
import { ScoreHero } from "./ScoreHero";
import { ScoreBreakdown } from "./ScoreBreakdown";
import { KeyMetricsGrid } from "./KeyMetricsGrid";
import { MetricsViewSwitch } from "./MetricsViewSwitch";
import { RevenueMixPanel } from "./RevenueMixPanel";
import { InsightsPanel, RecommendedActions } from "./InsightsPanel";
import { DecisionSummary } from "./DecisionSummary";
import { SensitivityPanel } from "./SensitivityPanel";
import { ScenarioTable } from "./ScenarioTable";
import { MonteCarloPanel } from "./MonteCarloPanel";
import { ForecastCharts } from "./ForecastCharts";
import { EfficiencyPanel } from "./EfficiencyPanel";
import { FundingRequirementPanel } from "./FundingRequirementPanel";
import { ExportMenu } from "./ExportMenu";
import type { Project } from "@/types";

export function ProjectDashboard({ project }: { project: Project }) {
  const t = useAppTranslations();
  const metrics = useMemo(() => calculateMetrics(project), [project]);
  const scores = useMemo(() => calculateScoreBreakdown(project, metrics), [project, metrics]);
  const insights = useMemo(() => generateInsights(metrics, scores, project), [metrics, scores, project]);
  const decision = useMemo(() => generateDecisionSummary(scores), [scores]);
  const scenarios = useMemo(() => generateScenarios(project, metrics), [project, metrics]);

  // The key-metrics view: today (evidence only), the plan as entered, or a
  // forecast month. Score, decision and insights above stay on today.
  const [viewKind, setViewKind] = useState<MetricsView["kind"]>("today");
  const [viewMonth, setViewMonth] = useState(12);
  const viewMetrics = useMemo(() => {
    if (viewKind === "today") return metrics;
    const view: MetricsView = viewKind === "month" ? { kind: "month", month: viewMonth } : { kind: "plan" };
    return calculateMetricsForView(project, view);
  }, [project, metrics, viewKind, viewMonth]);
  // Only used to colour the cards' health labels for the figures shown.
  const viewScores = useMemo(
    () => (viewKind === "today" ? scores : calculateScoreBreakdown(project, viewMetrics)),
    [project, scores, viewKind, viewMetrics]
  );
  const viewPoint = useMemo(
    () => (viewKind === "month" ? (forecastProject(project, metrics, viewMonth).at(-1) ?? null) : null),
    [project, metrics, viewKind, viewMonth]
  );
  const currency = project.basicInfo.currency;

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:space-y-6 sm:py-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="min-w-0 break-words text-2xl font-semibold tracking-tight text-foreground">{project.basicInfo.name || t("Untitled project")}</h1>
            <Badge variant="secondary">{t(BUSINESS_MODEL_LABELS[project.basicInfo.businessModel])}</Badge>
          </div>
          {project.basicInfo.description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{project.basicInfo.description}</p>}
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Button variant="outline" size="sm" render={<Link href={`/project/${project.id}/edit`} />}>
            <Pencil /> {t("Edit assumptions")}
          </Button>
          <ExportMenu project={project} />
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("Turn this idea into a business")}</CardTitle>
          <CardDescription>
            {t(
              "Build a Business One-Pager, ICP, Value Proposition, Validation Plan, and more — structured documents filled in automatically from what we've already entered here."
            )}
          </CardDescription>
        </CardHeader>
        <CardFooter className="justify-end border-t-0 bg-transparent p-(--card-spacing)">
          <Button size="sm" className="w-full sm:w-auto" render={<Link href={`/project/${project.id}/documents`} />}>
            {t("Discover business documents")} <ArrowRight />
          </Button>
        </CardFooter>
      </Card>

      <ScoreHero scores={scores} />
      <ScoreBreakdown scores={scores} />
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-foreground">{t("Key metrics")}</h2>
          <MetricsViewSwitch kind={viewKind} month={viewMonth} onKindChange={setViewKind} onMonthChange={setViewMonth} />
        </div>
        {viewKind !== "today" && (
          <p role="status" className={`rounded-md border border-border bg-muted/50 px-3 py-2 text-xs ${HEALTH_TEXT_COLOR.Weak}`}>
            {viewKind === "plan"
              ? t("Showing the plan as entered, not current results. The score and verdict above are based on today's evidence.")
              : t(
                  "Showing month {month} of the forecast — {customers, number} customers and {cash} cash on hand. These are projected figures, not current results. The score and verdict above are based on today's evidence.",
                  {
                    month: viewMonth,
                    customers: viewPoint?.endingCustomers ?? 0,
                    cash: formatCurrency(viewPoint?.cashBalance ?? 0, currency, { compact: true }),
                  }
                )}
          </p>
        )}
        <KeyMetricsGrid metrics={viewMetrics} scores={viewScores} currency={currency} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <InsightsPanel report={insights} />
        <div className="space-y-6">
          <DecisionSummary summary={decision} />
          <RecommendedActions items={insights.recommendedActions} />
        </div>
      </div>

      <RevenueMixPanel metrics={metrics} currency={currency} />
      <FundingRequirementPanel project={project} metrics={metrics} />
      <SensitivityPanel project={project} />
      <EfficiencyPanel project={project} metrics={metrics} />
      <ScenarioTable result={scenarios} currency={project.basicInfo.currency} />
      <MonteCarloPanel project={project} />
      <ForecastCharts project={project} metrics={metrics} />
    </div>
  );
}
