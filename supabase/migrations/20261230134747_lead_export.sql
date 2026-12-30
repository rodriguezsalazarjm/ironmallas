-- Iron Mallas · Exportación CSV de oportunidades por lotes (30-12-2026). Migración ADITIVA: solo funciones.
-- Usa el mismo filtro que la bandeja (private.match_leads) y deja registro en auditoría sin copiar el texto buscado.
begin;
create function private.export_leads(p jsonb, p_after_created timestamptz, p_after_id uuid, p_limit integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_after_id is null then
    insert into public.audit_logs(actor_id, entity, entity_id, action, changes)
    values (auth.uid(), 'leads', 'csv', 'export', jsonb_build_object('filters', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(p) k)));
  end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id desc) from (
    select l.id, l.created_at, c.name, c.phone, c.whatsapp, c.email, c.commune, concat_ws(', ', c.address, c.unit) as address, l.source, s.name as status,
      q.total, i.scheduled_at, i.status as job_status, t.full_name as installer, coalesce(n.note, l.message) as notes, l.last_activity_at
    from (select m.id, m.created_at from private.match_leads(p) m
      where p_after_id is null or (m.created_at, m.id) < (p_after_created, p_after_id)
      order by m.created_at desc, m.id desc limit least(greatest(p_limit,1),2000)) b
    join public.leads l on l.id = b.id join public.contacts c on c.id = l.contact_id join public.lead_statuses s on s.id = l.status_id
    left join lateral (select total from public.quotes where lead_id = l.id order by created_at desc, number desc limit 1) q on true
    left join lateral (select scheduled_at, status, technician_id from public.installations where lead_id = l.id order by created_at desc, id limit 1) i on true
    left join public.profiles t on t.id = i.technician_id
    left join lateral (select note from public.lead_activities where lead_id = l.id and type in ('note','call','whatsapp','email') order by created_at desc limit 1) n on true
  ) x), '[]'::jsonb);
end $$;
revoke all on function private.export_leads(jsonb,timestamptz,uuid,integer) from public, anon;
grant execute on function private.export_leads(jsonb,timestamptz,uuid,integer) to authenticated;
create function public.export_leads(p jsonb, p_after_created timestamptz, p_after_id uuid, p_limit integer) returns jsonb
language sql volatile security invoker set search_path = '' as $$ select private.export_leads(p, p_after_created, p_after_id, p_limit) $$;
revoke all on function public.export_leads(jsonb,timestamptz,uuid,integer) from public, anon;
grant execute on function public.export_leads(jsonb,timestamptz,uuid,integer) to authenticated;
commit;
