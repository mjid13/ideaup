import type { CalculatedMetrics, Insight, Project } from "@/types";
import { isRecurring, pct, val } from "@/lib/calculations/helpers";
import { customerLevelMonthlyCost } from "@/lib/calculations/unitEconomics";
import { forecastProject } from "@/lib/calculations/projectForecast";

/**
 * Contradiction Detector — cross-checks assumptions that are entered in
 * different parts of the model and quietly disagree with each other:
 *
 * - `pricing.expectedCustomers12mo` vs the customer count the acquisition
 *   model actually projects at month 12 (the user says "6", the model says 5).
 * - `retention.averageCustomerLifetimeMonths` vs the lifetime the churn rate
 *   implies (a 2% churn and a 48-month lifetime cannot both be right).
 * - `market.averageAnnualCustomerSpend` vs the annualized price of the
 *   financial model (a TAM built on one ARPU and a forecast on another).
 * - CAC payback vs customer lifetime (customers who leave before they pay for
 *   their own acquisition — the economics contradict the retention story).
 * - A recurring single price in the Pricing step vs a revenue-stream list with
 *   no recurring stream (the streams replace the single price, so the
 *   subscription silently drops out of every figure).
 * - Customer figures marked "known" vs a Validation answer of no paying
 *   customers (one of the two is a plan, not a measurement).
 * - Revenue-stream delivery costs vs the Unit Economics cost lines (the same
 *   infrastructure or support cost counted once inside `deliveryCostPct` and
 *   again per customer).
 *
 * Every rule reads the same derived metrics the rest of the report uses, so
 * the findings are reproducible and auditable — no AI. Messages/details are
 * translation keys with values travelling as params, matching the engine.
 */
export function detectContradictions(project: Project, metrics: CalculatedMetrics): Insight[] {
  const findings: Insight[] = [];

  checkCustomerTrajectory(project, metrics, findings);
  checkLifetimeVsChurn(project, metrics, findings);
  checkTamArpuVsPricing(project, metrics, findings);
  checkPaybackVsLifetime(metrics, findings);
  checkCostDoubleCounting(project, metrics, findings);
  checkSubscriptionDroppedByStreams(project, metrics, findings);
  checkKnownFiguresWithoutPayingEvidence(project, findings);

  return findings;
}

let idCounter = 0;
function contradiction(
  message: string,
  detail?: string,
  messageParams?: Record<string, string | number>,
  detailParams?: Record<string, string | number>
): Insight {
  idCounter += 1;
  return { id: `contradiction-${idCounter}`, message, messageParams, detail, detailParams };
}

/**
 * Two figures are contradictory when they diverge by more than 15% — wide
 * enough that rounded inputs and the forecast's integer churn rounding never
 * trip it, narrow enough that "6 expected vs 5 projected" still does.
 */
function diverges(a: number, b: number): boolean {
  const relative = Math.abs(a - b) / Math.max(a, b, 1);
  return relative > 0.15;
}

/**
 * expectedCustomers12mo vs what the forecast actually produces. The forecast
 * is the same engine that drives the report's projections — it compounds the
 * acquisition rate at the growth rate and subtracts churn, so the gap between
 * its month-12 count and the founder's target is a real contradiction, not a
 * difference in rounding. Skipped when either side was never modeled.
 */
function checkCustomerTrajectory(project: Project, metrics: CalculatedMetrics, findings: Insight[]): void {
  const target = project.pricing.expectedCustomers12mo;
  if (!target || target.quality === "unknown" || val(target) <= 0) return;
  const acquired = project.acquisition.newCustomersAcquiredMonthly;
  if (!acquired || acquired.quality === "unknown" || val(acquired) <= 0) return;

  const forecast = forecastProject(project, metrics, 12);
  const implied = forecast.length >= 12 ? forecast[11].endingCustomers : null;
  // implied === 0 is still a finding: the model churns away the whole base
  // while the founder expects customers.
  if (implied === null) return;

  const expected = val(target);
  if (!diverges(expected, implied)) return;

  findings.push(
    contradiction(
      "Expected customer count contradicts the acquisition model.",
      "{expected} customers are expected in 12 months, but the acquisition model projects {implied}.",
      undefined,
      { expected: Math.round(expected), implied: Math.round(implied) }
    )
  );
}

