"use client";

import { useAppTranslations } from "@/components/i18n/use-app-translations";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { REVENUE_STREAM_KIND_LABELS } from "@/lib/constants";
import { formatCurrency, formatPercentage } from "@/lib/format";
import { HEALTH_TEXT_COLOR } from "@/lib/health";
import { plannedRevenueGapDetail } from "@/lib/insights/engine";
import type { CalculatedMetrics, Currency } from "@/types";

/**
 * Breaks a hybrid business into its actual revenue streams instead of a single
 * blended price. The two numbers a founder needs from this panel: how much of
 * the revenue repeats without new sales, and which streams are dragging the
 * blended margin down.
 *
 * "Today" counts only evidenced customers and acquisitions; when the plan is
 * larger, an "At planned pace" column shows it next to today's figure, and the
 * footnote names the input that would close the gap.
 */
export function RevenueMixPanel({ metrics, currency }: { metrics: CalculatedMetrics; currency: Currency }) {
  const t = useAppTranslations();
  const mix = metrics.revenueMix;
  if (!mix) return null;

  const money = (n: number) => formatCurrency(n, currency);
  const gap = mix.projectedTotalMonthlyRevenue - mix.totalMonthlyRevenue;
  const showPlanned = gap > 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("Revenue mix")}</CardTitle>
        <CardDescription>
          {t(
            "{recurring} of revenue repeats each month; the rest has to be re-sold. Blended gross margin across all streams is {margin}.",
            { recurring: formatPercentage(mix.recurringRevenueSharePct), margin: formatPercentage(mix.blendedGrossMarginPct) }
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="py-2 text-start font-medium">{t("Stream")}</th>
                <th className="py-2 text-end font-medium">{showPlanned ? t("Today") : t("Monthly revenue")}</th>
                {showPlanned && <th className="py-2 text-end font-medium">{t("At planned pace")}</th>}
                <th className="py-2 text-end font-medium">{t("Share")}</th>
                <th className="py-2 text-end font-medium">{t("Gross margin")}</th>
                <th className="py-2 text-end font-medium">{t("Monthly gross profit")}</th>
              </tr>
            </thead>
            <tbody>
              {mix.streams.map((stream) => (
                <tr key={stream.id} className="border-b border-border/60 last:border-0">
                  <td className="py-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-foreground">{stream.name || t("Untitled stream")}</span>
                      <Badge variant="secondary">{t(REVENUE_STREAM_KIND_LABELS[stream.kind])}</Badge>
                    </div>
                  </td>
                  <td className="py-2 text-end tabular-nums">{money(stream.monthlyRevenue)}</td>
                  {showPlanned && (
                    <td className="py-2 text-end tabular-nums text-muted-foreground">{money(stream.projectedMonthlyRevenue)}</td>
                  )}
                  <td className="py-2 text-end tabular-nums">{formatPercentage(stream.revenueSharePct)}</td>
                  <td className="py-2 text-end tabular-nums">{formatPercentage(stream.grossMarginPct)}</td>
                  <td className="py-2 text-end tabular-nums">{money(stream.monthlyGrossProfit)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-border text-xs font-medium">
                <td className="py-2">{t("Total")}</td>
                <td className="py-2 text-end tabular-nums">{money(mix.totalMonthlyRevenue)}</td>
                {showPlanned && (
                  <td className="py-2 text-end tabular-nums text-muted-foreground">{money(mix.projectedTotalMonthlyRevenue)}</td>
                )}
                <td className="py-2 text-end tabular-nums">100%</td>
                <td className="py-2 text-end tabular-nums">{formatPercentage(mix.blendedGrossMarginPct)}</td>
                <td className="py-2 text-end tabular-nums">
                  {money(mix.streams.reduce((sum, s) => sum + s.monthlyGrossProfit, 0))}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {showPlanned && (
          <p className={`text-xs ${HEALTH_TEXT_COLOR.Weak}`}>
            {t(plannedRevenueGapDetail(metrics.revenue.basis), { currency, gap: Math.round(gap) })}
          </p>
        )}

        <p className="text-xs text-muted-foreground">
          {t(
            "One-time streams ({oneTime} per new customer) are billed on acquisition — they pay down CAC rather than compounding into lifetime value, so they are held out of MRR and ARR.",
            { oneTime: money(mix.oneTimeRevenuePerNewCustomer) }
          )}
        </p>
      </CardContent>
    </Card>
  );
}
