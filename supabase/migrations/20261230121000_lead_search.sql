-- Iron Mallas · Búsqueda avanzada de oportunidades y contactos (30-12-2026).
-- Migración ADITIVA: extensión pg_trgm, funciones e índices. No modifica tablas ni filas.
-- Las funciones son SECURITY DEFINER con control explícito de rol: la comprobación RLS por fila impediría usar los índices.
begin;
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

-- Sin tildes ni mayúsculas. Funciones puras: quien inserta contactos (formulario, webhooks, panel) las ejecuta al mantener el índice.
-- plpgsql y no sql: no se pueden integrar en la consulta y así cuestan un tercio al recorrer miles de fichas.
-- Los caracteres finales de translate (tildes combinadas U+0300, U+0301, U+0303, U+0308) no tienen reemplazo: se eliminan.
create function private.fold(value text) returns text language plpgsql immutable parallel safe set search_path = '' as $$
begin
  return translate(lower(coalesce(value,'')), U&'\00E1\00E0\00E4\00E2\00E3\00E9\00E8\00EB\00EA\00ED\00EC\00EF\00EE\00F3\00F2\00F6\00F4\00F5\00FA\00F9\00FC\00FB\00F1\00E7\0300\0301\0303\0308', 'aaaaaeeeeiiiiooooouuuunc');
end $$;
create function private.contact_text(name text, email text, address text, unit text, commune text, phone text, whatsapp text) returns text
language plpgsql immutable parallel safe set search_path = '' as $$
begin
  return private.fold(coalesce(name,'') || ' ' || coalesce(email,'') || ' ' || coalesce(address,'') || ' ' || coalesce(unit,'') || ' ' || coalesce(commune,''))
    || ' ' || regexp_replace(coalesce(phone,''), '\D', '', 'g') || ' ' || regexp_replace(coalesce(whatsapp,''), '\D', '', 'g');
end $$;
revoke all on function private.fold(text), private.contact_text(text,text,text,text,text,text,text) from public, anon;
grant execute on function private.fold(text), private.contact_text(text,text,text,text,text,text,text) to authenticated, service_role;

create index contacts_search_idx on public.contacts using gin (private.contact_text(name,email,address,unit,commune,phone,whatsapp) extensions.gin_trgm_ops);
create index installations_search_idx on public.installations using gin (private.fold(address || ' ' || commune) extensions.gin_trgm_ops);
create index appointments_search_idx on public.appointments using gin (private.fold(address || ' ' || commune) extensions.gin_trgm_ops);
create index leads_created_idx on public.leads(created_at desc, id desc);

