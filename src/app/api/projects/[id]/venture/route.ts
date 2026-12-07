import { createServerSupabaseClient } from "@/lib/supabase/server";
import { SupabaseProjectRepository } from "@/lib/projects/repository";
import { DomainError } from "@/lib/projects/errors";
import { applyVentureAction, ventureActionSchema } from "@/lib/venture/actions";
import { VentureRuleError } from "@/lib/venture/mutations";

export const runtime = "nodejs";

const fail = (code: string, message: string, status: number, extra: Record<string, unknown> = {}) =>
  Response.json({ error: { code, message, ...extra } }, { status });

/**
 * Founder actions on the business file. The signed-in owner is the founder, so
 * these run on the founder channel; AI writes go through MCP and stay pending.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return fail("FORBIDDEN", "Sign in required.", 401);
  const body = await request.json().catch(() => null) as { revision?: unknown; action?: unknown } | null;
  const action = ventureActionSchema.safeParse(body?.action);
  if (!action.success || typeof body?.revision !== "number") return fail("VALIDATION_FAILED", "Invalid action.", 400, { issues: action.error?.issues });
  const repository = new SupabaseProjectRepository(supabase);
  try {
    const project = await repository.getById((await params).id);
    if (!project) return fail("NOT_FOUND", "Project not found.", 404);
    if (project.revision !== body.revision) {
      return fail("REVISION_CONFLICT", "Project changed since it was loaded.", 409, { currentRevision: project.revision });
    }
    const outcome = applyVentureAction(project.venture, action.data);
    const saved = await repository.save({ ...project, venture: outcome.venture });
    await supabase.from("project_audit_events").insert({
      user_id: userId, project_id: saved.id, action: "update",
      revision_before: project.revision, revision_after: saved.revision,
      changes: [{ path: "venture", operation: action.data.type }],
    });
    return Response.json({ project: saved, help: outcome.help, itemId: outcome.itemId });
  } catch (error) {
    if (error instanceof VentureRuleError) return fail("RULE", error.message, 422, { rule: error.rule });
    if (error instanceof DomainError && error.code === "REVISION_CONFLICT") return fail(error.code, error.message, 409);
    return fail("INTERNAL_ERROR", "Project data is temporarily unavailable.", 500);
  }
}
