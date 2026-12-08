import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { SupabaseProjectRepository } from "@/lib/projects/repository";
import { DomainError } from "@/lib/projects/errors";
import { enforceDurableRateLimit } from "@/lib/mcp/rateLimit";
import { builtinCoachEnabled, runBuiltinCoach } from "@/lib/venture/coach/builtin";
import { localDevMode } from "@/lib/venture/localDev";
import { ventureSchema } from "@/lib/venture/schema";

export const runtime = "nodejs";

const bodySchema = z.object({
  revision: z.number().int().positive(),
  message: z.string().min(1).max(4000),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(8000) })).max(40),
});

const fail = (code: string, message: string, status: number) => Response.json({ error: { code, message } }, { status });

/** Feature probe for the UI. */
export async function GET() {
  return Response.json({ enabled: builtinCoachEnabled(), local: localDevMode() });
}

const localBodySchema = bodySchema.omit({ revision: true }).extend({ venture: ventureSchema });

/** Browser-only dev mode: the client sends its locally stored business file. */
async function localTurn(request: Request) {
  const body = localBodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail("VALIDATION_FAILED", "Invalid request.", 400);
  try {
    const turn = await runBuiltinCoach(body.data.venture, body.data.history, body.data.message);
    return Response.json({ reply: turn.reply, venture: turn.venture, recorded: turn.recorded });
  } catch (error) {
    console.error("[coach chat, local dev]", error);
    return fail("INTERNAL_ERROR", "The coach could not reply. Check the provider key and the server log.", 502);
  }
}

/** One coaching turn with the built-in coach (FEATURE_BUILTIN_COACH=1). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!builtinCoachEnabled()) return fail("NOT_FOUND", "The built-in coach is not enabled.", 404);
  if (localDevMode()) return localTurn(request);
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return fail("FORBIDDEN", "Sign in required.", 401);
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail("VALIDATION_FAILED", "Invalid request.", 400);
  try {
    // Each turn costs model tokens: a tighter per-user ceiling than reads.
    await enforceDurableRateLimit(supabase, "builtin_coach", `coach:${userId}`, { limit: 30, cost: 1 });
    const repository = new SupabaseProjectRepository(supabase);
    const project = await repository.getById((await params).id);
    if (!project) return fail("NOT_FOUND", "Project not found.", 404);
    if (!project.venture) return fail("VALIDATION_FAILED", "The founder coach has not started for this project.", 400);
    if (project.revision !== body.data.revision) return fail("REVISION_CONFLICT", "Project changed since it was loaded.", 409);
    const turn = await runBuiltinCoach(project.venture, body.data.history, body.data.message);
    const saved = turn.changed ? await repository.save({ ...project, venture: turn.venture }) : project;
    if (turn.changed) {
      await supabase.from("project_audit_events").insert({
        user_id: userId, project_id: saved.id, action: "update",
        revision_before: project.revision, revision_after: saved.revision,
        changes: [{ path: "venture", operation: "builtin_coach" }],
      });
    }
    return Response.json({ reply: turn.reply, project: saved, recorded: turn.recorded });
  } catch (error) {
    if (error instanceof DomainError && error.code === "RATE_LIMITED") return fail(error.code, "Too many messages. Wait a minute and try again.", 429);
    if (error instanceof DomainError && error.code === "REVISION_CONFLICT") return fail(error.code, error.message, 409);
    return fail("INTERNAL_ERROR", "The coach could not reply. Try again.", 502);
  }
}
