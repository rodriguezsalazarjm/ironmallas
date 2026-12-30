import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseConfig } from "@/lib/supabase/config";
import type { Database } from "@/lib/supabase/database.types";
import type { LeadInput } from "./schema";
export type StoredLead = LeadInput & { source: "web_form"; submittedAt: string };
export type SaveLeadResult = { ok: true; id: string } | { ok: false; reason: "not_configured" | "failed" };
export async function saveLead(lead: StoredLead, rateKey: string): Promise<SaveLeadResult> {
  const config = supabaseConfig();
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!config || !secret || (process.env.LEAD_RATE_LIMIT_SECRET?.length ?? 0) < 32) {
    console.error("lead_not_saved", JSON.stringify({ reason: "not_configured" }));
    return { ok: false, reason: "not_configured" };
  }
  try {
    const db = createClient<Database>(config.url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.rpc("submit_public_lead", { payload: lead, rate_key: rateKey });
    if (error || !data) {
      // Code only: the database message may echo submitted values.
      console.error("lead_not_saved", JSON.stringify({ reason: error ? "database" : "rate_limited", code: error?.code }));
      return { ok: false, reason: "failed" };
    }
    return { ok: true, id: data };
  } catch {
    console.error("lead_not_saved", JSON.stringify({ reason: "network" }));
    return { ok: false, reason: "failed" };
  }
}
