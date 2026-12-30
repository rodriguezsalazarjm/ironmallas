import type { PGlite } from "@electric-sql/pglite";
import { ADMIN } from "../platform-fixture";
/** Fictitious records. `leads` adds bulk rows for performance checks. */
export async function seed(db: PGlite, leads: number) {
  await db.exec(`
    insert into public.contacts(id,name,phone,whatsapp,email,address,commune,is_client) values
      ('a0000000-0000-4000-8000-000000000001','María Peña Ficticia','56912345678','56912345678','maria@example.invalid','Av. Ficción 742','Ñuñoa',true),
      ('a0000000-0000-4000-8000-000000000002','Pedro Prueba','987654321',null,'pedro@example.invalid','Pasaje Ejemplo 15','Maipú',true),
      ('a0000000-0000-4000-8000-000000000003','=CMD Ficticio; "Comillas"','56922223333','56922223333',null,null,'Las Condes',false);
    insert into public.leads(id,contact_id,service,message,status_id,source,consent) select ('b0000000-0000-4000-8000-00000000000'||n)::uuid,('a0000000-0000-4000-8000-00000000000'||n)::uuid,'Mallas para balcón',case when n=3 then E'Línea uno\\nlínea "dos"; fin' end,(select id from public.lead_statuses where key=k),'WEB',true from (values (1,'installed'),(2,'installation_scheduled'),(3,'new')) v(n,k);
    insert into public.quotes(id,contact_id,lead_id,status,current_version,total,net,subtotal,tax_bps,valid_until,payment_terms,created_by) select ('c0000000-0000-4000-8000-00000000000'||n)::uuid,('a0000000-0000-4000-8000-00000000000'||least(n,2))::uuid,('b0000000-0000-4000-8000-00000000000'||least(n,2))::uuid,'accepted',1,119000,100000,100000,1900,'2030-01-01','Ficticio','${ADMIN}' from generate_series(1,4) n;
    insert into public.installations(id,contact_id,quote_id,lead_id,service,address,commune,scheduled_at,completed_at,status,notes,technical_data,approved_amount,created_by) select ('d0000000-0000-4000-8000-00000000000'||n)::uuid,('a0000000-0000-4000-8000-00000000000'||least(n,2))::uuid,('c0000000-0000-4000-8000-00000000000'||n)::uuid,('b0000000-0000-4000-8000-00000000000'||least(n,2))::uuid,'Mallas para balcón','Av. Ficción 74'||n,'Ñuñoa',date_trunc('day',now() at time zone 'America/Santiago') at time zone 'America/Santiago' + make_interval(hours=>7+2*n),case when n=1 then now() end,case n when 1 then 'completed' when 3 then 'cancelled' else 'scheduled' end,'Llevar escalera','{"type":"Malla transparente","anchors":"Tarugo 8 mm"}',119000,'${ADMIN}' from generate_series(1,4) n;
  `);
  if (leads) await db.exec(`
    alter table public.contacts disable trigger user; alter table public.leads disable trigger user;
    insert into public.contacts(name,phone,whatsapp,email,address,commune,created_at) select 'Contacto Ficticio '||n,'569'||(30000000+n),'569'||(30000000+n),'c'||n||'@example.invalid','Calle Inventada '||n,(array['Ñuñoa','Maipú','Providencia','La Florida'])[1+n%4],now()-make_interval(mins=>n) from generate_series(1,${leads}) n;
    insert into public.leads(contact_id,service,status_id,source,consent,created_at) select c.id,'Mallas para ventanas',s.id,'WEB',true,c.created_at from public.contacts c join lateral (select id from public.lead_statuses order by md5(id::text||c.id::text) limit 1) s on true where c.name like 'Contacto Ficticio %';
    alter table public.contacts enable trigger user; alter table public.leads enable trigger user; analyze;`);
}
