import { describe, expect, it } from "vitest";
import { emptyVenture, valueOf } from "../access";
import { addItem, confirmPending, pendingItems, recordAnswer, rejectPending, suggestFact, VentureRuleError } from "../mutations";
import { ventureSchema } from "../schema";

const v0 = emptyVenture("2026-12-01T00:00:00.000Z");

describe("authorship rules", () => {
  it("stores founder answers as founder content", () => {
    const v = recordAnswer(v0, { key: "profile.tradeName" }, "مخبز", { channel: "founder" });
    expect(v.fields["profile.tradeName"]).toMatchObject({ value: "مخبز", author: "founder", confirmedByFounder: true });
    expect(v.coach.attempts["profile.tradeName"]).toBe(1);
  });

  it("never lets assistant text become founder content without confirmation", () => {
    const v = recordAnswer(v0, { key: "valueProp.statement" }, "AI words", { channel: "assistant" });
    const slot = v.fields["valueProp.statement"];
    expect(slot.author).toBeUndefined();
    expect(slot.value).toBeUndefined();
    expect(slot.pending).toMatchObject({ kind: "via_assistant", value: "AI words" });
    expect(valueOf(v, "valueProp.statement")).toBeUndefined();
  });

  it("keeps the founder's existing answer while a suggestion is pending", () => {
    let v = recordAnswer(v0, { key: "valueProp.statement" }, "mine", { channel: "founder" });
    v = recordAnswer(v, { key: "valueProp.statement" }, "AI rewrite", { channel: "assistant" });
    expect(valueOf(v, "valueProp.statement")).toBe("mine");
  });

  it("marks confirmed suggestions founder, and edited ones founder_edited_ai", () => {
    const pending = recordAnswer(v0, { key: "valueProp.statement" }, "relayed", { channel: "assistant" });
    expect(confirmPending(pending, { key: "valueProp.statement" }).fields["valueProp.statement"].author).toBe("founder");
    const edited = confirmPending(pending, { key: "valueProp.statement" }, { editedValue: "my version" });
    expect(edited.fields["valueProp.statement"]).toMatchObject({ value: "my version", author: "founder_edited_ai" });
  });

  it("rejects AI facts for financial or judgment fields and facts without sources", () => {
    expect(() => suggestFact(v0, { key: "opex.marketing" }, 500, [{ label: "x", url: "https://e.com" }])).toThrow(VentureRuleError);
    expect(() => suggestFact(v0, { key: "valueProp.statement" }, "x", [{ label: "x", url: "https://e.com" }])).toThrow(/judgment/);
    expect(() => suggestFact(v0, { key: "market.demand" }, "big", [{ label: "a blog" }])).toThrow(/URL/);
  });

  it("keeps sourced facts pending until confirmed, then records ai_fact", () => {
    const sources = [{ label: "NCSI", url: "https://ncsi.gov.om" }];
    const v = suggestFact(v0, { key: "market.demand" }, "Demand grows 5%", sources);
    expect(valueOf(v, "market.demand")).toBeUndefined();
    expect(pendingItems(v)).toHaveLength(1);
    const confirmed = confirmPending(v, { key: "market.demand" });
    expect(confirmed.fields["market.demand"]).toMatchObject({ author: "ai_fact", confirmedByFounder: true, sources });
    expect(rejectPending(v, { key: "market.demand" }).fields["market.demand"].pending).toBeUndefined();
  });

  it("addresses list items by id and validates kinds", () => {
    const { venture, itemId } = addItem(v0, "products");
    const v = recordAnswer(venture, { key: "products.price", itemId }, "1,250.5", { channel: "founder" });
    expect(valueOf(v, "products.price", itemId)).toBe(1250.5);
    expect(() => recordAnswer(v, { key: "products.price", itemId }, "cheap", { channel: "founder" })).toThrow(/number/);
    expect(() => recordAnswer(v, { key: "products.price" }, 1, { channel: "founder" })).toThrow(/item id/);
    expect(() => recordAnswer(v, { key: "profile.businessType" }, "bakery", { channel: "founder" })).toThrow(/one of/);
    expect(ventureSchema.safeParse(v).success).toBe(true);
  });

  it("does not mutate its input", () => {
    const before = JSON.stringify(v0);
    recordAnswer(v0, { key: "profile.tradeName" }, "x", { channel: "founder" });
    expect(JSON.stringify(v0)).toBe(before);
  });
});
