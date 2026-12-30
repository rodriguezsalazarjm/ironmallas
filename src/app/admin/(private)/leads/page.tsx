import Link from "next/link";
import {Download} from "lucide-react";
import {requireAdmin} from "@/lib/auth";
import {date} from "@/features/admin/data";
import {agendaStatuses,type AgendaStatus} from "@/features/appointments/unified";
import {PageHeading,Panel,Field,fieldClass,primaryClass,secondaryClass} from "@/features/crm/ui";
import {LiveFilters} from "@/components/admin/live-filters";
import {JOB_FILTERS,leadFilter} from "@/features/leads/filter";
import {LEAD_SOURCES,sourceLabel} from "@/features/leads/sources";

const SIZE=30;
type Item={id:string;service:string;source:string;campaign:string|null;created_at:string;next_follow_up_at:string|null;next_action:string|null;status:string;assigned:string|null;contact_id:string;name:string;phone:string|null;whatsapp:string|null;commune:string|null;address:string|null;job:{scheduled_at:string|null;status:AgendaStatus;installer:string|null}|null};
export default async function LeadsPage({searchParams}:PageProps<"/admin/leads">){
  const {db}=await requireAdmin();const params=await searchParams;
  const {values,filter,dateError,query}=leadFilter(params);
  const page=Math.max(1,Math.min(10000,Math.floor(Number(params.page)||1)));
  const [statuses,profiles,leads]=await Promise.all([
    db.from("lead_statuses").select("id,name").order("position"),
    db.from("profiles").select("id,full_name,active,role").order("full_name"),
    db.rpc("search_leads",{p:filter,p_limit:SIZE,p_offset:(page-1)*SIZE}),
  ]);
  if(statuses.error || profiles.error || leads.error) throw new Error("No se pudieron cargar las oportunidades.");
  const {total,items}=leads.data as unknown as {total:number;items:Item[]};
  const link=(target:number)=>`/admin/leads?${query}${query?"&":""}page=${target}`;
  const more=[values.commune,values.source,values.installer,values.job,values.from,values.to].filter(Boolean).length;
  const count=(n:number)=>`${n.toLocaleString("es-CL")} ${n===1?"oportunidad":"oportunidades"}`;
  return <><PageHeading title="Oportunidades" description="Solicitudes y relaciones comerciales en todas las etapas, incluidos los clientes con instalación realizada."><div className="flex flex-wrap gap-2"><Link className="inline-flex min-h-11 items-center rounded-xl bg-green-600 px-4 text-sm font-semibold text-white" href="/admin/leads/whatsapp">+ Lead WhatsApp</Link><Link className={secondaryClass} href="/admin/leads/nuevo">Nueva oportunidad</Link><Link className={primaryClass} href="/admin/cotizaciones/nueva">Generar cotización</Link></div></PageHeading>
  <LiveFilters path="/admin/leads" query={query} page={page} className="mb-5 grid gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-[1fr_240px]">
    <Field label="Buscar en todas las oportunidades"><input type="search" className={fieldClass} name="q" defaultValue={values.q} placeholder="Nombre, teléfono, WhatsApp, correo, comuna o dirección" maxLength={100} autoComplete="off"/></Field>
    <Field label="Estado"><select className={fieldClass} name="status" defaultValue={values.status}><option value="">Todos los estados</option>{statuses.data.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
    <details className="sm:col-span-2" open={more>0||undefined}><summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-navy-700">Más filtros{more>0?` (${more})`:""}</summary><div className="mt-2 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <Field label="Comuna"><input className={fieldClass} name="commune" defaultValue={values.commune} maxLength={60} autoComplete="off"/></Field>
      <Field label="Instalador asignado"><select className={fieldClass} name="installer" defaultValue={values.installer}><option value="">Todos</option><option value="none">Instalación sin asignar</option>{profiles.data.filter(p=>p.role==="INSTALADOR"||p.active||p.id===values.installer).map(p=><option key={p.id} value={p.id}>{p.full_name}{p.active?"":" (inactivo)"}</option>)}</select></Field>
      <Field label="Instalación"><select className={fieldClass} name="job" defaultValue={values.job}><option value="">Con o sin instalación</option>{Object.entries(JOB_FILTERS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="Fuente"><select className={fieldClass} name="source" defaultValue={values.source}><option value="">Todas las fuentes</option>{Object.entries(LEAD_SOURCES).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="Recibida desde (Santiago)"><input type="date" name="from" className={fieldClass} min="2000-01-01" max="2099-12-31" defaultValue={values.from}/></Field>
      <Field label="Recibida hasta (Santiago)"><input type="date" name="to" className={fieldClass} min="2000-01-01" max="2099-12-31" defaultValue={values.to}/></Field>
    </div></details>
  </LiveFilters>{dateError && <p role="alert" className="mb-4 text-sm text-red-700">El período no es válido y no se aplicó. Revisa que “desde” sea anterior a “hasta”.</p>}
  <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><p role="status" className="text-sm text-ink-soft"><strong className="text-ink">{count(total)}</strong>{query?" con estos filtros":""}{total>SIZE?` · Página ${page} de ${Math.ceil(total/SIZE)}`:""}</p>
    <details className="relative"><summary className={`${secondaryClass} cursor-pointer list-none gap-2 [&::-webkit-details-marker]:hidden`}><Download className="size-4" aria-hidden="true"/>Exportar CSV</summary><div className="absolute right-0 z-20 mt-2 grid w-72 max-w-[calc(100vw-2rem)] gap-1 rounded-xl border border-line bg-white p-2 text-sm shadow-card max-sm:left-0 max-sm:right-auto">
      <a className="rounded-lg p-3 hover:bg-navy-50" href="/admin/leads/exportar" download>Exportar todos los leads</a>
      {query?<a className="rounded-lg p-3 hover:bg-navy-50" href={`/admin/leads/exportar?${query}`} download>Exportar resultados filtrados ({total.toLocaleString("es-CL")})</a>:<p className="p-3 text-ink-soft">Aplica un filtro para exportar solo esos resultados.</p>}
    </div></details></div>
  <Panel title="Bandeja">{!items.length && <p className="py-5 text-sm text-ink-soft">{query?"No hay oportunidades para esta búsqueda. Revisa los filtros o límpialos para ver todas.":"Aún no hay oportunidades registradas."}</p>}<div className="grid gap-3">{items.map(l=><article key={l.id} className="rounded-xl border border-line hover:border-navy-500"><Link prefetch={false} href={`/admin/leads/${l.id}`} className="grid gap-3 p-4 pb-2 sm:grid-cols-2"><div className="min-w-0"><h2 className="break-words font-semibold text-navy-700">{l.name}</h2><p className="mt-1 text-sm">{l.service}</p><p className="mt-1 text-xs font-semibold text-orange-700">{sourceLabel(l.source)}{l.campaign?` · ${l.campaign}`:""}</p><p className="mt-1 break-words text-xs text-ink-soft">{[l.address,l.commune||"Comuna pendiente",l.phone||l.whatsapp].filter(Boolean).join(" · ")}</p></div><div className="text-sm sm:text-right"><span className="inline-block rounded-full bg-navy-50 px-3 py-1 text-xs font-semibold text-navy-700">{l.status}</span><p className="mt-2 text-xs text-ink-soft">Recibida: {date(l.created_at)} · {l.assigned||"Sin responsable"}</p>{l.next_follow_up_at&&<p className="mt-1 text-xs">Seguimiento: {date(l.next_follow_up_at)}</p>}{l.job&&<p className="mt-1 text-xs">Instalación {agendaStatuses[l.job.status].toLowerCase()}{l.job.scheduled_at?` · ${date(l.job.scheduled_at)}`:""} · {l.job.installer||"sin asignar"}</p>}{l.next_action&&<p className="mt-1 text-xs font-semibold text-navy-700">→ {l.next_action}</p>}</div></Link><p className="px-4 pb-2"><Link prefetch={false} className="inline-flex min-h-11 items-center text-sm underline" href={`/admin/clientes/${l.contact_id}`}>Ficha del cliente</Link></p></article>)}</div></Panel><nav aria-label="Páginas de oportunidades" className="mt-5 flex gap-3">{page>1 && <Link prefetch={false} className={secondaryClass} href={link(page-1)}>Anterior</Link>}{page*SIZE<total&&<Link prefetch={false} className={secondaryClass} href={link(page+1)}>Siguiente</Link>}</nav></>;
}
