import Link from "next/link";
import { requireInstaller } from "@/lib/auth";
import { addDays, dayKeyOf, dayLabel, dayStart, parseKey, rangeTitle, shift, timeOf, todayKey, viewRange } from "@/features/agenda/calendar";
import { JobStatus, MonthJobs, MonthSummary } from "@/features/agenda/month-jobs";
import { JobActions, fullAddress } from "@/features/installers/ui";
import type { InstallerJob } from "@/features/installers/schema";
import { fieldClass } from "@/features/crm/ui";

const VIEWS = { day: "Día", upcoming: "Próximas", month: "Mes" } as const;
type View = keyof typeof VIEWS;
export default async function InstallerAgenda({ searchParams }: PageProps<"/admin/mi-agenda">) {
  const { db, profile } = await requireInstaller();
  const params = await searchParams, today = todayKey();
  const view: View = typeof params.view === "string" && Object.hasOwn(VIEWS, params.view) ? params.view as View : "day";
  const date = typeof params.date === "string" && parseKey(params.date) ? params.date : today;
  const range = view === "upcoming" ? { from: new Date().toISOString(), to: dayStart(addDays(today, 365)) } : viewRange(view === "month" ? "jobs" : "day", date);
  const result = await db.rpc("installer_jobs", { p_from: range.from, p_to: range.to });
  if (result.error) throw new Error("No se pudo cargar tu agenda.");
  const all = result.data as unknown as InstallerJob[];
  const jobs = view === "upcoming" ? all.filter(j => !["completed", "cancelled"].includes(j.status)) : all;
  const href = (v: View, d = date) => `/admin/mi-agenda?view=${v}&date=${d}`;
  const nav = "inline-flex min-h-12 items-center justify-center rounded-xl border border-line bg-white px-2 text-sm font-semibold whitespace-nowrap text-navy-700";
  const days = [...new Set(jobs.map(j => dayKeyOf(j.scheduled_at)))];
  return <>
    <h1 className="text-2xl font-bold text-navy-700">Mis instalaciones</h1>
    <nav aria-label="Vistas de mi agenda" className="my-4 grid grid-cols-3 gap-1 rounded-2xl border border-line bg-white p-1">{(Object.keys(VIEWS) as View[]).map(v => <Link key={v} href={href(v, v === "upcoming" ? today : date)} aria-current={v === view ? "page" : undefined} className={`inline-flex min-h-12 items-center justify-center rounded-xl text-sm font-semibold ${v === view ? "bg-navy-700 text-white" : "text-navy-700"}`}>{VIEWS[v]}</Link>)}</nav>
    {view !== "upcoming" && <>
      <h2 className="mb-3 text-center font-display text-xl font-semibold capitalize text-navy-700">{date === today && view === "day" ? "Hoy · " : ""}{rangeTitle(view, date)}</h2>
      <div className="mb-3 grid grid-cols-3 gap-2"><Link className={nav} href={href(view, shift(view, date, -1))}>← Anterior</Link><Link className={nav} href={href(view, today)}>Hoy</Link><Link className={nav} href={href(view, shift(view, date, 1))}>Siguiente →</Link></div>
      <form className="mb-5 flex items-end gap-2"><input type="hidden" name="view" value={view} /><label className="grid flex-1 gap-1 text-sm">Ir a una fecha<input key={date} type="date" name="date" defaultValue={date} className={fieldClass} required /></label><button className="min-h-12 rounded-xl bg-navy-700 px-5 text-sm font-semibold text-white">Ver</button></form>
    </>}
    {view === "month" ? <><MonthSummary jobs={jobs} /><MonthJobs date={date} today={today} dayHref={d => href("day", d)} jobs={jobs.map(j => ({ id: j.id, starts_at: j.scheduled_at, name: j.name, commune: j.commune, technician: profile.full_name, status: j.status, href: `/admin/mi-agenda/${j.id}` }))} /></>
      : !jobs.length ? <p className="rounded-2xl border border-dashed border-line bg-white p-5 text-sm text-ink-soft">{view === "day" ? "No tienes instalaciones asignadas para este día." : "No tienes próximas instalaciones asignadas."}</p>
      : <div className="grid gap-6">{days.map(day => <section key={day} aria-label={dayLabel(day)}>{view === "upcoming" && <h2 className="mb-2 font-display text-lg font-semibold capitalize text-navy-700">{dayLabel(day)}{day === today ? " · hoy" : ""}</h2>}
        <ul className="grid gap-3">{jobs.filter(j => dayKeyOf(j.scheduled_at) === day).map(job => <li key={job.id} className="rounded-2xl border border-line bg-white p-4">
          <Link href={`/admin/mi-agenda/${job.id}`} className="block"><span className="flex items-center justify-between gap-2"><span className="text-2xl font-bold tabular-nums text-navy-700">{timeOf(job.scheduled_at)}</span><JobStatus status={job.status} /></span>
            <span className="mt-1 block text-lg font-semibold">{job.name}</span><span className="mt-1 block text-sm">{fullAddress(job)}</span><span className="block text-sm font-semibold">{job.commune}</span><span className="mt-1 block text-sm text-ink-soft">{job.service}</span><span className="my-3 block text-sm font-semibold text-navy-700 underline">Ver detalle técnico</span></Link>
          <JobActions job={job} />
        </li>)}</ul></section>)}</div>}
  </>;
}
