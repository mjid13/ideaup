"use client";

import { useAppTranslations } from "@/components/i18n/use-app-translations";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MAX_VIEW_MONTH, type MetricsView } from "@/lib/calculations/metrics";

const MONTHS = Array.from({ length: MAX_VIEW_MONTH }, (_, index) => index + 1);

/**
 * Chooses which point in time the key metrics describe: today's evidence, the
 * plan as entered, or a chosen month of the forecast. The score above the
 * switch never moves with it — see `calculateMetricsForView`.
 */
export function MetricsViewSwitch({
  kind,
  month,
  onKindChange,
  onMonthChange,
}: {
  kind: MetricsView["kind"];
  month: number;
  onKindChange: (kind: MetricsView["kind"]) => void;
  onMonthChange: (month: number) => void;
}) {
  const t = useAppTranslations();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Tabs value={kind} onValueChange={(value) => onKindChange(value as MetricsView["kind"])}>
        <TabsList aria-label={t("Show key metrics for")}>
          <TabsTrigger value="today">{t("Today")}</TabsTrigger>
          <TabsTrigger value="plan">{t("Plan")}</TabsTrigger>
          <TabsTrigger value="month">{t("Future month")}</TabsTrigger>
        </TabsList>
      </Tabs>
      {kind === "month" && (
        <Select value={String(month)} onValueChange={(value) => value && onMonthChange(Number(value))}>
          <SelectTrigger size="sm" aria-label={t("Forecast month")} className="w-32">
            <SelectValue>{(value: string) => t("Month {month}", { month: value })}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {MONTHS.map((m) => (
              <SelectItem key={m} value={String(m)}>
                {t("Month {month}", { month: m })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}
