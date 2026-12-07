import { afterEach, describe, expect, it, vi } from "vitest";
import { McpServer } from "@modelcontextprotocol/server";
import type { McpToolContext } from "../context";
import { registerCoachTools } from "../tools/coach";
import { COACH_APP_URI } from "../tools/coachApp";

vi.mock("server-only", () => ({}));

interface Registry {
  _registeredResources: Record<string, unknown>;
  _registeredTools: Record<string, { _meta?: Record<string, unknown> }>;
}

function build() {
  const server = new McpServer({ name: "t", version: "0" });
  registerCoachTools(server, {} as McpToolContext);
  return server as unknown as Registry;
}

afterEach(() => { vi.unstubAllEnvs(); });

describe("feature flags", () => {
  it("hides the MCP App view by default", () => {
    const r = build();
    expect(r._registeredResources[COACH_APP_URI]).toBeUndefined();
    expect(r._registeredTools.coach_check_stage._meta).toBeUndefined();
  });

  it("links coach results to the view when FEATURE_MCP_APPS=1", () => {
    vi.stubEnv("FEATURE_MCP_APPS", "1");
    const r = build();
    expect(r._registeredResources[COACH_APP_URI]).toBeDefined();
    expect(r._registeredTools.coach_check_stage._meta).toEqual({ ui: { resourceUri: COACH_APP_URI } });
  });

  it("keeps the built-in coach off unless flagged and keyed", async () => {
    const { builtinCoachEnabled } = await import("@/lib/venture/coach/builtin");
    vi.stubEnv("FEATURE_BUILTIN_COACH", "");
    expect(builtinCoachEnabled()).toBe(false);
    vi.stubEnv("FEATURE_BUILTIN_COACH", "1");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "");
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("DEEPSEEK_API_KEY", "");
    vi.stubEnv("COACH_PROVIDER", "");
    expect(builtinCoachEnabled()).toBe(false);
    vi.stubEnv("ANTHROPIC_API_KEY", "test");
    expect(builtinCoachEnabled()).toBe(true);
  });
});
