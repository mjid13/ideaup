import { describe, expect, it, vi } from "vitest";
import { McpServer } from "@modelcontextprotocol/server";
import { createEmptyProject } from "@/lib/storage/factory";
import { storedProjectData } from "@/lib/projects/storageCodec";
import type { Project } from "@/types";
import { emptyVenture } from "@/lib/venture/access";
import type { McpToolContext } from "../context";
import { registerCoachTools } from "../tools/coach";
import { registerWriteTools } from "../tools/write";

const projectId = "11111111-1111-4111-8111-111111111111";

function baseProject(withVenture = true): Project {
  const value = createEmptyProject();
  value.basicInfo.name = "Test";
  return { ...value, id: projectId, revision: 3, ...(withVenture ? { venture: emptyVenture() } : {}) };
}

type Handler = (args: never, extra: unknown) => Promise<{
  structuredContent?: { data: Record<string, unknown> }; isError?: boolean; content: Array<{ text?: string }>;
  resultType?: string; inputRequests?: Record<string, unknown>;
}>;

function harness(project = baseProject()) {
  let stored = project;
  const rpc = vi.fn(async (_name: string, args: Record<string, unknown>) => ({
    data: {
      id: projectId, name: stored.basicInfo.name, schema_version: 1, revision: stored.revision + 1,
      data: args.project_data, created_at: stored.createdAt, updated_at: new Date().toISOString(),
    },
    error: null,
  }));
  const instance = new McpServer({ name: "test", version: "0.0.0" });
  const ctx = {
    db: { rpc },
    limit: async () => undefined,
    connection: async () => ({ access_mode: "write", status: "active", allow_create: true }),
    requireWrite: async () => ({ access_mode: "write", status: "active", allow_create: true }),
    readProject: async () => stored,
    grantedProjects: async () => [stored],
  } as unknown as McpToolContext;
  registerCoachTools(instance, ctx);
  registerWriteTools(instance, ctx);
  const tools = (instance as unknown as { _registeredTools: Record<string, { handler: Handler }> })._registeredTools;
  const savedVenture = (call = 0) => (rpc.mock.calls[call][1].project_data as { venture?: Project["venture"] }).venture;
  return { rpc, tools, savedVenture, set: (p: Project) => { stored = p; } };
}

const guards = { expected_revision: 3, idempotency_key: "idem-key-123456" };

describe("coach tools", () => {
  it("creates the business file on start and returns the rules and first question", async () => {
    const { tools, savedVenture } = harness(baseProject(false));
    const response = await tools.coach_start_session.handler({ project_id: projectId, ...guards } as never, {});
    const data = response.structuredContent!.data;
    expect(data.yourRole).toMatch(/coach, not the author/);
    expect((data.nextStep as { key: string }).key).toBe("profile.tradeName");
    expect(savedVenture()?.templateKey).toBe("sme-oman-2026");
  });

  it("stores an AI-recorded answer as pending, never as founder content", async () => {
    const { tools, savedVenture } = harness();
    const response = await tools.coach_record_answer.handler({ project_id: projectId, ...guards, key: "profile.idea", value: "مخبز" } as never, {});
    expect(response.isError).toBeFalsy();
    const slot = savedVenture()!.fields["profile.idea"];
    expect(slot.value).toBeUndefined();
    expect(slot.author).toBeUndefined();
    expect(slot.pending).toMatchObject({ value: "مخبز", kind: "via_assistant" });
    expect(response.structuredContent!.data.confirmUrl).toMatch(/\/coach\/confirm$/);
  });

  it("relays the question when the client cannot elicit", async () => {
    const { tools, rpc } = harness();
    const response = await tools.coach_ask_founder.handler({ project_id: projectId, ...guards, key: "profile.idea" } as never, {});
    expect(response.structuredContent!.data.mode).toBe("relay");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("asks through elicitation and records the accepted answer as founder content", async () => {
    const { tools, savedVenture } = harness();
    const elicitCtx = { mcpReq: { envelope: { clientCapabilities: { elicitation: {} } } } };
    const first = await tools.coach_ask_founder.handler({ project_id: projectId, ...guards, key: "profile.idea" } as never, elicitCtx);
    expect(JSON.stringify(first)).toMatch(/elicitation\/create|inputRequests|input_required/);
    const answered = { mcpReq: { ...elicitCtx.mcpReq, inputResponses: { answer: { action: "accept", content: { answer: "مخبز" } } } } };
    const second = await tools.coach_ask_founder.handler({ project_id: projectId, ...guards, key: "profile.idea" } as never, answered);
    expect(second.structuredContent!.data.recorded).toBe("founder");
    expect(savedVenture()!.fields["profile.idea"]).toMatchObject({ value: "مخبز", author: "founder" });
  });

  it("rejects AI facts for financial fields and facts without sources", async () => {
    const { tools, set } = harness();
    let v = emptyVenture();
    const { addItem } = await import("@/lib/venture/mutations");
    const added = addItem(v, "products");
    v = added.venture;
    set({ ...baseProject(), venture: v });
    const financial = await tools.coach_suggest_fact.handler({
      project_id: projectId, ...guards, key: "products.price", item_id: added.itemId, value: 2,
      sources: [{ label: "x", url: "https://example.com" }],
    } as never, {});
    expect(financial.isError).toBe(true);
    expect(financial.content[0].text).toMatch(/financial/);
    const unsourced = await tools.coach_suggest_fact.handler({
      project_id: projectId, ...guards, key: "market.demand", value: "big", sources: [{ label: "my head" }],
    } as never, {});
    expect(unsourced.isError).toBe(true);
  });

  it("refuses help before an attempt", async () => {
    const { tools } = harness();
    const response = await tools.coach_request_help.handler({ project_id: projectId, ...guards, key: "profile.idea" } as never, {});
    expect(response.isError).toBe(true);
    expect(response.content[0].text).toMatch(/first attempt/);
  });

  it("blocks update_project from writing the business file", async () => {
    const { tools, rpc } = harness();
    const response = await tools.update_project.handler({
      project_id: projectId, ...guards, reason: "sneak",
      changes: [{ path: "venture.fields", value: {} }],
    } as never, {});
    expect(response.isError).toBe(true);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("keeps the venture slice encrypted-compatible in stored data", () => {
    const data = storedProjectData(baseProject()) as Record<string, unknown>;
    expect(JSON.stringify(data)).toContain("sme-oman-2026");
  });
});
