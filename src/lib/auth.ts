import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { supabaseConfig } from "./supabase/config";
import { createSupabaseServer } from "./supabase/server";

export const requireAdmin = cache(async () => {
  // Admin pages are per-request: stops prefetch prerenders here instead of erroring on Date.now() downstream.
  await connection();
  if (!supabaseConfig()) redirect("/admin/login");
  const db = await createSupabaseServer();
  // Signature and expiry are verified locally; the active profile below is what grants access, on every request.
  const { data, error } = await db.auth.getClaims();
  if (error || !data) redirect("/admin/login");
  const { data: profile, error: profileError } = await db.from("profiles").select("*").eq("id", data.claims.sub).eq("active", true).single();
  if (profileError || !profile || !["ADMIN", "SUPERADMIN"].includes(profile.role)) redirect("/admin/login?error=access");
  return { db, profile };
});