/**
 * An entered customer-lifetime override vs the lifetime the churn rate
 * implies (1 / monthly churn). Both live on the same screen — the retention
 * section derives one from the other — so an override that disagrees is a
 * sign the founder changed one number without noticing the other.
 */
function checkLifetimeVsChurn(project: Project, metrics: CalculatedMetrics, findings: Insight[]): void {
  const entered = project.retention.averageCustomerLifetimeMonths;
  if (!entered || entered.quality === "unknown" || val(entered) <= 0) return;
  const churnPct = metrics.retention.monthlyChurnPct;
  // Churn of zero means an indefinite lifetime — nothing to contradict.
  if (churnPct <= 0) return;
  // The metrics module prefers an entered override, so the churn-implied
  // lifetime has to be derived here: 1 / monthly churn rate.
  const implied = 100 / churnPct;

  const lifetime = val(entered);
  if (!diverges(lifetime, implied)) return;

  findings.push(
    contradiction(
      "Customer lifetime contradicts the churn assumption.",
      "Lifetime is entered as {entered} months, but {churn}% monthly churn implies {implied} months.",
      undefined,
      {
        entered: lifetime.toFixed(1),
        churn: churnPct.toFixed(1),
        implied: implied.toFixed(1),
      }
    )
  );
}

/**
 * The market sizing builds TAM on `averageAnnualCustomerSpend`; the financial
 * model prices the same customer at `productPrice` (or the revenue mix's
 * recurring ARPU). Both are "what a customer is worth per year" — when they
 * diverge, the market section and the financial section tell the investor
 * different stories. Marketplace take rates are excluded: there the platform's
 * cut is *supposed* to be a fraction of what customers spend.
 */
function checkTamArpuVsPricing(project: Project, metrics: CalculatedMetrics, findings: Insight[]): void {
  if (metrics.marketplace !== null) return;

  const spend = project.market.averageAnnualCustomerSpend;
  if (!spend || spend.quality === "unknown" || val(spend) <= 0) return;

  const mix = metrics.revenueMix;
  const recurringArpu =
    mix && mix.recurringArpu > 0 ? mix.recurringArpu : isRecurring(project.pricing.billingPeriod) ? metrics.revenue.monthlyArpu : 0;
  if (recurringArpu <= 0) return;

  const modelAnnual = recurringArpu * 12;
  const marketAnnual = val(spend);
  if (!diverges(marketAnnual, modelAnnual)) return;

  findings.push(
    contradiction(
      "TAM revenue per customer contradicts the pricing model.",
      "Market sizing assumes {currency} {tam, number} per customer per year, but the pricing model implies {currency} {model, number}.",
      undefined,
      { currency: project.basicInfo.currency, tam: marketAnnual, model: modelAnnual }
    )
  );
}

/**
 * Payback longer than lifetime means a customer leaves before contributing
 * enough gross profit to repay what it cost to win them — the acquisition
 * math and the retention math cannot both hold.
 */
function checkPaybackVsLifetime(metrics: CalculatedMetrics, findings: Insight[]): void {
  const payback = metrics.unitEconomics.cacPaybackMonths;
  const lifetime = metrics.retention.customerLifetimeMonths;
  if (payback === null || payback <= 0 || lifetime === null || lifetime <= 0) return;
  if (payback <= lifetime) return;

  findings.push(
    contradiction(
      "Customers churn before paying back acquisition cost.",
      "Payback takes {payback} months, but customers stay only {lifetime} months.",
      undefined,
      { payback: payback.toFixed(1), lifetime: lifetime.toFixed(1) }
    )
  );
}

/**
 * Cost double-counting. A stream's `deliveryCostPct` is meant to cover only
 * what it costs to deliver *that* stream; the Unit Economics lines are
 * customer-level costs charged on top. Nothing stops a founder from putting
 * infrastructure and support inside a 45% pilot delivery cost and then
 * entering them again per customer — which silently halves the contribution
 * margin and can drive LTV and break-even negative.
 *
 * Only material overlaps are reported. Every additive project has *some*
 * customer-level cost, so a 2%-of-ARPU support line is not a finding; a stack
 * heavy enough to move the answer is. The two triggers are a non-positive
 * recurring contribution (the failure the user actually sees) and
 * customer-level costs worth 15%+ of recurring ARPU (the same threshold the
 * other rules use for "these two numbers disagree").
 */
