import { describe, expect, it } from "vitest";
import { calculateMetrics, calculateMetricsForView, MAX_VIEW_MONTH } from "../metrics";
import { exampleProject } from "@/lib/example";
import { estimated, known } from "@/types";
import { emptyRevenueStream } from "@/lib/storage/factory";
import type { Project } from "@/types";

function marketplaceProject(): Project {
  return {
    ...exampleProject,
    basicInfo: { ...exampleProject.basicInfo, businessModel: "marketplace" },
    pricing: { ...exampleProject.pricing, currentCustomers: known(200) },
    marketplace: {
      averageOrderValue: known(40),
      takeRatePct: known(20),
      transactionsPerCustomerPerMonth: known(2),
    },
  };
}

describe("calculateMetrics — marketplace override ordering", () => {
  it("overrides revenue.monthlyArpu/mrr/arr with GMV take-rate figures for marketplace projects", () => {
    const metrics = calculateMetrics(marketplaceProject());
    expect(metrics.marketplace).not.toBeNull();
    expect(metrics.revenue.monthlyArpu).toBe(metrics.marketplace!.effectiveArpu);
    expect(metrics.revenue.mrr).toBe(metrics.marketplace!.takeRateRevenue);
    expect(metrics.revenue.arr).toBe(metrics.marketplace!.takeRateRevenue * 12);
  });

  it("propagates the corrected ARPU into LTV, not the SaaS-style baseline ARPU", () => {
    const project = marketplaceProject();
    const metrics = calculateMetrics(project);

    // A baseline (non-marketplace) calculation with the same unitEconomics/retention
    // inputs would use pricing.productPrice-derived ARPU instead — confirm the actual
    // LTV was computed against the corrected, GMV-derived ARPU rather than that baseline.
    const saasEquivalent = calculateMetrics({ ...project, basicInfo: { ...project.basicInfo, businessModel: "saas" } });
    expect(metrics.unitEconomics.ltv).not.toBe(saasEquivalent.unitEconomics.ltv);
  });

  it("propagates the corrected ARPU into break-even revenue", () => {
    const project = marketplaceProject();
    const metrics = calculateMetrics(project);
    if (metrics.breakEven.breakEvenCustomers !== null) {
      expect(metrics.breakEven.breakEvenRevenue).toBeCloseTo(
        metrics.breakEven.breakEvenCustomers * metrics.marketplace!.effectiveArpu,
        5
      );
    }
  });

  it("does not compute marketplace metrics for non-marketplace business models", () => {
    const metrics = calculateMetrics(exampleProject);
    expect(metrics.marketplace).toBeNull();
  });
});

/**
 * Regression: a pre-revenue project with a one-time fee and a *planned*
 * acquisition rate used to report that fee x planned customers as revenue it
 * already earns, shrinking burn and stretching runway with no paying customers.
 * Current revenue now counts only evidenced counts; the plan is kept alongside
 * as `revenue.projected`.
 */
