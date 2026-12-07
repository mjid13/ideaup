import { describe, expect, it } from "vitest";
import { applyVentureAction, ventureActionSchema } from "../actions";
import { recordAnswer } from "../mutations";
import { emptyVenture } from "../access";

describe("founder web actions", () => {
  it("starts a business file once and keeps an existing one", () => {
    const first = applyVentureAction(undefined, { type: "start" }).venture;
    const again = applyVentureAction(first, { type: "start" }).venture;
    expect(again).toBe(first);
  });

  it("records web answers as the founder's own", () => {
    const v = applyVentureAction(emptyVenture(), { type: "answer", key: "profile.idea", value: "مخبز" }).venture;
    expect(v.fields["profile.idea"]).toMatchObject({ value: "مخبز", author: "founder", confirmedByFounder: true });
  });

  it("turns an AI-relayed answer into founder content only through confirm", () => {
    const relayed = recordAnswer(emptyVenture(), { key: "profile.idea" }, "bakery", { channel: "assistant" });
    expect(relayed.fields["profile.idea"].author).toBeUndefined();
    const confirmed = applyVentureAction(relayed, { type: "confirm", key: "profile.idea" }).venture;
    expect(confirmed.fields["profile.idea"]).toMatchObject({ value: "bakery", author: "founder" });
    const edited = applyVentureAction(relayed, { type: "confirm", key: "profile.idea", editedValue: "home bakery" }).venture;
    expect(edited.fields["profile.idea"].author).toBe("founder_edited_ai");
  });

  it("rejects unknown fields and actions before they reach the mutations", () => {
    expect(ventureActionSchema.safeParse({ type: "answer", key: "venture.hack", value: "x" }).success).toBe(false);
    expect(ventureActionSchema.safeParse({ type: "setAuthor", key: "profile.idea" }).success).toBe(false);
  });

  it("refuses work before the coach starts", () => {
    expect(() => applyVentureAction(undefined, { type: "addItem", list: "products" })).toThrow(/not started/);
  });
});
