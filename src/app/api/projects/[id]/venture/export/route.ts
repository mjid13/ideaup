import { createServerSupabaseClient } from "@/lib/supabase/server";
import { SupabaseProjectRepository } from "@/lib/projects/repository";
import { buildBusinessPack } from "@/lib/venture/export/pack";
import { localDevMode } from "@/lib/venture/localDev";
import { ventureSchema } from "@/lib/venture/schema";
import type { Venture } from "@/lib/venture/types";

export const runtime = "nodejs";

/** Downloads the SME Authority business pack (ZIP). Session-authenticated: no public or signed links. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return Response.json({ error: { code: "FORBIDDEN", message: "Sign in required." } }, { status: 401 });
  const project = await new SupabaseProjectRepository(supabase).getById((await params).id).catch(() => null);
  if (!project) return Response.json({ error: { code: "NOT_FOUND", message: "Project not found." } }, { status: 404 });
  if (!project.venture) return Response.json({ error: { code: "VALIDATION_FAILED", message: "The founder coach has not started for this project." } }, { status: 400 });
  try {
    return await zipResponse(project.venture, project.basicInfo.name);
  } catch {
    return Response.json({ error: { code: "INTERNAL_ERROR", message: "The business pack could not be built." } }, { status: 500 });
  }
}

async function zipResponse(venture: Venture, name: string | undefined) {
  const { zip } = await buildBusinessPack(venture, new Date());
  const ascii = (name || "business").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "business";
  const utf8 = encodeURIComponent(`${name || "business"}-sme-pack.zip`);
  return new Response(zip as BodyInit, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${ascii}-sme-pack.zip"; filename*=UTF-8''${utf8}`,
      "Cache-Control": "private, no-store",
    },
  });
}

/** Browser-only dev mode: build the pack from the business file the client sends. */
export async function POST(request: Request) {
  if (!localDevMode()) return Response.json({ error: { code: "NOT_FOUND", message: "Not available." } }, { status: 404 });
  const body = await request.json().catch(() => null) as { venture?: unknown; name?: unknown } | null;
  const venture = ventureSchema.safeParse(body?.venture);
  if (!venture.success) return Response.json({ error: { code: "VALIDATION_FAILED", message: "Invalid business file." } }, { status: 400 });
  try {
    return await zipResponse(venture.data as Venture, typeof body?.name === "string" ? body.name.slice(0, 200) : undefined);
  } catch (error) {
    console.error("[venture export, local dev]", error);
    return Response.json({ error: { code: "INTERNAL_ERROR", message: "The business pack could not be built." } }, { status: 500 });
  }
}
