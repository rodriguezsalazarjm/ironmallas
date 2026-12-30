-- Reversión manual de 20261230120000, 20261230121000 y 20261230122000.
-- Ejecutar solo DESPUÉS de volver al código anterior. No borra ni modifica registros de negocio.
-- Se conservan a propósito:
--   * private.is_admin() estricto y el rol INSTALADOR en la restricción: la versión anterior
--     aceptaba cualquier perfil activo, y daría acceso total a los instaladores ya creados.
--   * el permiso de actualización de columnas de installations: corrige un error previo.
--   * la extensión pg_trgm: es inocua y otros objetos podrían usarla.
begin;
drop function if exists public.export_leads(jsonb,timestamptz,uuid,integer);
drop function if exists private.export_leads(jsonb,timestamptz,uuid,integer);
drop function if exists public.search_leads(jsonb,integer,integer);
drop function if exists private.search_leads(jsonb,integer,integer);
drop function if exists public.search_contacts(jsonb,integer,integer);
drop function if exists private.search_contacts(jsonb,integer,integer);
drop function if exists private.match_leads(jsonb);
drop function if exists private.search_contact_ids(text);
drop function if exists private.search_terms(text);
drop index if exists public.contacts_search_idx;
drop index if exists public.installations_search_idx;
drop index if exists public.appointments_search_idx;
drop index if exists public.leads_created_idx;
drop function if exists private.contact_text(text,text,text,text,text,text,text);
drop function if exists private.fold(text);
drop function if exists public.installer_jobs(timestamptz,timestamptz,uuid);
drop function if exists private.installer_jobs(timestamptz,timestamptz,uuid);
drop function if exists public.manage_installer(uuid,text,boolean);
drop function if exists private.manage_installer(uuid,text,boolean);
drop index if exists public.installations_scheduled_at_idx;
drop index if exists public.installations_technician_scheduled_idx;
-- Los instaladores quedan sin acceso, sin borrarlos ni quitarles sus trabajos.
update public.profiles set active = false where role = 'INSTALADOR';
commit;
