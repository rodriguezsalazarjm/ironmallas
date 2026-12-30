import Link from "next/link";
import {requireAdmin} from "@/lib/auth";
import {safeSearch} from "@/features/crm/schema";
import {PageHeading,Panel,Field,fieldClass,primaryClass,secondaryClass} from "@/features/crm/ui";
import {LiveFilters} from "@/components/admin/live-filters";
import type {Contact} from "@/lib/supabase/database.types";
export default async function ClientsPage({searchParams}:PageProps<"/admin/clientes">){
  const {db}=await requireAdmin();const params=await searchParams;
  const q=safeSearch(params.q),commune=safeSearch(params.commune),onlyClients=params.clients === "1";
  const page=Math.max(1,Math.min(10000,Math.floor(Number(params.page)||1)));
  const {data,error}=await db.rpc("search_contacts",{p:{q,commune,clients:onlyClients},p_limit:30,p_offset:(page-1)*30});
  if(error) throw new Error("No se pudieron cargar los contactos.");
  const {total,items}=data as unknown as {total:number;items:Pick<Contact,"id"|"name"|"phone"|"email"|"address"|"commune"|"is_client">[]};
  const query=new URLSearchParams(Object.entries({q,commune,clients:onlyClients?"1":""}).filter(([,v])=>v)).toString();
  const link=(target:number)=>`/admin/clientes?${query}${query?"&":""}page=${target}`;
  return <><PageHeading title="Clientes y contactos" description="Una ficha por persona, con sus oportunidades, citas, presupuestos e historial."><Link className={primaryClass} href="/admin/clientes/nuevo">Nuevo contacto</Link></PageHeading>
  <LiveFilters path="/admin/clientes" query={query} page={page} className="mb-6 grid gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-[1fr_220px]"><Field label="Buscar contacto"><input type="search" className={fieldClass} name="q" defaultValue={q} maxLength={100} autoComplete="off" placeholder="Nombre, teléfono, correo, comuna o dirección"/></Field><Field label="Comuna"><input className={fieldClass} name="commune" defaultValue={commune} maxLength={60} autoComplete="off"/></Field><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="clients" value="1" defaultChecked={onlyClients}/> Solo clientes</label></LiveFilters>
  <p role="status" className="mb-4 text-sm text-ink-soft">{total.toLocaleString("es-CL")} {total===1?"contacto":"contactos"} · Página {page}</p><Panel title="Directorio">{!items.length && <div className="py-6"><p className="text-sm text-ink-soft">No hay contactos para estos filtros.</p><Link className="mt-3 inline-block text-sm underline" href="/admin/clientes/nuevo">Registrar el primer contacto</Link></div>}<div className="grid gap-3 sm:grid-cols-2">{items.map(c=><Link key={c.id} prefetch={false} href={`/admin/clientes/${c.id}`} className="min-w-0 rounded-xl border border-line p-4 hover:border-navy-500"><div className="flex flex-wrap items-start justify-between gap-2"><h2 className="font-semibold text-navy-700">{c.name}</h2><span className="rounded-full bg-navy-50 px-2 py-1 text-xs text-navy-700">{c.is_client?"Cliente":"Contacto"}</span></div><p className="mt-2 break-words text-sm">{[c.phone || "Sin teléfono",c.email].filter(Boolean).join(" · ")}</p><p className="mt-1 text-xs text-ink-soft">{[c.address,c.commune || "Comuna pendiente"].filter(Boolean).join(" · ")}</p></Link>)}</div></Panel>
  <nav aria-label="Páginas de contactos" className="mt-5 flex gap-3">{page>1 && <Link className={secondaryClass} href={link(page-1)}>Anterior</Link>}{page*30<total && <Link className={secondaryClass} href={link(page+1)}>Siguiente</Link>}</nav></>;
}
