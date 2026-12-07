import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyVenture } from "../access";

vi.mock("server-only", () => ({}));

const create = vi.fn();
const constructed: Array<Record<string, unknown>> = [];
vi.mock("openai", () => ({
  default: class {
    chat = { completions: { create } };
    constructor(options: Record<string, unknown>) { constructed.push(options); }
  },
}));

const { builtinCoachEnabled, coachProvider, runBuiltinCoach } = await import("../coach/builtin");

function clearKeys() {
  for (const key of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "OPENAI_API_KEY", "DEEPSEEK_API_KEY", "COACH_PROVIDER", "COACH_MODEL"]) vi.stubEnv(key, "");
}

afterEach(() => { vi.unstubAllEnvs(); create.mockReset(); constructed.length = 0; });

describe("built-in coach providers", () => {
  it("picks the provider from COACH_PROVIDER or the first key present", () => {
    clearKeys();
    expect(coachProvider()).toBeNull();
    vi.stubEnv("DEEPSEEK_API_KEY", "d");
    expect(coachProvider()).toBe("deepseek");
    vi.stubEnv("OPENAI_API_KEY", "o");
    expect(coachProvider()).toBe("openai");
    vi.stubEnv("COACH_PROVIDER", "deepseek");
    expect(coachProvider()).toBe("deepseek");
    vi.stubEnv("COACH_PROVIDER", "anthropic");
    expect(coachProvider()).toBeNull(); // requested but no key
  });

  it("is enabled only with the flag and a usable provider", () => {
    clearKeys();
    vi.stubEnv("FEATURE_BUILTIN_COACH", "1");
    expect(builtinCoachEnabled()).toBe(false);
    vi.stubEnv("OPENAI_API_KEY", "o");
    expect(builtinCoachEnabled()).toBe(true);
  });

  it("runs the tool loop on DeepSeek and stores the answer as pending only", async () => {
    clearKeys();
    vi.stubEnv("DEEPSEEK_API_KEY", "d");
    create
      .mockResolvedValueOnce({ choices: [{ message: { role: "assistant", content: null, tool_calls: [
        { id: "c1", type: "function", function: { name: "record_founder_answer", arguments: JSON.stringify({ key: "profile.idea", value: "مخبز منزلي" }) } },
        { id: "c2", type: "function", function: { name: "record_founder_answer", arguments: "{not json" } },
      ] } }] })
      .mockResolvedValueOnce({ choices: [{ message: { role: "assistant", content: "شكرًا. من هم عملاؤك؟" } }] });

    const turn = await runBuiltinCoach(emptyVenture(), [], "فكرتي مخبز منزلي");

    expect(turn.reply).toBe("شكرًا. من هم عملاؤك؟");
    expect(turn.recorded).toEqual([{ key: "profile.idea", itemId: undefined }]);
    expect(turn.venture.fields["profile.idea"].author).toBeUndefined();
    expect(turn.venture.fields["profile.idea"].pending).toMatchObject({ value: "مخبز منزلي", kind: "via_assistant" });
    expect(constructed[0]).toMatchObject({ baseURL: "https://api.deepseek.com" });
    const first = create.mock.calls[0][0];
    expect(first).toMatchObject({ model: "deepseek-flash", thinking: { type: "disabled" } });
    expect(first.messages[0].role).toBe("system");
    const second = create.mock.calls[1][0];
    const toolResults = second.messages.filter((m: { role: string }) => m.role === "tool");
    expect(toolResults).toHaveLength(2);
    expect(toolResults[1].content).toMatch(/invalid_json/);
  });

  it("uses OpenAI with its own key and the model override, without DeepSeek options", async () => {
    clearKeys();
    vi.stubEnv("OPENAI_API_KEY", "o");
    vi.stubEnv("COACH_MODEL", "gpt-test");
    create.mockResolvedValueOnce({ choices: [{ message: { role: "assistant", content: "Hello" } }] });
    const turn = await runBuiltinCoach(emptyVenture(), [{ role: "user", content: "hi" }, { role: "assistant", content: "hey" }], "start");
    expect(turn.reply).toBe("Hello");
    expect(turn.changed).toBe(false);
    expect(constructed[0]).toEqual({ apiKey: "o" });
    const params = create.mock.calls[0][0];
    expect(params.model).toBe("gpt-test");
    expect(params).not.toHaveProperty("thinking");
    expect(params.messages.map((m: { role: string }) => m.role)).toEqual(["system", "user", "assistant", "user"]);
  });
});
