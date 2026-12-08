import { isSupabaseConfigured } from "@/lib/supabase/env";

/**
 * Browser-only dev mode (no Supabase, not production): projects live in
 * localStorage, so the coach chat and export routes take the business file in
 * the request body instead of loading it from the database. Never true in
 * production or when Supabase is configured.
 */
export function localDevMode(): boolean {
  return process.env.NODE_ENV !== "production" && !isSupabaseConfigured();
}
