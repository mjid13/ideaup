import { describe, expect, it } from "vitest";
import { currentValue, evidenceBasis, PAYING_CUSTOMER_EVIDENCE_MIN, revenueDrivers } from "../evidence";
import { estimated, known, unknownValue } from "@/types";

const noPaying = { hasPayingCustomers: 1 };
const somePaying = { hasPayingCustomers: PAYING_CUSTOMER_EVIDENCE_MIN };

describe("evidenceBasis", () => {
  it("always counts a measured figure", () => {
    expect(evidenceBasis(known(10), noPaying)).toBe("known");
  });

  it("counts an estimate only when Validation confirms paying customers", () => {
    expect(evidenceBasis(estimated(10), noPaying)).toBe("unproven");
    expect(evidenceBasis(estimated(10), { hasPayingCustomers: PAYING_CUSTOMER_EVIDENCE_MIN - 1 })).toBe("unproven");
    expect(evidenceBasis(estimated(10), somePaying)).toBe("corroborated");
  });

  it("never counts an unknown placeholder or a missing field", () => {
    expect(evidenceBasis(unknownValue(10), { hasPayingCustomers: 5 })).toBe("unproven");
    expect(evidenceBasis(undefined, { hasPayingCustomers: 5 })).toBe("unproven");
  });
});

describe("currentValue / revenueDrivers", () => {
  it("zeroes unproven figures and clamps negatives", () => {
    expect(currentValue(estimated(10), noPaying)).toBe(0);
    expect(currentValue(known(-3), noPaying)).toBe(0);
  });

  it("keeps the entered counts as the projection", () => {
    const drivers = revenueDrivers({
      pricing: { currentCustomers: estimated(40) },
      acquisition: { newCustomersAcquiredMonthly: known(6) },
      validation: noPaying,
    });
    expect(drivers.current).toEqual({ customers: 0, newCustomersPerMonth: 6 });
    expect(drivers.projected).toEqual({ customers: 40, newCustomersPerMonth: 6 });
    expect(drivers.basis).toEqual({ customers: "unproven", acquisitions: "known" });
  });
});
