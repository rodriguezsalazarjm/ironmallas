/**
 * Local stand-in for Supabase (Auth + PostgREST subset) and Resend, backed by PGlite with the real migrations and RLS.
 * Fictitious data only. It is a test tool: never used by the application.
 * shortcut: covers only the PostgREST operators this repo uses; replace with the Supabase CLI if Docker becomes available.
 */
import { createServer, type IncomingMessage } from "node:http";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { ADMIN, SUPERADMIN, platformDatabase } from "../platform-fixture";
import { seed } from "./seed";

export const QA_PASSWORD = "qa-local-password";
type User = { id: string; email: string; password: string; banned: boolean };
const users: User[] = [
  { id: ADMIN, email: "admin@example.invalid", password: QA_PASSWORD, banned: false },
  { id: SUPERADMIN, email: "super@example.invalid", password: QA_PASSWORD, banned: false },
];
const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
function jwt(user: User) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "ES256", typ: "JWT", kid: "qa" })}.${b64({ sub: user.id, email: user.email, role: "authenticated", aud: "authenticated", iss: "qa", iat: now, exp: now + 3600, session_id: randomUUID() })}`;
  return `${body}.${sign("sha256", Buffer.from(body), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}
const claims = (token: string) => { try { return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()) as { sub?: string }; } catch { return {}; } };
const publicUser = (u: User) => ({ id: u.id, email: u.email, aud: "authenticated", role: "authenticated", email_confirmed_at: "2026-01-01T00:00:00Z", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" });

const ident = (name: string) => { if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`identifier ${name}`); return `"${name}"`; };
const column = (name: string) => { const m = /^([a-z_]+)->>([a-z_]+)$/.exec(name); return m ? `${ident(m[1])}->>'${m[2]}'` : ident(name); };
const lit = (v: string) => `'${v.replaceAll("'", "''")}'`;
const list = (v: string) => (v.slice(1, -1).match(/"(?:[^"\\]|\\.)*"|[^,]+/g) ?? []).map(x => lit(x.replace(/^"|"$/g, "")));
function condition(col: string, expr: string): string {
  if (expr.startsWith("not.")) return `not (${condition(col, expr.slice(4))})`;
  const dot = expr.indexOf("."), op = expr.slice(0, dot), value = expr.slice(dot + 1), c = column(col);
  const simple: Record<string, string> = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" };
  if (simple[op]) return `${c} ${simple[op]} ${lit(value)}`;
  if (op === "is") return `${c} is ${value === "null" ? "null" : value === "true" ? "true" : "false"}`;
  if (op === "in") { const l = list(value); return l.length ? `${c} in (${l.join(",")})` : "false"; }
  if (op === "ilike" || op === "like") return `${c} ${op} ${lit(value.replaceAll("*", "%"))}`;
  if (op === "cs") return `${c} @> ${lit(value)}::jsonb`;
  throw new Error(`operator ${op}`);
}
const splitTop = (v: string) => { const out: string[] = []; let depth = 0, cur = ""; for (const ch of v) { if (ch === "(") depth++; if (ch === ")") depth--; if (ch === "," && !depth) { out.push(cur); cur = ""; } else cur += ch; } return [...out, cur]; };
function where(params: URLSearchParams) {
  const parts: string[] = [];
  for (const [k, v] of params) {
    if (["select", "order", "limit", "offset", "on_conflict", "columns"].includes(k)) continue;
    if (k === "or") parts.push(`(${splitTop(v.slice(1, -1)).map(x => { const i = x.indexOf("."); return condition(x.slice(0, i), x.slice(i + 1)); }).join(" or ")})`);
    else parts.push(condition(k, v));
  }
  return parts.length ? ` where ${parts.join(" and ")}` : "";
}
const selection = (params: URLSearchParams) => { const s = params.get("select") ?? "*"; return s === "*" ? "*" : s.split(",").map(ident).join(","); };

async function rest(db: PGlite, req: IncomingMessage, path: string, params: URLSearchParams, body: string) {
  const prefer = String(req.headers.prefer ?? ""), single = String(req.headers.accept ?? "").includes("vnd.pgrst.object");
  let sql: string, total: number | null = null;
  const json = async (q: string, args: unknown[] = []) => (await db.query<{ j: unknown }>(q, args)).rows[0]?.j;
  if (path.startsWith("rpc/")) {
    const args = Object.entries(body ? JSON.parse(body) as Record<string, unknown> : {});
    const call = args.map(([k], i) => `${ident(k)} => $${i + 1}`).join(",");
    const fn = ident(path.slice(4));
    const value = await json(`select to_json(public.${fn}(${call})) j`, args.map(([, v]) => v !== null && typeof v === "object" ? JSON.stringify(v) : v));
    return { status: 200, value: value === "" ? null : value ?? null, total };
  }
  const table = `public.${ident(path)}`, filter = where(params), cols = selection(params);
  if (req.method === "GET" || req.method === "HEAD") {
    const order = params.get("order")?.split(",").map(o => { const [c, d, n] = o.split("."); return `${column(c)} ${d === "desc" ? "desc" : "asc"}${n === "nullslast" ? " nulls last" : ""}`; }).join(",");
    if (prefer.includes("count=exact")) total = (await db.query<{ n: number }>(`select count(*)::int n from ${table}${filter}`)).rows[0].n;
    sql = `select ${cols} from ${table}${filter}${order ? ` order by ${order}` : ""}${params.has("limit") ? ` limit ${Number(params.get("limit"))}` : " limit 1000"}${params.has("offset") ? ` offset ${Number(params.get("offset"))}` : ""}`;
    sql = `select coalesce(json_agg(t),'[]') j from (${sql}) t`;
  } else {
    const payload = JSON.parse(body || "{}") as Record<string, unknown> | Record<string, unknown>[];
    const rows = Array.isArray(payload) ? payload : [payload], keys = Object.keys(rows[0]).map(ident);
    if (req.method === "PATCH") sql = `update ${table} set ${keys.map(k => `${k}=(select ${k} from jsonb_populate_record(null::${table},$1::jsonb))`).join(",")}${filter}`;
    else {
      sql = `insert into ${table}(${keys.join(",")}) select ${keys.join(",")} from jsonb_populate_recordset(null::${table},$1::jsonb)`;
      if (prefer.includes("merge-duplicates")) { const conflict = params.get("on_conflict") ?? (path === "settings" ? "key" : "id"); sql += ` on conflict (${ident(conflict)}) do update set ${keys.map(k => `${k}=excluded.${k}`).join(",")}`; }
    }
    const arg = [JSON.stringify(req.method === "PATCH" ? rows[0] : rows)];
    if (!prefer.includes("return=representation")) { await db.query(sql, arg); return { status: 204, value: null, total }; }
    sql = `with w as (${sql} returning ${cols}) select coalesce(json_agg(w),'[]') j from w`;
    const value = await json(sql, arg) as unknown[];
    if (single && value.length !== 1) return { status: 406, value: { code: "PGRST116", message: "0 rows" }, total };
    return { status: req.method === "POST" ? 201 : 200, value: single ? value[0] : value, total };
  }
  const value = await json(sql) as unknown[];
  if (single && value.length !== 1) return { status: 406, value: { code: "PGRST116", message: "0 rows" }, total };
  return { status: 200, value: single ? value[0] : value, total };
}

export async function startBackend({ port = 0, leads = 0, latency = 0, serviceKey = "qa-service-key" } = {}) {
  const db = await platformDatabase();
  await seed(db, leads);
  const stats: string[] = [], emails: Record<string, unknown>[] = [];
  let mailFails = false;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://x"), chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks).toString();
    const send = (status: number, value: unknown, headers: Record<string, string> = {}) => { res.writeHead(status, { "Content-Type": "application/json", ...headers }); res.end(status === 204 ? undefined : JSON.stringify(value)); };
    try {
      if (url.pathname === "/__stats") { const out = [...stats]; if (req.method === "DELETE") stats.length = 0; return send(200, out); }
      if (url.pathname === "/__emails") { if (req.method === "POST") mailFails = body === "fail"; return send(200, emails); }
      if (url.pathname === "/__sql") return send(200, (await db.transaction(async tx => (await tx.query(body)).rows)));
      stats.push(`${req.method} ${url.pathname}`);
      if (latency) await new Promise(r => setTimeout(r, latency));
      if (url.pathname === "/resend/emails") { if (mailFails) return send(500, { name: "application_error", message: "qa" }); emails.push(JSON.parse(body)); return send(200, { id: randomUUID() }); }
      const token = String(req.headers.authorization ?? "").replace("Bearer ", ""), service = String(req.headers.apikey) === serviceKey;
      if (url.pathname === "/auth/v1/.well-known/jwks.json") return send(200, { keys: [{ ...publicKey.export({ format: "jwk" }), kid: "qa", alg: "ES256", use: "sig", key_ops: ["verify"] }] });
      if (url.pathname.startsWith("/auth/v1/")) {
        const path = url.pathname.slice(9), data = body ? JSON.parse(body) as Record<string, string> : {};
        if (path === "token") {
          const u = url.searchParams.get("grant_type") === "password" ? users.find(x => x.email === data.email && x.password === data.password) : users.find(x => x.id === data.refresh_token);
          if (!u || u.banned) return send(400, { error_code: u ? "user_banned" : "invalid_credentials", msg: "Invalid login credentials" });
          return send(200, { access_token: jwt(u), token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: u.id, user: publicUser(u) });
        }
        if (path === "logout") return send(204, null);
        if (path === "user") { const u = users.find(x => x.id === claims(token).sub); return u && !u.banned ? send(200, publicUser(u)) : send(403, { msg: "no user" }); }
        if (path.startsWith("admin/users")) {
          if (!service) return send(403, { msg: "forbidden" });
          const id = path.split("/")[2];
          if (!id && req.method === "GET") return send(200, { users: users.map(publicUser), aud: "authenticated" });
          if (!id) {
            if (users.some(u => u.email === data.email)) return send(422, { error_code: "email_exists", msg: "exists" });
            const u = { id: randomUUID(), email: data.email, password: data.password, banned: false }; users.push(u);
            await db.query("insert into auth.users values($1)", [u.id]); return send(200, publicUser(u));
          }
          const u = users.find(x => x.id === id); if (!u) return send(404, { code: "user_not_found", msg: "missing" });
          if (req.method === "DELETE") { users.splice(users.indexOf(u), 1); return send(200, {}); }
          if (req.method === "PUT") { if (data.password) u.password = data.password; if (data.email) u.email = data.email; if (data.ban_duration) u.banned = data.ban_duration !== "none"; }
          return send(200, publicUser(u));
        }
        return send(404, { msg: "not implemented" });
      }
      if (url.pathname.startsWith("/rest/v1/")) {
        const sub = service ? "" : claims(token).sub ?? "", role = service ? "service_role" : sub ? "authenticated" : "anon";
        const out = await db.transaction(async tx => {
          await tx.exec(`set local role ${role}`);
          await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [sub]);
          return rest(tx as unknown as PGlite, req, url.pathname.slice(9), url.searchParams, body);
        });
        return send(out.status, out.value, out.total === null ? {} : { "Content-Range": `*/${out.total}` });
      }
      send(404, { message: "not found" });
    } catch (error) { const e = error as { code?: string; message: string; detail?: string }; if (process.env.QA_DEBUG) console.error(url.pathname, url.search, e.message); send(400, { code: e.code ?? "QA", message: e.message, details: e.detail ?? null, hint: null }); }
  });
  await new Promise<void>(r => server.listen(port, "127.0.0.1", r));
  return { db, url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, close: async () => { server.close(); await db.close(); } };
}
