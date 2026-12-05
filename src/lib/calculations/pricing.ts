import type { PricingAssumptions, RevenueFigures } from "@/types";
import { isRecurring, normalizeToMonthlyArpu, val } from "./helpers";

/**
 * MRR = Monthly Customers x Monthly ARPU
 * ARR = MRR x 12
 *
 * Annual subscriptions are normalized to a monthly ARPU before computing MRR
 * so that mixed billing periods stay comparable. One-time / usage-based
 * products do not have a stable MRR concept; monthlyRevenue instead reflects
 * a period-appropriate estimate driven by new customers acquired that month
 * (a flow), not the cumulative customer count (a stock) — matching the
 * forecast engine's treatment of non-recurring revenue in forecast.ts.
 *
 * Both counts are passed in rather than read from `pricing`, so the caller can
 * evaluate the same price against today's evidenced customers and against the
 * plan (see `revenueDrivers` in evidence.ts).
 */
export function calculateRevenueMetrics(
  pricing: PricingAssumptions,
  newCustomersPerMonth: number,
  currentCustomers: number = val(pricing.currentCustomers)
): RevenueFigures & { monthlyArpu: number } {
  const price = val(pricing.productPrice);

  const monthlyArpu = normalizeToMonthlyArpu(price, pricing.billingPeriod);

  if (!isRecurring(pricing.billingPeriod)) {
    // One-time purchase: revenue is transactional, not recurring — every
    // existing customer doesn't re-purchase every month, only new ones do.
    const monthlyRevenue = price * newCustomersPerMonth;
    return {
      monthlyArpu: price,
      mrr: 0,
      arr: 0,
      monthlyRevenue,
      annualRevenue: monthlyRevenue * 12,
    };
  }

  const mrr = monthlyArpu * currentCustomers;
  const arr = mrr * 12;

  return {
    monthlyArpu,
    mrr,
    arr,
    monthlyRevenue: mrr,
    annualRevenue: arr,
  };
}
