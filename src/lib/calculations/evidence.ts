import type { Assumption, EvidenceBasis, Project, ValidationAssessment } from "@/types";
import { val } from "./helpers";

/**
 * "Do we have paying customers?" (1-5) at or above this level corroborates an
 * *estimated* customer count or acquisition rate. 3 is the midpoint — "some".
 */
export const PAYING_CUSTOMER_EVIDENCE_MIN = 3;

/**
 * Decides whether an entered figure describes the business today or only the
 * plan. A measured figure always counts; an estimate counts only when the
 * Validation step independently says paying customers exist; an unknown is a
 * placeholder and never counts. This is the single rule behind every
 * "current" revenue figure, so the dashboard, the form previews and the
 * insights can't disagree about it.
 */
export function evidenceBasis(
  assumption: Assumption<number> | undefined,
  validation: Pick<ValidationAssessment, "hasPayingCustomers"> | undefined
): EvidenceBasis {
  if (!assumption) return "unproven";
  if (assumption.quality === "known") return "known";
  if (assumption.quality === "estimated" && (validation?.hasPayingCustomers ?? 0) >= PAYING_CUSTOMER_EVIDENCE_MIN) {
    return "corroborated";
  }
  return "unproven";
}

/** The part of an entered figure that may count toward today's revenue. */
export function currentValue(
  assumption: Assumption<number> | undefined,
  validation: Pick<ValidationAssessment, "hasPayingCustomers"> | undefined
): number {
  return evidenceBasis(assumption, validation) === "unproven" ? 0 : Math.max(0, val(assumption));
}

export interface RevenueDriverCounts {
  /** Paying customers — the stock recurring revenue bills against. */
  customers: number;
  /** Customers acquired per month — the flow one-time revenue bills against. */
  newCustomersPerMonth: number;
}

export interface RevenueDrivers {
  /** Evidence-only counts: what current revenue, burn, runway and the score use. */
  current: RevenueDriverCounts;
  /** The founder's entered counts, evidence or not: the plan the forecast runs. */
  projected: RevenueDriverCounts;
  basis: { customers: EvidenceBasis; acquisitions: EvidenceBasis };
}

type DriverInputs = {
  pricing: Pick<Project["pricing"], "currentCustomers">;
  acquisition: Pick<Project["acquisition"], "newCustomersAcquiredMonthly">;
  validation?: Pick<ValidationAssessment, "hasPayingCustomers">;
};

/**
 * Splits the two counts revenue is built on into what is happening today and
 * what is planned. Accepts a partial project so the wizard can preview with
 * the same rule while the form is still being filled in.
 */
export function revenueDrivers(project: DriverInputs): RevenueDrivers {
  const customers = project.pricing.currentCustomers;
  const acquisitions = project.acquisition.newCustomersAcquiredMonthly;
  return {
    current: {
      customers: currentValue(customers, project.validation),
      newCustomersPerMonth: currentValue(acquisitions, project.validation),
    },
    projected: {
      customers: Math.max(0, val(customers)),
      newCustomersPerMonth: Math.max(0, val(acquisitions)),
    },
    basis: {
      customers: evidenceBasis(customers, project.validation),
      acquisitions: evidenceBasis(acquisitions, project.validation),
    },
  };
}
