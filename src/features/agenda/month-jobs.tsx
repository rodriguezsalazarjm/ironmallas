import Link from "next/link";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { agendaStatuses, type AgendaStatus } from "@/features/appointments/unified";
import { WEEKDAYS, addDays, dayKeyOf, dayLabel, daysInMonth, startOfMonth, timeOf, weekday } from "./calendar";

export type MonthJob = { id: string; starts_at: string; name: string; commune: string; technician: string | null; status: AgendaStatus; href: string };

/** Totals always add up: every scheduled job is done, cancelled or still pending. */
export function monthSummary(jobs: Pick<MonthJob, "status">[]) {
  const done = jobs.filter(j => j.status === "completed").length, cancelled = jobs.filter(j => j.status === "cancelled").length;
  return { total: jobs.length, done, pending: jobs.length - done - cancelled, cancelled };
}
export function MonthSummary({ jobs }: { jobs: Pick<MonthJob, "status">[] }) {
  const s = monthSummary(jobs);
  return <dl className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Resumen del mes">{([["Total agendadas", s.total, "text-navy-700"], ["Realizadas", s.done, "text-green-700"], ["Pendientes", s.pending, "text-orange-700"], ["Canceladas", s.cancelled, "text-red-700"]] as const).map(([label, value, tone]) =>
    <div key={label} className="flex flex-col-reverse rounded-2xl border border-line bg-white p-4"><dt className="text-sm text-ink-soft">{label}</dt><dd className={`text-2xl font-bold tabular-nums ${tone}`}>{value}</dd></div>)}</dl>;
}
export function JobStatus({ status }: { status: AgendaStatus }) {
  const [Icon, tone] = status === "completed" ? [CheckCircle2, "text-green-800"] : status === "cancelled" ? [XCircle, "text-red-800"] : [Clock, "text-navy-700"];
  return <span className={`inline-flex items-center gap-1 text-xs font-semibold ${tone}`}><Icon className="size-3.5 shrink-0" aria-hidden="true" />{agendaStatuses[status]}</span>;
}

/** Calendar from md up, chronological list on phones. Admins get `onOpen` (drawer); installers navigate to the read-only detail. */
export function MonthJobs({ date, today, jobs, dayHref, onOpen }: { date: string; today: string; jobs: MonthJob[]; dayHref: (day: string) => string; onOpen?: (id: string) => void }) {
  const first = startOfMonth(date), byDay = new Map<string, MonthJob[]>();
  for (const job of jobs) { const key = dayKeyOf(job.starts_at); const day = byDay.get(key); if (day) day.push(job); else byDay.set(key, [job]); }
  const Item = ({ job, className }: { job: MonthJob; className: string }) => {
    const content = <><span className="flex flex-wrap items-center justify-between gap-x-2"><span className="font-bold tabular-nums">{timeOf(job.starts_at)}</span><JobStatus status={job.status} /></span>
      <span className="mt-0.5 block truncate font-semibold" title={job.name}>{job.name}</span><span className="block truncate" title={`${job.commune} · ${job.technician ?? "Sin asignar"}`}>{job.commune} · {job.technician ?? "Sin asignar"}</span></>;
    const style = `block w-full min-w-0 rounded-lg border-l-4 text-left ${job.status === "cancelled" ? "border-red-300 bg-red-50/60" : job.status === "completed" ? "border-green-600 bg-green-50" : "border-orange-500 bg-orange-50"} hover:ring-2 hover:ring-navy-300 focus-visible:ring-2 focus-visible:ring-orange-500 ${className}`;
    return onOpen ? <button type="button" onClick={() => onOpen(job.id)} className={style}>{content}</button> : <Link prefetch={false} href={job.href} className={style}>{content}</Link>;
  };
  const days = Array.from({ length: daysInMonth(date) }, (_, i) => addDays(first, i));
  return <>
    <div className="hidden overflow-hidden rounded-2xl border border-line bg-line md:block"><div className="grid grid-cols-7 gap-px">
      {WEEKDAYS.map(d => <p key={d} className="bg-navy-50 py-2 text-center text-xs font-semibold text-navy-700">{d}</p>)}
      {Array.from({ length: weekday(first) }, (_, i) => <div key={`lead-${i}`} className="bg-surface" />)}
      {days.map(day => { const items = byDay.get(day) ?? []; return <section key={day} aria-label={dayLabel(day)} className={`min-h-28 min-w-0 p-1.5 ${items.length ? "bg-white" : "bg-white/70"} ${day === today ? "ring-2 ring-inset ring-orange-500" : ""}`}>
        <p className="mb-1 flex items-center justify-between"><Link prefetch={false} href={dayHref(day)} aria-label={`Ver ${dayLabel(day)}`} className={`inline-flex size-7 items-center justify-center rounded-full text-xs font-semibold ${items.length ? "bg-navy-700 text-white" : "text-ink-soft hover:bg-navy-50"}`}>{+day.slice(8)}</Link>{items.length > 0 && <span className="text-xs font-semibold text-navy-700">{items.length}<span className="sr-only"> instalaciones</span></span>}</p>
        <div className="grid gap-1">{items.slice(0, 4).map(job => <Item key={job.id} job={job} className="px-1.5 py-1 text-xs" />)}</div>
        {items.length > 4 && <Link prefetch={false} href={dayHref(day)} className="mt-1 block text-xs font-semibold text-navy-700 underline">+{items.length - 4} más</Link>}
      </section>; })}
      {Array.from({ length: (7 - (weekday(first) + days.length) % 7) % 7 }, (_, i) => <div key={`tail-${i}`} className="bg-surface" />)}
    </div></div>
    <div className="grid gap-5 md:hidden">{days.filter(d => byDay.has(d)).map(day => <section key={day} aria-label={dayLabel(day)}>
      <h3 className={`mb-2 font-display text-lg font-semibold capitalize ${day === today ? "text-orange-700" : "text-navy-700"}`}>{dayLabel(day)}{day === today ? " · hoy" : ""}</h3>
      <div className="grid gap-2">{byDay.get(day)!.map(job => <Item key={job.id} job={job} className="p-3 text-sm" />)}</div>
    </section>)}</div>
    {!jobs.length && <p className="mt-4 rounded-2xl border border-dashed border-line bg-white p-5 text-sm text-ink-soft">No hay instalaciones agendadas este mes con los filtros actuales.</p>}
  </>;
}