function checkCostDoubleCounting(project: Project, metrics: CalculatedMetrics, findings: Insight[]): void {
  const mix = metrics.revenueMix;
  if (!mix) return;

  // Only streams the founder actually costed can be double-counting anything.
  const costedStreams = (project.revenueStreams ?? []).filter(
    (stream) => stream.deliveryCostPct.quality !== "unknown" && val(stream.deliveryCostPct) > 0
  );
  if (costedStreams.length === 0) return;

  const answered = [
    project.unitEconomics.directCostPerCustomer,
    project.unitEconomics.infrastructureCostPerCustomer,
    project.unitEconomics.supportCostPerCustomer,
    project.unitEconomics.otherVariableCostPerCustomer,
  ].filter((cost) => cost.quality !== "unknown" && val(cost) > 0);
  if (answered.length === 0) return;

  const customerLevelCost = customerLevelMonthlyCost(project.unitEconomics);
  const recurringContribution = metrics.unitEconomics.recurringGrossProfitPerCustomer;
  const costShareOfArpu = mix.recurringArpu > 0 ? customerLevelCost / mix.recurringArpu : 1;
  if (recurringContribution > 0 && costShareOfArpu <= 0.15) return;

  const processingPct = val(project.unitEconomics.paymentProcessingPct);
  const stackedCost = customerLevelCost + mix.recurringArpu * pct(processingPct);

  findings.push(
    contradiction(
      "Potential cost double-counting between revenue streams and unit economics.",
      "Revenue streams already carry their own delivery cost, and a further {currency} {stacked, number} per customer per month of direct, infrastructure and support cost is charged on top. Remove whichever side already accounts for it.",
      undefined,
      {
        currency: project.basicInfo.currency,
        stacked: Math.round(stackedCost * 100) / 100,
      }
    )
  );
}

/**
 * Once any revenue stream has a price, the streams replace the single
 * `pricing.productPrice` everywhere — that is what keeps a subscription from
 * being counted twice. The flip side: a founder who adds only one-time streams
 * (audit, setup) while their subscription still lives in the Pricing step
 * loses the subscription from every figure without being told.
 */
function checkSubscriptionDroppedByStreams(project: Project, metrics: CalculatedMetrics, findings: Insight[]): void {
  const mix = metrics.revenueMix;
  if (!mix || mix.recurringArpu > 0) return;
  if (!isRecurring(project.pricing.billingPeriod)) return;

  const price = project.pricing.productPrice;
  if (price.quality === "unknown" || val(price) <= 0) return;

  findings.push(
    contradiction(
      "A subscription price is ignored because revenue streams are active.",
      "The Pricing step charges {currency} {price, number} per billing period, but once any revenue stream has a price the streams replace that single price — and none of them is recurring. Add the subscription as a recurring stream, or clear the Pricing price if it is no longer charged.",
      undefined,
      { currency: project.basicInfo.currency, price: val(price) }
    )
  );
}

/**
 * The evidence rule (calculations/evidence.ts) trusts a figure marked "known"
 * without asking for corroboration. That trust is only safe if the founder's
 * own Validation answers agree: measured paying customers or a measured
 * acquisition rate next to "Do we have paying customers? — None" means one of
 * the two is a plan, and current revenue may be overstated.
 */
function checkKnownFiguresWithoutPayingEvidence(project: Project, findings: Insight[]): void {
  if ((project.validation?.hasPayingCustomers ?? 0) > 1) return;

  const measuredPositive = (a: Project["pricing"]["currentCustomers"] | undefined) =>
    a !== undefined && a.quality === "known" && val(a) > 0;
  const customers = project.pricing.currentCustomers;
  const acquisitions = project.acquisition.newCustomersAcquiredMonthly;

  if (measuredPositive(customers)) {
    findings.push(
      contradiction(
        "Measured customer figures contradict the validation answers.",
        "{count} current customers are marked as known, but Validation says there are no paying customers. If the count is a plan, mark it as estimated; if the customers are real, update \"Do we have paying customers?\".",
        undefined,
        { count: val(customers) }
      )
    );
  } else if (measuredPositive(acquisitions)) {
    findings.push(
      contradiction(
        "Measured customer figures contradict the validation answers.",
        "{count} new customers a month is marked as known, but Validation says there are no paying customers. If the rate is a plan, mark it as estimated; if the sales are real, update \"Do we have paying customers?\".",
        undefined,
        { count: val(acquisitions) }
      )
    );
  }
}
