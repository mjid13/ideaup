"use client";

import { useCallback, useEffect, useState } from "react";
import { projectRepository } from "@/lib/storage/browserRepository";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { applyVentureAction, type VentureAction } from "@/lib/venture/actions";
import type { HelpRelease } from "@/lib/venture/coach/engine";
import { VentureRuleError } from "@/lib/venture/mutations";
import type { Project } from "@/types";

export interface DispatchResult { ok: boolean; help?: HelpRelease; itemId?: string; error?: string; rule?: string }

/**
 * Loads the project and applies founder actions. Hosted: the server applies
 * the action (POST /venture). Local dev without Supabase: the same pure
 * function runs in the browser and the project is saved locally.
 */
export function useVenture(projectId: string) {
  const [project, setProject] = useState<Project | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setProject(await projectRepository.getById(projectId));
    } catch (e) {
      setError((e as Error).message);
      setProject(null);
    }
  }, [projectId]);

  useEffect(() => {
    let cancelled = false;
    projectRepository.getById(projectId)
      .then((loaded) => { if (!cancelled) setProject(loaded); })
      .catch((e: Error) => { if (!cancelled) { setError(e.message); setProject(null); } });
    return () => { cancelled = true; };
  }, [projectId]);

  const dispatch = useCallback(async (action: VentureAction): Promise<DispatchResult> => {
    if (!project) return { ok: false };
    setBusy(true);
    setError(null);
    try {
      if (isSupabaseConfigured()) {
        const response = await fetch(`/api/projects/${encodeURIComponent(project.id)}/venture`, {
          method: "POST", headers: { "content-type": "application/json" }, cache: "no-store",
          body: JSON.stringify({ revision: project.revision, action }),
        });
        const body = await response.json().catch(() => ({})) as { project?: Project; help?: HelpRelease; itemId?: string; error?: { code?: string; message?: string; rule?: string } };
        if (!response.ok || !body.project) {
          if (body.error?.code === "REVISION_CONFLICT") await reload();
          const message = body.error?.message ?? "Request failed.";
          setError(message);
          return { ok: false, error: message, rule: body.error?.rule ?? body.error?.code };
        }
        setProject(body.project);
        return { ok: true, help: body.help, itemId: body.itemId };
      }
      const outcome = applyVentureAction(project.venture, action);
      const next = { ...project, venture: outcome.venture, updatedAt: new Date().toISOString() };
      await projectRepository.save(next);
      setProject({ ...next });
      return { ok: true, help: outcome.help, itemId: outcome.itemId };
    } catch (e) {
      const message = e instanceof VentureRuleError || e instanceof Error ? e.message : "Request failed.";
      setError(message);
      return { ok: false, error: message, rule: e instanceof VentureRuleError ? e.rule : undefined };
    } finally {
      setBusy(false);
    }
  }, [project, reload]);

  return { project, venture: project?.venture, busy, error, dispatch, reload, replaceProject: setProject, clearError: () => setError(null) };
}
