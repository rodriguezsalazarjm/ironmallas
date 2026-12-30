import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireInstaller } from "@/lib/auth";
import { dayKeyOf, rangeTitle, timeOf } from "@/features/agenda/calendar";
import { JobStatus } from "@/features/agenda/month-jobs";
import { ASSESSMENT_TEXT_FIELDS } from "@/features/assessments/schema";
import { ZONE_OPTIONS } from "@/features/appointments/schema";
import { TECH_LABELS } from "@/features/installations/schema";
import { JobActions, fullAddress } from "@/features/installers/ui";
import type { InstallerJob } from "@/features/installers/schema";
import { linearLabel } from "@/features/quotes/quick";
import { Panel } from "@/features/crm/ui";

function Facts({ items }: { items: (readonly [string, unknown])[] }) {
  return <dl className="grid gap-3 text-sm">{items.filter(([, v]) => v).map(([label, value]) => <div key={label}><dt className="font-semibold">{label}</dt><dd className="whitespace-pre-wrap break-words">{String(value)}</dd></div>)}</dl>;
}
export default async function InstallerJobPage({ params }: PageProps<"/admin/mi-agenda/[id]">) {
  const { db } = await requireInstaller();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const result = await db.rpc("installer_jobs", { p_id: id });
  if (result.error) throw new Error("No se pudo cargar la instalación.");
  const [job] = result.data as unknown as InstallerJob[];
  // Same answer for a missing job and for one assigned to somebody else.
  if (!job) notFound();
  const day = dayKeyOf(job.scheduled_at), a = job.assessment;
  const technical = Object.entries(job.technical_data).map(([k, v]) => [TECH_LABELS[k] ?? k, v] as const).filter(([, v]) => v);
  return <div className="grid gap-5"><Link className="inline-flex min-h-11 items-center underline" href={`/admin/mi-agenda?date=${day}`}>← Volver a mi agenda</Link>
    <header><h1 className="text-2xl font-bold text-navy-700">{job.name}</h1><p className="mt-1 capitalize">{rangeTitle("day", day)} · <strong className="tabular-nums">{timeOf(job.scheduled_at)}</strong></p><JobStatus status={job.status} /></header>
    <JobActions job={job} />
    <Panel title="Lugar y contacto"><Facts items={[["Dirección", fullAddress(job)], ["Comuna", job.commune], ["Referencias de acceso", job.access_notes], ["Teléfono", job.phone && `+${job.phone}`], ["WhatsApp", job.whatsapp && `+${job.whatsapp}`], ["Asistencia del cliente", job.attendance_status === "confirmed" ? "Confirmada" : "Por confirmar"], ["Duración estimada", job.duration_minutes ? `${job.duration_minutes} min` : "Por confirmar"]]} /></Panel>
    <Panel title="Detalle técnico"><Facts items={[["Trabajo", job.service], ...technical]} />
      {a && <div className="mt-5 border-t border-line pt-5">{a.zones.length > 0 && <ul className="mb-4 grid gap-2 text-sm">{a.zones.map((z, i) => <li key={i} className="rounded-xl bg-surface p-3"><strong>{z.quantity} × {ZONE_OPTIONS[z.kind]}</strong> · {linearLabel(z.width_mm)} × {linearLabel(z.height_mm)} m{z.description ? ` · ${z.description}` : ""}{z.notes && <span className="block text-ink-soft">{z.notes}</span>}</li>)}</ul>}
        <Facts items={[["Malla", a.mesh_type], ["Pilares 2,00 m", a.pillars_200], ["Pilares 2,40 m", a.pillars_240], ...ASSESSMENT_TEXT_FIELDS.map(([key, label]) => [label, a[key]] as const)]} /></div>}
    </Panel>
    <Panel title="Observaciones operativas"><p className="whitespace-pre-wrap break-words text-sm">{job.notes || "Sin observaciones."}</p></Panel>
  </div>;
}
