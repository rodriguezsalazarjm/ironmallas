import { test } from "node:test";
import assert from "node:assert/strict";
import { csvCell, csvHeader, csvPhone, csvRows, type LeadExportRow } from "../src/features/leads/csv";
import { leadFilter } from "../src/features/leads/filter";
import { platformDatabase, asUser, ADMIN } from "./platform-fixture";
import { seed } from "./qa/seed";

test("CSV: Excel in Spanish, phones as text, quoting and formula injection", () => {
  assert.equal(csvCell('Uno "dos"; tres\r\nlínea'), '"Uno ""dos""; tres\nlínea"');
  for (const attack of ["=1+1", "+1", "-1", "@SUM(A1)", "  =1", "\t=1", "\n=1"]) assert.ok(csvCell(attack).startsWith(`"'`), JSON.stringify(attack));
  assert.equal(csvCell("Calle 5-B"), '"Calle 5-B"'); assert.equal(csvCell(null), '""'); assert.equal(csvCell(119000), '"119000"');
  assert.equal(csvPhone("56912345678"), "56 9 1234 5678"); assert.equal(csvPhone("987654321"), "9 8765 4321"); assert.equal(csvPhone(null), "");
  assert.ok(csvHeader().startsWith('\uFEFF"ID";"Fecha de registro"')); assert.ok(csvHeader().endsWith('"\r\n'));
});

test("CSV export: every lead once across batches, same filter as the inbox, audited without the search text", async () => {
  const db = await platformDatabase(); await seed(db, 1500); await asUser(db, ADMIN);
  const run = async (filter: object, size: number) => {
    const all: LeadExportRow[] = [];
    for (let last: LeadExportRow | undefined; ;) {
      const { rows } = await db.query<{ r: LeadExportRow[] }>("select public.export_leads($1,$2,$3,$4) r", [JSON.stringify(filter), last?.created_at ?? null, last?.id ?? null, size]);
      all.push(...rows[0].r); last = all.at(-1); if (rows[0].r.length < size) return all;
    }
  };
  const all = await run({}, 400); assert.equal(all.length, 1503); assert.equal(new Set(all.map(r => r.id)).size, 1503);
  const filtered = await run({ q: "maria pena" }, 400); assert.equal(filtered.length, 1);
  assert.equal(filtered[0].total, 119000); assert.equal(filtered[0].job_status, "completed");
  const text = csvRows(all.filter(r => r.name.startsWith("=CMD"))); assert.match(text, /"'=CMD Ficticio; ""Comillas"""/); assert.match(text, /56 9 2222 3333/);
  assert.equal(text.split(";").length > 16, true); assert.doesNotMatch(csvHeader() + text, /consent|tracking|created_by/i);
  const audit = await db.query<{ changes: object }>("select changes from public.audit_logs where action='export' order by id");
  assert.deepEqual(audit.rows.map(r => r.changes), [{ filters: [] }, { filters: ["q"] }]);
  await db.close();
});

test("lead filters from the URL: exact Santiago days, unknown values dropped", () => {
  const f = leadFilter({ q: " maria ", from: "2027-04-04", to: "2027-04-04", status: "x", installer: "none", job: "done", source: "WEB", page: "3" });
  assert.deepEqual(f.filter, { q: "maria", installer: "none", job: "done", sources: ["web_form", "WEB"], from: "2027-04-04T04:00:00.000Z", to: "2027-04-05T04:00:00.000Z" });
  assert.equal(f.query, "q=maria&source=WEB&installer=none&job=done&from=2027-04-04&to=2027-04-04");
  assert.equal(leadFilter({ from: "2027-02-02", to: "2027-01-01" }).dateError, true); assert.deepEqual(leadFilter({}).filter, {});
});
