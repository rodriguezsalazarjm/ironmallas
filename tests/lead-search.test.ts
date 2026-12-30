import { test } from "node:test";
import assert from "node:assert/strict";
import { platformDatabase, asUser, asService, ADMIN, OUTSIDER } from "./platform-fixture";
import { seed } from "./qa/seed";

const lead = (n: number) => `b0000000-0000-4000-8000-00000000000${n}`;
type Page = { total: number; items: { id: string; name: string; job: null | { status: string; installer: string | null } }[] };

test("lead search: accents, words in any order, phone formats, work address, filters, paging and permissions", async () => {
  const db = await platformDatabase();
  await seed(db, 1500);
  await db.exec(`insert into public.profiles(id,full_name,role) values('${OUTSIDER}','Ana Instaladora','INSTALADOR');
    update public.installations set technician_id='${OUTSIDER}' where id='d0000000-0000-4000-8000-000000000001';
    update public.contacts set name='Rosa 100%_Real' where phone='56930000007';`);
  await asUser(db, ADMIN);
  const search = async (p: object, limit = 30, offset = 0) => (await db.query<{ r: Page }>("select public.search_leads($1,$2,$3) r", [JSON.stringify(p), limit, offset])).rows[0].r;
  const ids = async (p: object) => (await search(p)).items.map(i => i.id).filter(i => i.startsWith("b0000000")).sort();

  for (const q of ["+56 9 1234 5678", "56912345678", "912345678", "+56912345678", "1234 5678", "(+56) 9-1234-5678", "maria pena", "PEÑA", "ficticia maria", "maria@example", "ficcion 742", "Av. Ficción 742, Ñuñoa"]) assert.ok((await ids({ q })).includes(lead(1)), q);
  for (const q of ["+56 9 8765 4321", "987654321", "56987654321"]) assert.deepEqual(await ids({ q }), [lead(2)], `${q}: stored without prefix`);
  assert.deepEqual(await ids({ q: "pedro 742" }), [lead(2)], "address of the installation, not of the contact");
  assert.equal((await db.query<{ f: string }>("select private.fold($1) f", ["PEÑA Ñuñoa Pe\u006e\u0303a Ángel Güell".normalize("NFD") + " ÁÉÍÓÚÜÑ"])).rows[0].f, "pena nunoa pena angel guell aeiouun");
  assert.equal((await search({ q: "zzz inexistente" })).total, 0);
  assert.equal((await search({ q: "100%_real" })).total, 1); assert.equal((await search({ q: "%" })).total, 1, "wildcards are literal");
  assert.equal((await search({ q: "o'brien\\" })).total, 0);

  const all = await search({}); assert.equal(all.total, 1503); assert.equal(all.items.length, 30);
  const deep = await search({ q: "contacto ficticio 1499" }); assert.equal(deep.total, 1, "whole database, beyond any page"); assert.equal(deep.items[0].name, "Contacto Ficticio 1499");
  const [a, b] = [await search({ commune: "nunoa" }, 10, 0), await search({ commune: "nunoa" }, 10, 10)];
  assert.ok(a.total > 300); assert.equal(new Set([...a.items, ...b.items].map(i => i.id)).size, 20);

  assert.deepEqual(await ids({ job: "done" }), [lead(1)]); assert.deepEqual(await ids({ job: "pending" }), [lead(2)]);
  assert.deepEqual(await ids({ installer: OUTSIDER }), [lead(1)]); assert.deepEqual(await ids({ installer: "none" }), [lead(2)]); assert.deepEqual(await ids({ installer: OUTSIDER, job: "pending" }), []);
  assert.equal((await search({ q: "maria pena" })).items[0].job?.installer, "Ana Instaladora", "installed clients stay searchable");
  const status = (await db.query<{ id: string }>("select id from public.lead_statuses where key='installed'")).rows[0].id;
  assert.deepEqual(await ids({ status, q: "maria" }), [lead(1)]);
  assert.equal((await search({ sources: ["META_LEAD_AD"] })).total, 0); assert.equal((await search({ from: "2100-01-01" })).total, 0); assert.equal((await search({ to: "2100-01-01" })).total, 1503);

  const contacts = async (p: object) => (await db.query<{ r: { total: number; items: { id: string }[] } }>("select public.search_contacts($1,30,0) r", [JSON.stringify(p)])).rows[0].r;
  assert.equal((await contacts({ q: "+56 9 8765 4321" })).total, 1); assert.equal((await contacts({ clients: true })).total, 2); assert.equal((await contacts({})).total, 1503);

  // The trigram index is really used, not just present.
  await db.exec("reset role"); await db.query("select set_config('enable_seqscan','off',false)");
  const plan = (await db.query<Record<string, string>>("explain select id from public.contacts where private.contact_text(name,email,address,unit,commune,phone,whatsapp) like '%12345678%'")).rows.map(r => Object.values(r)[0]).join();
  assert.match(plan, /contacts_search_idx/);

  for (const user of [OUTSIDER, "55555555-5555-4555-8555-555555555555"]) { await asUser(db, user); await assert.rejects(search({}), /Forbidden/); await assert.rejects(contacts({}), /Forbidden/); await assert.rejects(db.query("select public.export_leads('{}',null,null,10)"), /Forbidden/); }
  // Whoever inserts contacts maintains the index: the public form must keep working.
  await asService(db); await db.query("insert into public.contacts(name,phone,email) values('Nuevo Formulario','56911112222','nuevo@example.invalid')");
  await db.close();
});
