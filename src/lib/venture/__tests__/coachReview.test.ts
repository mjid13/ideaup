import { describe, expect, it } from "vitest";
import { emptyVenture } from "../access";
import { allowedHelpLevel, finishStage, nextStep, requestHelp } from "../coach/engine";
import { recordAnswer } from "../mutations";
import { answerQuiz, buildQuiz, consistencyIssues, evidenceIssues, reviewVenture, startQuiz } from "../review";
import { addWith, answer, sampleVenture } from "./fixture";

describe("coach engine", () => {
  it("always starts with a question to the founder", () => {
    const step = nextStep(emptyVenture());
    expect(step.kind).toBe("question");
    if (step.kind === "question") expect(step.key).toBe("profile.tradeName");
  });

  it("locks help until the founder attempts, then releases one level at a time", () => {
    const v = emptyVenture();
    expect(allowedHelpLevel(v, "profile.idea")).toBe(0);
    expect(() => requestHelp(v, "profile.idea")).toThrow(/attempt/);
    const tried = recordAnswer(v, { key: "profile.idea" }, "a bakery", { channel: "founder" });
    const first = requestHelp(tried, "profile.idea");
    expect(first.help.kind).toBe("hint");
    const second = requestHelp(first.venture, "profile.idea");
    expect(second.help.kind).toBe("concept");
    const third = requestHelp(second.venture, "profile.idea");
    const fourth = requestHelp(third.venture, "profile.idea");
    expect(fourth.help.kind).toBe("options");
    expect(() => requestHelp(fourth.venture, "profile.idea")).toThrow(/already/);
  });

  it("counts an assistant-relayed answer as an attempt but not as an answer", () => {
    const v = recordAnswer(emptyVenture(), { key: "profile.tradeName" }, "x", { channel: "assistant" });
    const step = nextStep(v);
    expect(step.kind === "question" && step.key).toBe("profile.tradeName");
    expect(allowedHelpLevel(v, "profile.tradeName")).toBe(1);
  });

  it("asks to add list items, then walks each item's fields", () => {
    let v = emptyVenture();
    for (const [k, val] of Object.entries({ "profile.tradeName": "x", "profile.idea": "x", "profile.businessType": "service", "profile.status": "new", "profile.productDescription": "x", "profile.location": "x", "profile.preparedBy": "x" })) v = answer(v, k, val);
    const step = nextStep(v);
    expect(step).toMatchObject({ kind: "add_item", list: "owners" });
    v = addWith(v, "owners", { name: "A" }).venture;
    expect(nextStep(v)).toMatchObject({ kind: "question", key: "owners.nationality" });
  });

  it("hides questions that don't apply to a digital business", () => {
    let v = answer(emptyVenture(), "profile.businessType", "digital");
    v = { ...v, coach: { ...v.coach, stage: "operations" } };
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const step = nextStep(v);
      if (step.kind !== "question") break;
      seen.add(step.key);
      v = recordAnswer(v, { key: step.key, itemId: step.itemId }, step.enumValues?.[0] ?? (["number", "integer", "money", "percent"].includes(step.fieldKind) ? 1 : step.fieldKind === "list" ? ["x"] : "x"), { channel: "founder" });
    }
    expect([...seen].some((k) => k.startsWith("materials."))).toBe(false);
  });

  it("requires a complete stage and a reflection to move on", () => {
    expect(() => finishStage(emptyVenture(), "idea", "long enough reflection text here")).toThrow(/still has/);
    const v = sampleVenture();
    expect(() => finishStage(v, "idea", "short")).toThrow(/reflection/);
    const done = finishStage(v, "idea", "I learned that my customers are cafés, not households.");
    expect(done.coach.stage).toBe("customer");
    expect(done.reflections).toHaveLength(1);
  });
});

describe("review engine", () => {
  it("detects seeded inconsistencies and missing evidence", () => {
    let v = sampleVenture();
    v = answer(v, "profile.location", "");
    v = addWith(v, "owners", { name: "B", sharePct: 0.5 }).venture; // shares now 150%
    v = addWith(v, "products", { name: "بلا سعر", capacityMethod: "direct", maxAnnualCapacity: 100 }).venture;
    v = addWith(v, "licences", { name: "دفاع مدني" }).venture;
    v = answer(v, "market.demand", "big");
    const ids = [...consistencyIssues(v), ...evidenceIssues(v)].map((i) => i.id.split(".")[0] + "." + (i.id.split(".")[1] ?? ""));
    expect(ids).toEqual(expect.arrayContaining(["rent.location", "owners.share", "source.market", "quote.construction", "licence." + ids.find((x) => x.startsWith("licence."))!.split(".")[1]]));
    expect(consistencyIssues(v).some((i) => i.id.startsWith("price."))).toBe(true);
    expect(consistencyIssues(v).some((i) => i.id === "alternatives.competitors")).toBe(true);
  });

  it("flags low owner contribution and template traps", () => {
    const v = answer(sampleVenture(), "profile.requestedLoan", 42000);
    const review = reviewVenture(v);
    expect(review.issues.map((i) => i.id)).toEqual(expect.arrayContaining(["loan.equity", "template.interest_three_quarters", "template.revenue_capacity"]));
  });

  it("builds a defence quiz from the founder's own numbers and grades it", () => {
    const v = sampleVenture();
    const quiz = buildQuiz(v);
    expect(quiz.length).toBeGreaterThanOrEqual(3);
    let s = startQuiz(v);
    for (const q of quiz) s = answerQuiz(s, q.id, q.expected * 1.02);
    expect(s.coach.quiz?.passedAt).toBeDefined();
    let f = startQuiz(v);
    for (const q of quiz) f = answerQuiz(f, q.id, q.expected * 3);
    expect(f.coach.quiz?.passedAt).toBeUndefined();
  });
});
