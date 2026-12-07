import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/.well-known/oauth-protected-resource/mcp/route";

afterEach(() => { vi.unstubAllEnvs(); });

describe("protected resource metadata", () => {
  it("announces exactly the configured MCP URL, so token audience and connect URL match", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pk");
    vi.stubEnv("MCP_RESOURCE_URL", "https://ideakill.up.railway.app/mcp/");
    const body = await GET().json() as { resource: string };
    expect(body.resource).toBe("https://ideakill.up.railway.app/mcp");
  });
});