-- Patrones LIKE de una búsqueda. Un teléfono en cualquier formato es un solo término, con y sin prefijo 56;
-- en otro caso cada palabra es un término y deben aparecer todas, en cualquier orden.
create function private.search_terms(q text) returns table(term integer, pattern text)
language plpgsql immutable set search_path = '' as $$
declare digits text = regexp_replace(q, '\D', '', 'g');
begin
  if q ~ '^[\d\s()+.-]+$' and length(digits) >= 3 then
    return query select 1, '%' || digits || '%';
    if digits ~ '^56\d+' then return query select 1, '%' || substr(digits, 3) || '%'; end if;
  else
    return query select w.n::integer, '%' || replace(replace(replace(w.word, '\', '\\'), '%', '\%'), '_', '\_') || '%'
      from regexp_split_to_table(private.fold(q), '[\s,;+()]+') with ordinality w(word, n) where w.word <> '';
  end if;
end $$;

-- Contactos que cumplen todos los términos, por su ficha o por la dirección de sus visitas e instalaciones.
create function private.search_contact_ids(q text) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with terms as materialized (select * from private.search_terms(q))
  select h.contact_id from (
    select t.term, c.id as contact_id from terms t join public.contacts c
      on private.contact_text(c.name,c.email,c.address,c.unit,c.commune,c.phone,c.whatsapp) like t.pattern
    union select t.term, i.contact_id from terms t join public.installations i on private.fold(i.address || ' ' || i.commune) like t.pattern
    union select t.term, a.contact_id from terms t join public.appointments a on private.fold(a.address || ' ' || a.commune) like t.pattern
  ) h group by h.contact_id having count(distinct h.term) = (select count(distinct term) from terms)
$$;

-- Filtro único para la bandeja y la exportación: lo que se ve es lo que se exporta.
create function private.match_leads(p jsonb) returns table(id uuid, created_at timestamptz)
language plpgsql stable security definer set search_path = '' set plan_cache_mode = force_custom_plan as $$
declare
  v_q text = nullif(btrim(p->>'q'), ''); v_commune text = nullif(private.fold(btrim(p->>'commune')), '');
  v_status uuid = (p->>'status')::uuid; v_from timestamptz = (p->>'from')::timestamptz; v_to timestamptz = (p->>'to')::timestamptz;
  v_sources text[] = case when jsonb_typeof(p->'sources') = 'array' then array(select jsonb_array_elements_text(p->'sources')) end;
  v_unassigned boolean = coalesce(p->>'installer', '') = 'none'; v_installer uuid = nullif(p->>'installer', 'none')::uuid; v_job text = p->>'job';
begin
  return query select l.id, l.created_at from public.leads l
  where (v_q is null or l.contact_id in (select private.search_contact_ids(v_q)))
    and (v_commune is null or exists (select 1 from public.contacts c where c.id = l.contact_id and strpos(private.fold(c.commune), v_commune) > 0))
    and (v_status is null or l.status_id = v_status)
    and (v_sources is null or l.source = any(v_sources))
    and (v_from is null or l.created_at >= v_from) and (v_to is null or l.created_at < v_to)
    and ((v_installer is null and not v_unassigned and v_job is null) or exists (
      select 1 from public.installations i where i.lead_id = l.id
        and (v_installer is null or i.technician_id = v_installer)
        and (not v_unassigned or i.technician_id is null)
        and (v_job is null or (v_job = 'done' and i.status = 'completed') or (v_job = 'pending' and i.status not in ('completed','cancelled')))));
end $$;
revoke all on function private.search_terms(text), private.search_contact_ids(text), private.match_leads(jsonb) from public, anon, authenticated;

create function private.search_leads(p jsonb, p_limit integer, p_offset integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Forbidden' using errcode = '42501'; end if;
  return (with m as materialized (select * from private.match_leads(p)),
    page as (select * from m order by m.created_at desc, m.id desc limit least(greatest(p_limit,1),100) offset greatest(p_offset,0))
    select jsonb_build_object('total', (select count(*) from m), 'items', coalesce((select jsonb_agg(jsonb_build_object(
      'id', l.id, 'service', l.service, 'source', l.source, 'campaign', l.campaign, 'created_at', l.created_at, 'next_follow_up_at', l.next_follow_up_at, 'next_action', l.next_action,
      'status', s.name, 'assigned', r.full_name, 'contact_id', c.id, 'name', c.name, 'phone', c.phone, 'whatsapp', c.whatsapp, 'commune', c.commune, 'address', c.address,
      'job', (select jsonb_build_object('scheduled_at', i.scheduled_at, 'status', i.status, 'installer', t.full_name) from public.installations i left join public.profiles t on t.id = i.technician_id
        where i.lead_id = l.id order by i.created_at desc, i.id limit 1)
    ) order by l.created_at desc, l.id desc)
    from page join public.leads l on l.id = page.id join public.contacts c on c.id = l.contact_id join public.lead_statuses s on s.id = l.status_id left join public.profiles r on r.id = l.assigned_to), '[]'::jsonb)));
end $$;
revoke all on function private.search_leads(jsonb,integer,integer) from public, anon;
grant execute on function private.search_leads(jsonb,integer,integer) to authenticated;
create function public.search_leads(p jsonb, p_limit integer, p_offset integer) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.search_leads(p, p_limit, p_offset) $$;
revoke all on function public.search_leads(jsonb,integer,integer) from public, anon;
grant execute on function public.search_leads(jsonb,integer,integer) to authenticated;

create function private.search_contacts(p jsonb, p_limit integer, p_offset integer) returns jsonb
language plpgsql stable security definer set search_path = '' set plan_cache_mode = force_custom_plan as $$
declare v_q text = nullif(btrim(p->>'q'), ''); v_commune text = nullif(private.fold(btrim(p->>'commune')), ''); v_clients boolean = coalesce((p->>'clients')::boolean, false);
begin
  if not private.is_admin() then raise exception 'Forbidden' using errcode = '42501'; end if;
  return (with m as materialized (select c.id, c.name from public.contacts c
      where (v_q is null or c.id in (select private.search_contact_ids(v_q)))
        and (v_commune is null or strpos(private.fold(c.commune), v_commune) > 0) and (not v_clients or c.is_client)),
    page as (select * from m order by m.name, m.id limit least(greatest(p_limit,1),100) offset greatest(p_offset,0))
    select jsonb_build_object('total', (select count(*) from m), 'items', coalesce((select jsonb_agg(jsonb_build_object(
      'id', c.id, 'name', c.name, 'phone', c.phone, 'email', c.email, 'address', c.address, 'commune', c.commune, 'is_client', c.is_client) order by c.name, c.id)
      from page join public.contacts c on c.id = page.id), '[]'::jsonb)));
end $$;
revoke all on function private.search_contacts(jsonb,integer,integer) from public, anon;
grant execute on function private.search_contacts(jsonb,integer,integer) to authenticated;
create function public.search_contacts(p jsonb, p_limit integer, p_offset integer) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.search_contacts(p, p_limit, p_offset) $$;
revoke all on function public.search_contacts(jsonb,integer,integer) from public, anon;
grant execute on function public.search_contacts(jsonb,integer,integer) to authenticated;
commit;
