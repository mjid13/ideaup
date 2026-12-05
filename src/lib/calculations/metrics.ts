import type { CalculatedMetrics, Project, RevenueFigures, RevenueMetrics } from "@/types";
import { calculateMarketMetrics } from "./market";
import { calculateRevenueMetrics } from "./pricing";
import { calculateAcquisitionMetrics } from "./acquisition";
import { calculateRetentionMetrics } from "./retention";
import { calculateUnitEconomicsMetrics } from "./unitEconomics";
import { calculateOperatingMetrics } from "./opex";
import { calculateFundingMetrics } from "./funding";
import { calculateBreakEvenMetrics } from "./breakeven";
import { calculateDilutionMetrics } from "./dilution";
import { calculateConcentrationMetrics } from "./concentration";
import { calculateMarketplaceMetrics } from "./marketplace";
import { calculateRevenueMix } from "./revenueStreams";
import { revenueDrivers, type RevenueDriverCounts } from "./evidence";
import { forecastProject } from "./projectForecast";

/**
 * Replaces "today" with another point in the business's life. Used only by
 * `calculateMetricsForView`; the default (no overrides) is the evidence-only
 * current state every score, insight and export is built on.
 */
export interface MetricsOverrides {
  /** Customer base and monthly acquisitions to treat as current. */
  counts?: RevenueDriverCounts;
  /** Cash on hand at that point, for runway. */
  cashOnHand?: number;
}

/** Computes every derived metric for a project from its raw assumptions. */
export function calculateMetrics(project: Project, overrides: MetricsOverrides = {}): CalculatedMetrics {
  const market = calculateMarketMetrics(project.market);

  // Every revenue figure is computed twice. `current` counts only customers and
  // acquisitions backed by evidence (measured, or estimated and confirmed by
  // the Validation step) — it is what burn, runway, break-even and the score
  // are built on, so a project with no paying customers can't look funded by
  // sales it hasn't made. `projected` uses the founder's entered counts and is
  // shown alongside, so the plan stays visible. The forecast runs on the plan.
  const evidenced = revenueDrivers(project);
  // A view override describes a point where those customers exist, so current
  // and projected coincide there.
  const drivers = overrides.counts
    ? { ...evidenced, current: overrides.counts, projected: overrides.counts }
    : evidenced;
  const { current, projected } = drivers;

  // Marketplace correctness fix: GMV x take-rate replaces the SaaS-style
  // "revenue per customer" baseline. This must happen before anything else
  // consumes `revenue.*` (unitEconomics/breakEven both do), or LTV and
  // break-even would silently use the wrong ARPU while displayed MRR/ARR
  // show the corrected figures.
  const isMarketplace = project.basicInfo.businessModel === "marketplace";
  const currentMarketplace = isMarketplace
    ? calculateMarketplaceMetrics(project.marketplace, project.pricing, current.customers)
    : null;
  const projectedMarketplace = isMarketplace
    ? calculateMarketplaceMetrics(project.marketplace, project.pricing, projected.customers)
    : null;
  // ARPU is per customer, not a total, so evidence doesn't change it — taking it
  // from the plan keeps LTV and break-even intact when no customer is evidenced yet.
  const marketplace =
    currentMarketplace && projectedMarketplace
      ? { ...currentMarketplace, effectiveArpu: projectedMarketplace.effectiveArpu }
      : null;

  // A project that lists revenue streams is describing hybrid economics (audit
  // + implementation + platform + usage + support), which supersedes both the
  // single-price model and the marketplace special case — a take-rate stream is
  // just one of the kinds the mix understands.
  const revenueMix = calculateRevenueMix(project.revenueStreams, {
    currentCustomers: current.customers,
    newCustomersPerMonth: current.newCustomersPerMonth,
    projected: { currentCustomers: projected.customers, newCustomersPerMonth: projected.newCustomersPerMonth },
  });

  const figures = (mrr: number, monthlyRevenue: number): RevenueFigures => ({
    mrr,
    arr: mrr * 12,
    monthlyRevenue,
    annualRevenue: monthlyRevenue * 12,
  });

  let monthlyArpu: number;
  let currentFigures: RevenueFigures;
  let projectedFigures: RevenueFigures;
  if (revenueMix) {
    // ARPU stays the recurring figure — the number that compounds over a
    // customer's lifetime. One-time revenue reaches the totals and LTV
    // separately, because averaging it into ARPU would imply the customer pays
    // the setup fee again every month.
    monthlyArpu = revenueMix.recurringArpu > 0 ? revenueMix.recurringArpu : revenueMix.oneTimeRevenuePerNewCustomer;
    currentFigures = figures(revenueMix.monthlyRecurringRevenue, revenueMix.totalMonthlyRevenue);
    projectedFigures = figures(revenueMix.projectedMonthlyRecurringRevenue, revenueMix.projectedTotalMonthlyRevenue);
  } else if (marketplace && projectedMarketplace) {
    monthlyArpu = marketplace.effectiveArpu;
    currentFigures = figures(marketplace.takeRateRevenue, marketplace.takeRateRevenue);
    projectedFigures = figures(projectedMarketplace.takeRateRevenue, projectedMarketplace.takeRateRevenue);
  } else {
    const currentBaseline = calculateRevenueMetrics(project.pricing, current.newCustomersPerMonth, current.customers);
    const projectedBaseline = calculateRevenueMetrics(project.pricing, projected.newCustomersPerMonth, projected.customers);
    monthlyArpu = currentBaseline.monthlyArpu;
    currentFigures = figures(currentBaseline.mrr, currentBaseline.monthlyRevenue);
    projectedFigures = figures(projectedBaseline.mrr, projectedBaseline.monthlyRevenue);
  }

  const revenue: RevenueMetrics = {
    monthlyArpu,
    ...currentFigures,
    projected: projectedFigures,
    basis: drivers.basis,
  };

  const acquisition = calculateAcquisitionMetrics(project.acquisition);
  const retention = calculateRetentionMetrics(project.retention);

  const unitEconomics = calculateUnitEconomicsMetrics(
    project.unitEconomics,
    revenue.monthlyArpu,
    acquisition.cac,
    retention.monthlyChurnPct,
    revenueMix
  );

  const operating = calculateOperatingMetrics(project.costs, revenue.monthlyRevenue);
  const funding = calculateFundingMetrics(
    project.funding,
    operating.monthlyBurn,
    operating.isCashFlowPositive,
    overrides.cashOnHand
  );

  // In a hybrid mix, one-time work (audits, implementations) covers part of the
  // fixed cost base every month at the current acquisition rate, and only the
  // recurring contribution scales with the installed customer base — so the
  // break-even question becomes "how many subscribers, given the project work
  // already booked this month".
  const monthlyOneTimeContribution = revenueMix
    ? unitEconomics.oneTimeGrossProfitPerCustomer * current.newCustomersPerMonth
    : 0;
  const breakEven = calculateBreakEvenMetrics(
    operating.monthlyOperatingCost - monthlyOneTimeContribution,
    revenueMix ? unitEconomics.recurringGrossProfitPerCustomer : unitEconomics.grossProfitPerCustomer,
    revenue.monthlyArpu,
    current.customers
  );

  const dilution = calculateDilutionMetrics(project.funding);
  const concentration = calculateConcentrationMetrics(project.pricing);

  return {
    market,
    revenue,
    acquisition,
    retention,
    unitEconomics,
    operating,
    funding,
    breakEven,
    dilution,
    concentration,
    marketplace,
    revenueMix,
  };
}

