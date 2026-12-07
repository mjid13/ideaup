import type { ProjectRow } from "@/lib/projects/codec";
import { projectFromStoredRow, storedProjectData } from "@/lib/projects/storageCodec";
import type { FieldChange } from "@/lib/projects/mutations";
import { DomainError } from "@/lib/projects/errors";
import type { Project } from "@/types";
import type { McpToolContext } from "../context";
import { COST } from "../rateLimit";
import { publicMcpPath } from "../paths";

/**
 * The audit table is read by the project owner at /settings/connections, so it
 * records the public path and reason without copying sensitive project values.
 */
export function auditPayload(reason: string, diff: FieldChange[], operation?: string) {
  return {
    reason,
    source: "mcp",
    changes: diff.map((change) => ({
      path: publicMcpPath(change.path),
      ...(operation ? { op: operation } : {}),
      ...(change.quality ? { quality: change.quality } : {}),
    })),
  };
}

export interface CommitInput {
  projectId: string;
  expectedRevision: number;
  idempotencyKey: string;
  reason: string;
  operation?: string;
  apply: (previous: Project) => { project: Project; diff: FieldChange[] };
}

/** Revision check, idempotency, audit, and rate limiting for every MCP write. */
export async function commitProjectMutation(ctx: McpToolContext, input: CommitInput) {
  await ctx.requireWrite();
  await ctx.limit("write", { limit: 20, cost: COST.write });
  const previous = await ctx.readProject(input.projectId);
  if (previous.revision !== input.expectedRevision) {
    throw new DomainError("REVISION_CONFLICT", "The project changed since it was read.", {
      currentRevision: previous.revision, updatedAt: previous.updatedAt,
    });
  }
  const applied = input.apply(previous);
  const { data, error } = await ctx.db.rpc("apply_project_mutation", {
    target_project_id: input.projectId, expected_revision: input.expectedRevision,
    request_idempotency_key: input.idempotencyKey,
    project_name: applied.project.basicInfo.name, project_data: storedProjectData(applied.project),
    allowed_changes: auditPayload(input.reason, applied.diff, input.operation),
  });
  if (error) throw error;
  return { previous, updated: projectFromStoredRow(data as ProjectRow), diff: applied.diff };
}
