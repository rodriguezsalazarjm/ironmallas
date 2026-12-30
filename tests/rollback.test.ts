import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { platformDatabase, asUser, ADMIN, OUTSIDER } from "./platform-fixture";

const sql = (path: string) => readFile(new URL(`../supabase/${path}`, import.meta.url), "utf8");

test("the December 2026 panel upgrade can be rolled back and applied again without losing data", async () => {
  const db = await platformDatabase();
  await db.exec(`insert into public.contacts(name,phone,email,consent,consent_at) values('Cliente Ficticio','56900000000','cliente@example.invalid',true,now());
    insert into public.profiles(id,full_name,role) values('${OUTSIDER}','Ana Instaladora','INSTALADOR');`);
  const leftovers = async () => (await db.query<{ n: number }>(`select
    (select count(*) from pg_proc where proname in ('export_leads','search_leads','search_contacts','match_leads','search_contact_ids','search_terms','contact_text','fold','installer_jobs','manage_installer'))
    + (select count(*) from pg_indexes where indexname in ('contacts_search_idx','installations_search_idx','appointments_search_idx','leads_created_idx','installations_scheduled_at_idx','installations_technician_scheduled_idx')) as n`)).rows[0].n;
  assert.ok(await leftovers() > 0);

  await db.exec(await sql("rollback/20261230_admin_panel_upgrade.sql"));
  assert.equal(await leftovers(), 0);
  assert.equal((await db.query("select 1 from public.contacts")).rows.length, 1);
  await asUser(db, OUTSIDER);
  assert.equal((await db.query("select 1 from public.contacts")).rows.length, 0);
  await asUser(db, ADMIN);
  assert.equal((await db.query("select 1 from public.contacts")).rows.length, 1);
  await db.exec("reset role");

  for (const name of ["20261230134711_installer_role", "20261230134738_lead_search", "20261230134747_lead_export"]) await db.exec(await sql(`migrations/${name}.sql`));
  assert.ok(await leftovers() > 0);
  await db.close();
});