/**
 * Which point in time the dashboard's key metrics describe:
 * - `today`: evidence-only current state (the default everywhere).
 * - `plan`: the founder's entered customer count and acquisition rate, as if
 *   they were already real.
 * - `month`: the business at month N of the forecast — that month's customer
 *   base, acquisitions and cash balance.
 *
 * Only the *figures* move. The viability score, decision and insights are
 * always computed from `today`, so a founder can't present a projection's
 * score as the current verdict.
 */
export type MetricsView = { kind: "today" } | { kind: "plan" } | { kind: "month"; month: number };

/** The month picker's range — the forecast horizon the dashboard already charts. */
export const MAX_VIEW_MONTH = 36;

export function calculateMetricsForView(project: Project, view: MetricsView): CalculatedMetrics {
  if (view.kind === "today") return calculateMetrics(project);
  if (view.kind === "plan") return calculateMetrics(project, { counts: revenueDrivers(project).projected });

  const month = Math.min(MAX_VIEW_MONTH, Math.max(1, Math.round(view.month)));
  // The forecast reads only count-independent inputs from metrics (ARPU,
  // margins, churn, operating cost), so today's metrics drive it exactly as
  // they drive the forecast charts — the month view matches those charts.
  const forecast = forecastProject(project, calculateMetrics(project), month);
  const point = forecast[forecast.length - 1];
  return calculateMetrics(project, {
    counts: { customers: point.endingCustomers, newCustomersPerMonth: point.newCustomers },
    cashOnHand: point.cashBalance,
  });
}
