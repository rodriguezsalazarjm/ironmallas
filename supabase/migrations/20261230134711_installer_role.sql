-- Iron Mallas · Rol INSTALADOR con acceso exclusivo a sus instalaciones asignadas (30-12-2026).
-- Migración ADITIVA. No elimina tablas, columnas ni filas. Aplicar en remoto solo con autorización y ANTES de desplegar el código.
-- Seguridad:
--   * private.is_admin() aceptaba cualquier perfil activo: con un tercer rol daría acceso total. Ahora exige ADMIN o SUPERADMIN.
--     Los perfiles existentes solo pueden ser ADMIN o SUPERADMIN, por lo que sus permisos no cambian.
--   * El instalador NO recibe políticas RLS sobre ninguna tabla (installations contiene montos y estado de pago):
--     solo puede llamar a installer_jobs(), que filtra por auth.uid() y devuelve columnas operativas.
begin;

alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('SUPERADMIN','ADMIN','INSTALADOR'));

create or replace function private.is_admin(super_only boolean default false) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.profiles where id = (select auth.uid()) and active
    and role in ('SUPERADMIN','ADMIN')
    and (not super_only or role = 'SUPERADMIN')
  );
$$;

-- Corrección: 20261111173128 agregó estas columnas sin permiso de escritura, por lo que programar, reprogramar o asignar
-- una instalación desde el panel fallaba siempre. La política RLS existente (solo administradores, trabajos no cerrados) sigue aplicando.
grant update(duration_minutes, building, unit, floor, access_notes) on public.installations to authenticated;

-- Agenda mensual y agenda por instalador consultan por fecha sin filtrar estado.
create index installations_scheduled_at_idx on public.installations(scheduled_at) where scheduled_at is not null;
create index installations_technician_scheduled_idx on public.installations(technician_id, scheduled_at) where scheduled_at is not null;

-- Lectura del instalador: rango de fechas, o una instalación por id. Nunca montos, pagos, correo, cotización ni otros instaladores.
create function private.installer_jobs(p_from timestamptz, p_to timestamptz, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and active and role = 'INSTALADOR') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if p_id is null and (p_from is null or p_to is null or p_to <= p_from or p_to > p_from + interval '400 days') then
    raise exception 'Invalid range';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.scheduled_at, x.id) from (
    select i.id, i.scheduled_at, i.duration_minutes, i.status, i.service, i.address, i.commune, i.building, i.unit, i.floor,
      i.access_notes, i.notes, i.attendance_status, i.technical_data, c.name, c.phone, c.whatsapp,
      case when p_id is not null then (
        select jsonb_build_object('zones', a.zones, 'mesh_type', a.mesh_type, 'pillars_200', a.pillars_200, 'pillars_240', a.pillars_240,
          'anchoring', a.anchoring, 'wall_condition', a.wall_condition, 'access_difficulties', a.access_difficulties,
          'additional_materials', a.additional_materials, 'observations', a.observations, 'recommendations', a.recommendations)
        from public.technical_assessments a
        where a.installation_id = i.id or a.appointment_id = q.appointment_id
        order by (a.installation_id is not null) desc limit 1
      ) end as assessment
    from public.installations i
    join public.contacts c on c.id = i.contact_id
    join public.quotes q on q.id = i.quote_id
    where i.technician_id = auth.uid() and i.scheduled_at is not null
      and case when p_id is not null then i.id = p_id else i.scheduled_at >= p_from and i.scheduled_at < p_to end
    order by i.scheduled_at, i.id limit 1000
  ) x), '[]'::jsonb);
end $$;
revoke all on function private.installer_jobs(timestamptz,timestamptz,uuid) from public, anon;
grant execute on function private.installer_jobs(timestamptz,timestamptz,uuid) to authenticated;
create function public.installer_jobs(p_from timestamptz default null, p_to timestamptz default null, p_id uuid default null) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.installer_jobs(p_from, p_to, p_id) $$;
revoke all on function public.installer_jobs(timestamptz,timestamptz,uuid) from public, anon;
grant execute on function public.installer_jobs(timestamptz,timestamptz,uuid) to authenticated;

-- ADMIN y SUPERADMIN gestionan instaladores; nunca puede tocar ni degradar un perfil administrativo.
create function private.manage_installer(p_user_id uuid, p_full_name text, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Forbidden' using errcode = '42501'; end if;
  insert into public.profiles(id, full_name, role, active) values (p_user_id, p_full_name, 'INSTALADOR', p_active)
  on conflict (id) do update set full_name = excluded.full_name, active = excluded.active
    where public.profiles.role = 'INSTALADOR';
  if not found then raise exception 'Profile is not an installer'; end if;
end $$;
revoke all on function private.manage_installer(uuid,text,boolean) from public, anon;
grant execute on function private.manage_installer(uuid,text,boolean) to authenticated;
create function public.manage_installer(p_user_id uuid, p_full_name text, p_active boolean) returns void
language sql security invoker set search_path = '' as $$ select private.manage_installer(p_user_id, p_full_name, p_active) $$;
revoke all on function public.manage_installer(uuid,text,boolean) from public, anon;
grant execute on function public.manage_installer(uuid,text,boolean) to authenticated;

commit;
