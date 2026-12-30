"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/service";
import type { ActionState } from "@/components/admin/action-form";
import { createInstallerSchema, installerPasswordSchema, updateInstallerSchema } from "./schema";

const answer = (ok: boolean, message: string): ActionState => ({ ok, message });
const NO_AUTH = "No se pudo contactar el servicio de accesos. Revisa la clave de servidor de Supabase y vuelve a intentar.";
/** The service key can edit any account: the target must be an installer before Auth is touched. */
async function isInstaller(db: Awaited<ReturnType<typeof requireAdmin>>["db"], id: string) {
  const target = await db.from("profiles").select("role").eq("id", id).maybeSingle();
  return target.data?.role === "INSTALADOR";
}

export async function createInstaller(_: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await requireAdmin();
  const parsed = createInstallerSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return answer(false, "Revisa el nombre, el correo y la contraseña (mínimo 12 caracteres).");
  const { email, password, full_name } = parsed.data;
  try {
    const admin = createServiceClient().auth.admin;
    const created = await admin.createUser({ email, password, email_confirm: true });
    if (created.error || !created.data.user) return answer(false, created.error?.code === "email_exists" ? "Ese correo ya tiene una cuenta. Usa otro correo para el instalador." : "Supabase no aceptó la cuenta. Revisa el correo y la contraseña.");
    const { error } = await db.rpc("manage_installer", { p_user_id: created.data.user.id, p_full_name: full_name, p_active: true });
    if (error) {
      // Only the account created a moment ago is removed, so the same email can be retried.
      await admin.deleteUser(created.data.user.id);
      return answer(false, "No se pudo crear el instalador. La cuenta no quedó habilitada; vuelve a intentar.");
    }
  } catch { return answer(false, NO_AUTH); }
  revalidatePath("/admin", "layout");
  return answer(true, "Instalador creado. Entrégale su correo y contraseña; ingresa desde la misma página de acceso.");
}

export async function updateInstaller(_: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await requireAdmin();
  const parsed = updateInstallerSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return answer(false, "Revisa el nombre y el correo.");
  const { id, full_name, email } = parsed.data;
  const active = form.get("active") === "on";
  if (!await isInstaller(db, id)) return answer(false, "La cuenta no es de un instalador.");
  const saveProfile = async () => !(await db.rpc("manage_installer", { p_user_id: id, p_full_name: full_name, p_active: active })).error;
  const saveAuth = async () => {
    try { return !(await createServiceClient().auth.admin.updateUserById(id, { ...(email ? { email, email_confirm: true } : {}), ban_duration: active ? "none" : "876000h" })).error; } catch { return false; }
  };
  // Blocking starts with the profile, which every request checks; enabling ends with it.
  if (active) {
    if (!await saveAuth()) return answer(false, "No se guardó: el correo puede estar en uso o el servicio de accesos no respondió.");
    if (!await saveProfile()) return answer(false, "No se pudo guardar el perfil del instalador. Vuelve a intentar.");
  } else {
    if (!await saveProfile()) return answer(false, "No se pudo desactivar el acceso. Vuelve a intentar.");
    if (!await saveAuth()) { revalidatePath("/admin", "layout"); return answer(false, "El acceso quedó bloqueado, pero no se actualizó la cuenta de ingreso. Guarda otra vez para completar."); }
  }
  revalidatePath("/admin", "layout");
  return answer(true, active ? "Instalador actualizado." : "Acceso desactivado. Sus instalaciones siguen asignadas: reasígnalas desde la agenda si corresponde.");
}

export async function resetInstallerPassword(_: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await requireAdmin();
  const parsed = installerPasswordSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return answer(false, "Usa una contraseña de al menos 12 caracteres.");
  if (!await isInstaller(db, parsed.data.id)) return answer(false, "La cuenta no es de un instalador.");
  try {
    const { error } = await createServiceClient().auth.admin.updateUserById(parsed.data.id, { password: parsed.data.password });
    if (error) return answer(false, "Supabase no aceptó la contraseña. Prueba con una más segura.");
  } catch { return answer(false, NO_AUTH); }
  return answer(true, "Contraseña restablecida. Entrégasela directamente al instalador.");
}
