import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { supabaseConfig } from "./supabase/config";
import { createSupabaseServer } from "./supabase/server";

const requireProfile = cache(async () => {
  // Admin pages are per-request: stops prefetch prerenders here instead of erroring on Date.now() downstream.
  await connection();
  if (!supabaseConfig()) redirect("/admin/login");
  const db = await createSupabaseServer();
  // Signature and expiry are verified locally; the active profile below is what grants access, on every request.
  const { data, error } = await db.auth.getClaims();
  if (error || !data) redirect("/admin/login");
  const { data: profile, error: profileError } = await db.from("profiles").select("*").eq("id", data.claims.sub).eq("active", true).single();
  if (profileError || !profile) redirect("/admin/login?error=access");
  return { db, profile };
});
export async function requireAdmin() {
  const session = await requireProfile();
  if (session.profile.role === "INSTALADOR") redirect("/admin/mi-agenda");
  if (!["ADMIN", "SUPERADMIN"].includes(session.profile.role)) redirect("/admin/login?error=access");
  return session;
}
/** Installers only ever read through the installer_jobs RPC; administrators use the full agenda. */
export async function requireInstaller() {
  const session = await requireProfile();
  if (session.profile.role !== "INSTALADOR") redirect("/admin/agenda");
  return session;
}
