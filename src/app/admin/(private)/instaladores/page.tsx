import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/service";
import { ActionForm } from "@/components/admin/action-form";
import { createInstaller, resetInstallerPassword, updateInstaller } from "@/features/installers/actions";
import { Field, PageHeading, Panel, fieldClass } from "@/features/crm/ui";

/** Emails live only in Auth; the page stays usable (and the email field locked) when Auth is unavailable. */
async function emailOf(id: string) {
  try { return (await createServiceClient().auth.admin.getUserById(id)).data.user?.email ?? ""; } catch { return ""; }
}
export default async function InstallersPage() {
  const { db } = await requireAdmin();
  const [profiles, upcoming] = await Promise.all([
    db.from("profiles").select("id,full_name,active").eq("role", "INSTALADOR").order("full_name"),
    db.from("installations").select("technician_id").gte("scheduled_at", new Date().toISOString()).in("status", ["pending", "scheduled", "rescheduled", "in_progress"]).limit(2000),
  ]);
  if (profiles.error || upcoming.error) throw new Error("No se pudieron cargar los instaladores.");
  const emails = await Promise.all(profiles.data.map(p => emailOf(p.id)));
  return <><PageHeading title="Instaladores" description="Cuentas de terreno: cada instalador ve solo sus instalaciones asignadas, sin precios, oportunidades ni otras agendas." />
    <div className="grid gap-6 xl:grid-cols-[360px_1fr]">
      <Panel title="Nuevo instalador"><ActionForm action={createInstaller} label="Crear instalador">
        <Field label="Nombre completo *"><input name="full_name" className={fieldClass} required minLength={2} maxLength={120} autoComplete="off" /></Field>
        <Field label="Correo (usuario) *"><input name="email" type="email" className={fieldClass} required maxLength={120} autoComplete="off" /></Field>
        <Field label="Contraseña inicial (mínimo 12 caracteres) *"><input name="password" className={fieldClass} required minLength={12} maxLength={128} autoComplete="off" spellCheck={false} /></Field>
      </ActionForm></Panel>
      <Panel title={`Cuentas registradas (${profiles.data.length})`}>
        {!profiles.data.length && <p className="text-sm text-ink-soft">Aún no hay instaladores. Crea la primera cuenta y luego asígnala en la ficha de cada instalación.</p>}
        <div className="grid gap-4 md:grid-cols-2">{profiles.data.map((p, i) => {
          const jobs = upcoming.data.filter(j => j.technician_id === p.id).length;
          return <article className="rounded-xl border border-line p-4" key={p.id}>
            <p className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${p.active ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}>{p.active ? "Activo" : "Desactivado"}</span><Link className="underline" href={`/admin/agenda?view=jobs&technician=${p.id}`}>{jobs} {jobs === 1 ? "instalación próxima" : "instalaciones próximas"}</Link></p>
            <ActionForm key={`${p.full_name}:${p.active}:${emails[i]}`} action={updateInstaller} label="Guardar cambios">
              <input type="hidden" name="id" value={p.id} />
              <Field label="Nombre"><input name="full_name" className={fieldClass} defaultValue={p.full_name} required minLength={2} maxLength={120} /></Field>
              <Field label="Correo (usuario)"><input name="email" type="email" className={fieldClass} defaultValue={emails[i]} readOnly={!emails[i]} placeholder={emails[i] ? undefined : "No disponible en este momento"} required={!!emails[i]} maxLength={120} /></Field>
              <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="active" className="size-5" defaultChecked={p.active} /> Acceso activo</label>
            </ActionForm>
            <details className="mt-4 border-t border-line pt-3"><summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-navy-700">Restablecer contraseña</summary>
              <ActionForm action={resetInstallerPassword} label="Restablecer contraseña" className="mt-2 grid gap-3"><input type="hidden" name="id" value={p.id} /><Field label="Nueva contraseña (mínimo 12 caracteres)"><input name="password" className={fieldClass} required minLength={12} maxLength={128} autoComplete="off" spellCheck={false} /></Field></ActionForm>
            </details>
          </article>;
        })}</div>
      </Panel>
    </div></>;
}