describe("calculateMetrics — current vs projected revenue", () => {
  type Quality = "known" | "estimated";

  function hybrid(opts: { customers?: [number, Quality]; acquisitions: Quality; payingRating: number }): Project {
    const [customers, customersQuality] = opts.customers ?? [0, "known"];
    const setup = { ...emptyRevenueStream("one_time", "Setup"), price: known(2000) };
    const subscription = { ...emptyRevenueStream("recurring", "Platform"), price: known(500) };
    const q = (quality: Quality, value: number) => (quality === "known" ? known(value) : estimated(value));
    return {
      ...exampleProject,
      pricing: { ...exampleProject.pricing, currentCustomers: q(customersQuality, customers) },
      acquisition: { ...exampleProject.acquisition, newCustomersAcquiredMonthly: q(opts.acquisitions, 10) },
      validation: { ...exampleProject.validation, hasPayingCustomers: opts.payingRating },
      revenueStreams: [setup, subscription],
    };
  }

  it("excludes planned acquisitions from current revenue but keeps them as projected", () => {
    const metrics = calculateMetrics(hybrid({ acquisitions: "estimated", payingRating: 1 }));
    expect(metrics.revenue.basis.acquisitions).toBe("unproven");
    expect(metrics.revenue.monthlyRevenue).toBe(0);
    expect(metrics.revenue.projected.monthlyRevenue).toBe(2000 * 10);
    expect(metrics.revenueMix!.monthlyOneTimeRevenue).toBe(0);
    expect(metrics.revenueMix!.projectedMonthlyOneTimeRevenue).toBe(2000 * 10);
    expect(metrics.operating.monthlyBurn).toBe(metrics.operating.monthlyOperatingCost);
  });

  it("counts an estimated acquisition rate once Validation confirms paying customers", () => {
    const metrics = calculateMetrics(hybrid({ acquisitions: "estimated", payingRating: 3 }));
    expect(metrics.revenue.basis.acquisitions).toBe("corroborated");
    expect(metrics.revenue.monthlyRevenue).toBe(2000 * 10);
  });

  it("counts a measured acquisition rate regardless of the validation rating", () => {
    const metrics = calculateMetrics(hybrid({ acquisitions: "known", payingRating: 1 }));
    expect(metrics.revenue.basis.acquisitions).toBe("known");
    expect(metrics.revenue.monthlyRevenue).toBe(2000 * 10);
  });

  it("applies the same rule to an estimated customer count (subscription side)", () => {
    const metrics = calculateMetrics(hybrid({ customers: [4, "estimated"], acquisitions: "known", payingRating: 1 }));
    expect(metrics.revenue.basis.customers).toBe("unproven");
    expect(metrics.revenue.mrr).toBe(0);
    expect(metrics.revenue.projected.mrr).toBe(500 * 4);
    expect(metrics.breakEven.remainingCustomersToBreakEven).toBe(metrics.breakEven.breakEvenCustomers);
  });

  it("does not double-count the subscription: the single price is ignored while streams are active", () => {
    const project = hybrid({ customers: [4, "known"], acquisitions: "known", payingRating: 3 });
    const metrics = calculateMetrics({ ...project, pricing: { ...project.pricing, productPrice: known(999) } });
    expect(metrics.revenue.mrr).toBe(500 * 4);
    expect(metrics.revenue.monthlyRevenue).toBe(500 * 4 + 2000 * 10);
    expect(metrics.revenue.projected).toEqual({ mrr: 2000, arr: 24000, monthlyRevenue: 22000, annualRevenue: 264000 });
  });

  it("keeps planned acquisitions in the forecast, where they belong", async () => {
    const { forecastProject } = await import("../projectForecast");
    const project = hybrid({ acquisitions: "estimated", payingRating: 1 });
    const month1 = forecastProject(project, calculateMetrics(project), 1)[0];
    expect(month1.oneTimeRevenue).toBe(2000 * 10);
    expect(month1.recurringRevenue).toBe(500 * 10);
  });

  it("reports the mix shape at planned pace while nothing is evidenced", () => {
    const metrics = calculateMetrics(hybrid({ customers: [10, "estimated"], acquisitions: "estimated", payingRating: 1 }));
    // 10 x 500 recurring vs 10 x 2000 one-time at plan → 20% recurring.
    expect(metrics.revenueMix!.recurringRevenueSharePct).toBeCloseTo(20);
  });

  it("applies the rule to the single-price one-time model", () => {
    const project: Project = {
      ...exampleProject,
      revenueStreams: [],
      pricing: { ...exampleProject.pricing, billingPeriod: "one_time", productPrice: known(300), currentCustomers: known(0) },
      acquisition: { ...exampleProject.acquisition, newCustomersAcquiredMonthly: estimated(25) },
      validation: { ...exampleProject.validation, hasPayingCustomers: 1 },
    };
    const metrics = calculateMetrics(project);
    expect(metrics.revenue.monthlyRevenue).toBe(0);
    expect(metrics.revenue.projected.monthlyRevenue).toBe(300 * 25);
  });

  it("applies the rule to marketplaces without zeroing per-customer ARPU", () => {
    const project = marketplaceProject();
    const unproven: Project = {
      ...project,
      pricing: { ...project.pricing, currentCustomers: estimated(200) },
      validation: { ...project.validation, hasPayingCustomers: 1 },
    };
    const proven = calculateMetrics(project);
    const metrics = calculateMetrics(unproven);
    expect(metrics.revenue.mrr).toBe(0);
    expect(metrics.revenue.projected.mrr).toBe(proven.revenue.mrr);
    expect(metrics.revenue.monthlyArpu).toBe(proven.revenue.monthlyArpu);
    expect(metrics.unitEconomics.ltv).toBe(proven.unitEconomics.ltv);
  });

  it("leaves the example project's figures unchanged (all counts evidenced)", () => {
    const metrics = calculateMetrics(exampleProject);
    expect(metrics.revenue.mrr).toBe(50 * 50);
    expect(metrics.revenue.projected.mrr).toBe(metrics.revenue.mrr);
    expect(metrics.revenue.basis).toEqual({ customers: "known", acquisitions: "corroborated" });
  });
});

