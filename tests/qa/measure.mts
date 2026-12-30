/** Median server time and backend calls per admin page. Start `npm run qa` first. */
import { sessionCookie } from "./session";
const app = process.env.TEST_BASE_URL ?? "http://localhost:3100", backend = process.env.QA_BACKEND ?? "http://127.0.0.1:3101";
const cookie = (await sessionCookie(backend, "admin@example.invalid", "qa-local-password"))!;
for (const path of ["/admin", "/admin/leads", "/admin/leads?q=ficticio+29", "/admin/clientes", "/admin/agenda?view=month", "/admin/agenda/nueva", "/admin/leads/b0000000-0000-4000-8000-000000000001", "/admin/instalaciones/d0000000-0000-4000-8000-000000000001"]) {
  const times: number[] = []; let calls: string[] = [], size = 0;
  await fetch(app + path, { headers: { cookie } }).then(r => r.text());
  for (let i = 0; i < 7; i++) {
    await fetch(`${backend}/__stats`, { method: "DELETE" });
    const start = performance.now(); const r = await fetch(app + path, { headers: { cookie }, redirect: "manual" }); size = (await r.text()).length; times.push(performance.now() - start);
    if (r.status !== 200) throw new Error(`${path} ${r.status}`);
    calls = await (await fetch(`${backend}/__stats`)).json() as string[];
  }
  console.log(`${path.padEnd(62)} ${times.sort((a, b) => a - b)[3].toFixed(0).padStart(5)} ms  ${String(calls.length).padStart(2)} llamadas (${calls.filter(c => c.includes("/auth/")).length} auth)  ${(size / 1024).toFixed(0)} KB`);
}
