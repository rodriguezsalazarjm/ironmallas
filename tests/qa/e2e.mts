/** Permission matrix over HTTP against a running `npm run qa`. Uses two fictitious installers and restores the assignments it changes. */
import assert from "node:assert/strict";
import { sessionCookie } from "./session";
const app = process.env.TEST_BASE_URL ?? "http://localhost:3100", backend = process.env.QA_BACKEND ?? "http://127.0.0.1:3101", password = "qa-local-password";
const sql = async (text: string) => { const r = await fetch(`${backend}/__sql`, { method: "POST", body: text }); const out = await r.text(); assert.ok(r.ok, out); return JSON.parse(out); };
const admin = (await sessionCookie(backend, "admin@example.invalid", password))!;
const get = (path: string, cookie?: string) => fetch(app + path, { headers: cookie ? { cookie } : {}, redirect: "manual" });
/** Final destination: server redirects arrive either as 307 or inside the streamed page. */
async function lands(path: string, cookie?: string) {
  const r = await get(path, cookie); const body = await r.text();
  const target = r.headers.get("location") ?? /NEXT_REDIRECT;[a-z]+;([^;"]+);/.exec(body)?.[1] ?? /http-equiv="refresh" content="\d+;url=([^"]+)"/.exec(body)?.[1];
  return { status: r.status, body, target: target ? new URL(target, app).pathname : null };
}
const auth = async (email: string, name: string) => {
  await fetch(`${backend}/auth/v1/admin/users`, { method: "POST", headers: { apikey: "qa-service-key" }, body: JSON.stringify({ email, password }) });
  const cookie = await sessionCookie(backend, email, password); assert.ok(cookie, `sin sesión ${email}`);
  const id = JSON.parse(Buffer.from(cookie.split("base64-")[1], "base64url").toString()).user.id as string;
  await sql(`insert into public.profiles(id,full_name,role) values('${id}','${name}','INSTALADOR') on conflict(id) do update set active=true`);
  return { id, cookie };
};
const ana = await auth("ana@example.invalid", "Ana Instaladora"), bruno = await auth("bruno@example.invalid", "Bruno Instalador");
const J = (n: number) => `d0000000-0000-4000-8000-00000000000${n}`;
await sql(`update public.installations set technician_id=case id when '${J(4)}' then '${bruno.id}'::uuid else '${ana.id}'::uuid end where id in ('${J(1)}','${J(2)}','${J(4)}')`);
let n = 0; const ok = (name: string) => { n++; console.log(`✔ ${name}`); };

assert.equal((await lands("/admin/leads")).target, "/admin/login"); ok("sin sesión: redirige al acceso");
assert.equal((await lands("/admin", admin)).status, 200); ok("administrador accede al panel");
const L = "b0000000-0000-4000-8000-000000000001", Q = "c0000000-0000-4000-8000-000000000001", C = "a0000000-0000-4000-8000-000000000001";
for (const path of ["/admin", "/admin/leads", `/admin/leads/${L}`, "/admin/leads/nuevo", "/admin/leads/whatsapp", "/admin/leads/exportar", "/admin/clientes", `/admin/clientes/${C}`, `/admin/clientes/${C}/exportar`, "/admin/agenda", "/admin/agenda?view=jobs", "/admin/agenda/nueva", "/admin/instalaciones", `/admin/instalaciones/${J(1)}`, "/admin/instaladores", "/admin/cotizaciones", `/admin/cotizaciones/${Q}`, `/admin/cotizaciones/${Q}/pdf`, "/admin/pagos", "/admin/tarifario", "/admin/usuarios", "/admin/configuracion", "/admin/contenido", "/admin/notificaciones", "/admin/auditoria", "/admin/privacidad", "/admin/resenas", "/admin/cuenta"]) {
  const r = await lands(path, ana.cookie);
  assert.equal(r.target, "/admin/mi-agenda", `${path} → ${r.status} ${r.target}`); assert.doesNotMatch(r.body, /Ficticia|56912345678/, path);
}
ok("instalador: ninguna ruta administrativa responde, ni por URL directa");
const mine = await lands(`/admin/mi-agenda/${J(2)}`, ana.cookie); assert.equal(mine.status, 200); assert.match(mine.body, /google\.com\/maps/); assert.match(mine.body, /tel:\+56/); assert.match(mine.body, /wa\.me\/56/);
assert.doesNotMatch(mine.body.replace(/<script[\s\S]*?<\/script>/g, ""), /approved|payment|example\.invalid|\$\d/i); ok("instalador: detalle con mapa, llamada y WhatsApp, sin montos ni correo");
const foreign = await lands(`/admin/mi-agenda/${J(4)}`, ana.cookie); assert.doesNotMatch(foreign.body, /google\.com\/maps/); assert.match(foreign.body, /NEXT_HTTP_ERROR_FALLBACK;404|not-found|404/); ok("instalador: el id de otro instalador no existe para él");
const rest = (path: string, init: RequestInit = {}) => { const token = JSON.parse(Buffer.from(ana.cookie.split("base64-")[1], "base64url").toString()).access_token; return fetch(`${backend}/rest/v1/${path}`, { ...init, headers: { apikey: "qa-publishable", authorization: `Bearer ${token}` } }); };
for (const table of ["installations", "leads", "contacts", "quotes", "payments", "audit_logs", "settings"]) assert.deepEqual(await (await rest(`${table}?select=*`)).json(), [], table); ok("instalador: la API de datos no entrega tablas con su propio token");
assert.equal((await lands("/admin/mi-agenda", admin)).target, "/admin/agenda"); ok("administrador usa su propia agenda");
await sql(`update public.installations set technician_id='${bruno.id}' where id='${J(2)}'`);
assert.doesNotMatch((await lands(`/admin/mi-agenda/${J(2)}`, ana.cookie)).body, /google\.com\/maps/); assert.match((await lands(`/admin/mi-agenda/${J(2)}`, bruno.cookie)).body, /google\.com\/maps/); ok("reasignar cambia el acceso de inmediato");
await sql(`update public.profiles set active=false where id='${bruno.id}'`);
assert.equal((await lands("/admin/mi-agenda", bruno.cookie)).target, "/admin/login"); ok("cuenta desactivada pierde el acceso con la sesión abierta");
await sql(`update public.profiles set active=true where id='${bruno.id}'`); await sql(`update public.installations set technician_id='${ana.id}' where id='${J(2)}'`);
console.log(`${n} comprobaciones correctas`);