describe("calculateMetricsForView", () => {
  // Pre-revenue: 0 customers, 10 estimated acquisitions/mo, no Validation evidence.
  function preRevenue(): Project {
    return {
      ...exampleProject,
      pricing: { ...exampleProject.pricing, currentCustomers: known(0), expectedMonthlyCustomerGrowthPct: known(0) },
      acquisition: { ...exampleProject.acquisition, newCustomersAcquiredMonthly: estimated(10) },
      retention: { ...exampleProject.retention, monthlyChurnPct: known(0) },
      validation: { ...exampleProject.validation, hasPayingCustomers: 1 },
      revenueStreams: [],
    };
  }

  it("today is exactly calculateMetrics", () => {
    const project = preRevenue();
    expect(calculateMetricsForView(project, { kind: "today" })).toEqual(calculateMetrics(project));
  });

  it("plan treats the entered counts as real", () => {
    const project: Project = {
      ...preRevenue(),
      pricing: { ...preRevenue().pricing, currentCustomers: estimated(40) },
    };
    const plan = calculateMetricsForView(project, { kind: "plan" });
    expect(plan.revenue.mrr).toBe(50 * 40);
    expect(plan.revenue.projected).toEqual({ mrr: plan.revenue.mrr, arr: plan.revenue.arr, monthlyRevenue: plan.revenue.monthlyRevenue, annualRevenue: plan.revenue.annualRevenue });
    expect(calculateMetrics(project).revenue.mrr).toBe(0);
  });

  it("month N uses that month's forecast customers and cash, matching the forecast", async () => {
    const { forecastProject } = await import("../projectForecast");
    const project = preRevenue();
    const view = calculateMetricsForView(project, { kind: "month", month: 12 });
    const month12 = forecastProject(project, calculateMetrics(project), 12)[11];
    expect(month12.endingCustomers).toBe(120);
    expect(view.revenue.mrr).toBe(month12.mrr);
    expect(view.breakEven.remainingCustomersToBreakEven).toBe(
      Math.max(0, (view.breakEven.breakEvenCustomers ?? 0) - 120)
    );
    if (!view.funding.isProfitable) {
      expect(view.funding.runwayMonths).toBeCloseTo(month12.cashBalance / view.operating.monthlyBurn);
    }
  });

  it("clamps the month to the forecast horizon", () => {
    const project = preRevenue();
    expect(calculateMetricsForView(project, { kind: "month", month: 999 })).toEqual(
      calculateMetricsForView(project, { kind: "month", month: MAX_VIEW_MONTH })
    );
    expect(calculateMetricsForView(project, { kind: "month", month: 0 })).toEqual(
      calculateMetricsForView(project, { kind: "month", month: 1 })
    );
  });
});
