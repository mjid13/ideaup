import type { FundingAssumptions, FundingMetrics } from "@/types";
import { val } from "./helpers";

/**
 * Runway = Available Cash / Monthly Burn.
 * If monthly burn <= 0 the business is profitable / has no finite runway,
 * which is reported explicitly rather than dividing by zero.
 */
export function calculateFundingMetrics(
  funding: FundingAssumptions,
  monthlyBurn: number,
  isCashFlowPositive: boolean,
  /** Cash on hand at the point being viewed; defaults to today's cash + investment. */
  cashOnHand: number = val(funding.availableCash) + val(funding.initialInvestment)
): FundingMetrics {
  const availableCash = Math.max(0, cashOnHand);
  const netBurn = Math.max(0, monthlyBurn - val(funding.otherMonthlyIncome));

  if (isCashFlowPositive || netBurn <= 0) {
    return { runwayMonths: null, isProfitable: true };
  }

  const runwayMonths = availableCash / netBurn;

  return {
    runwayMonths: Number.isFinite(runwayMonths) ? Math.max(0, runwayMonths) : null,
    isProfitable: false,
  };
}
