/** Excel-compatible NPV: discounts values[0] by one period, like =NPV(rate, values). */
export function excelNpv(rate: number, values: number[]): number {
  return values.reduce((sum, value, i) => sum + value / (1 + rate) ** (i + 1), 0);
}

/** IRR over cash flows starting at period 0. Returns null when no sign change or no convergence (Excel's #NUM!). */
export function irr(flows: number[], guess = 0.1): number | null {
  if (!flows.some((f) => f > 0) || !flows.some((f) => f < 0)) return null;
  const npvAt = (r: number) => flows.reduce((s, f, t) => s + f / (1 + r) ** t, 0);
  // Newton first (Excel's method), bisection as a fallback.
  let rate = guess;
  for (let i = 0; i < 100; i++) {
    const value = npvAt(rate);
    const derivative = flows.reduce((s, f, t) => s - (t * f) / (1 + rate) ** (t + 1), 0);
    if (!Number.isFinite(value) || !Number.isFinite(derivative) || derivative === 0) break;
    const next = rate - value / derivative;
    if (Math.abs(next - rate) < 1e-12) return next;
    if (next <= -0.9999) break;
    rate = next;
  }
  let low = -0.9999;
  let high = 10;
  if (npvAt(low) * npvAt(high) > 0) return null;
  for (let i = 0; i < 300; i++) {
    const mid = (low + high) / 2;
    if (npvAt(low) * npvAt(mid) <= 0) high = mid; else low = mid;
    if (high - low < 1e-12) return mid;
  }
  return (low + high) / 2;
}

/** Template-style ratio: (a / b) * 100, or null where Excel would show #DIV/0!. */
export function pct(a: number, b: number): number | null {
  return b === 0 ? null : (a / b) * 100;
}

export function sum(values: number[]): number {
  return values.reduce((s, v) => s + v, 0);
}
