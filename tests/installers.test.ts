import { test } from "node:test";
import assert from "node:assert/strict";
import { platformDatabase, asUser, ADMIN, SUPERADMIN, OUTSIDER } from "./platform-fixture";
import { monthSummary } from "../src/features/agenda/month-jobs";
import { shift, viewRange } from "../src/features/agenda/calendar";

const CONTACT = "a0000000-0000-4000-8000-000000000001", ANA = OUTSIDER, BRUNO = "44444444-4444-4444-8444-444444444444";
const MONTH = "'2027-01-01','2027-02-01'";

test("installer role: only own operational data, enforced by the database", async () => {
  const db = await platformDatabase();
  const jobs = async (args: string) => (await db.query<{ j: Record<string, unknown>[] }>(`select public.installer_jobs(${args}) j`)).rows[0].j;
  await db.exec(`insert into auth.users values('${BRUNO}');
    insert into public.contacts(id,name,phone,email,consent,consent_at) values('${CONTACT}','Cliente Ficticio','56900000000','cliente@example.invalid',true,now());`);
  const job: string[] = [];
  for (let i = 0; i < 3; i++) {
    const q = (await db.query<{ id: string }>(`insert into public.quotes(contact_id,status,tax_bps,valid_until,payment_terms,total,created_by) values('${CONTACT}','accepted',1900,'2027-12-31','Contado',119000,'${ADMIN}') returning id`)).rows[0].id;
    job.push((await db.query<{ id: string }>(`insert into public.installations(contact_id,quote_id,service,address,commune,approved_amount,scheduled_at,status,notes,created_by) values('${CONTACT}','${q}','Malla','Calle Ficticia ${i}','Ñuñoa',119000,${i === 2 ? "null" : `'2027-01-1${i} 12:00Z'`},'scheduled','Portón azul','${ADMIN}') returning id`)).rows[0].id);
  }

  await asUser(db, ADMIN);
  await db.query(`select public.manage_installer('${ANA}','Ana Instaladora',true), public.manage_installer('${BRUNO}','Bruno Instalador',true)`);
  await assert.rejects(db.query(`select public.manage_installer('${SUPERADMIN}','Degradado',false)`), /not an installer/);
  await assert.rejects(db.query(`select public.manage_installer('${ADMIN}','Yo',false)`), /not an installer/);
  await assert.rejects(jobs(MONTH), /Forbidden/);
  await db.query("update public.installations set technician_id=$1 where id=any($2::uuid[])", [ANA, [job[0], job[2]]]);
  // Same columns as "Programar instalación" and the agenda drawer.
  assert.equal((await db.query("update public.installations set technician_id=$1,scheduled_at=scheduled_at,duration_minutes=90,building='Torre A',unit='12',floor='1',access_notes='Citófono',address=address,commune=commune,notes=notes where id=$2 returning id", [BRUNO, job[1]])).rows.length, 1);
  await assert.rejects(db.query("update public.installations set approved_amount=1 where id=$1", [job[1]]), /permission denied/);

  await asUser(db, ANA);
  const mine = await jobs(MONTH);
  assert.deepEqual(mine.map(j => j.id), [job[0]], "unscheduled and foreign jobs stay out");
  assert.equal(mine[0].phone, "56900000000");
  assert.doesNotMatch(JSON.stringify(mine) + Object.keys(mine[0]).join(), /119000|amount|payment|email|example\.invalid|quote|technician|created_by/);
  assert.equal((await jobs(`null,null,'${job[0]}'`)).length, 1);
  assert.deepEqual(await jobs(`null,null,'${job[1]}'`), [], "another installer's id reveals nothing");
  await assert.rejects(jobs("'2020-01-01','2030-01-01'"), /Invalid range/);
  // Every table: reads are empty (except the own profile) and writes are refused.
  const tables = (await db.query<{ t: string }>("select tablename t from pg_tables where schemaname='public'")).rows.map(r => r.t);
  assert.ok(tables.length > 20);
  for (const t of tables) {
    const rows = await db.query<{ id: string }>(`select * from public.${t}`).then(r => r.rows, () => []);
    assert.deepEqual(rows.map(r => r.id), t === "profiles" ? [ANA] : [], t);
  }
  assert.equal((await db.query(`update public.installations set technician_id='${ANA}' returning id`)).rows.length, 0);
  for (const call of [`manage_installer('${ANA}','Ana',true)`, `manage_profile('${ANA}','Ana','ADMIN',true)`, `set_installation_status('${job[0]}','completed','x')`, `record_payment('${job[0]}',1,'x',null,now())`, "dashboard_metrics('2027-01-01','2027-02-01',now())", `log_contact_export('${CONTACT}')`, `schedule_conflict('${ANA}',now(),null)`]) await assert.rejects(db.query(`select public.${call}`), /Forbidden/, call);

  await asUser(db, ADMIN);
  await db.query("update public.installations set technician_id=$1 where id=$2", [BRUNO, job[0]]);
  await asUser(db, ANA); assert.deepEqual(await jobs(MONTH), [], "reassignment removes it at once");
  await asUser(db, BRUNO); assert.equal((await jobs(MONTH)).length, 2);
  await asUser(db, ADMIN); await db.query(`select public.manage_installer('${BRUNO}','Bruno Instalador',false)`);
  await asUser(db, BRUNO); await assert.rejects(jobs(MONTH), /Forbidden/, "deactivated accounts lose access with a live session");
  await db.exec("reset role;set role anon"); await assert.rejects(jobs(MONTH), /permission denied/);
  await db.close();
});

test("monthly view: totals add up and the range is the exact Santiago month across DST", () => {
  assert.deepEqual(monthSummary((["completed", "cancelled", "scheduled", "pending", "in_progress", "rescheduled"] as const).map(status => ({ status }))), { total: 6, done: 1, pending: 4, cancelled: 1 });
  // April 2027 starts at UTC-3 and ends at UTC-4; September does the opposite.
  assert.deepEqual([viewRange("jobs", "2027-04-15").from, viewRange("jobs", "2027-04-15").to], ["2027-04-01T03:00:00.000Z", "2027-05-01T04:00:00.000Z"]);
  assert.deepEqual([viewRange("jobs", "2027-09-15").from, viewRange("jobs", "2027-09-15").to], ["2027-09-01T04:00:00.000Z", "2027-10-01T03:00:00.000Z"]);
  assert.equal(shift("jobs", "2027-12-31", 1), "2028-01-01");
  assert.equal(shift("jobs", "2027-01-31", -1), "2026-12-01");
});
