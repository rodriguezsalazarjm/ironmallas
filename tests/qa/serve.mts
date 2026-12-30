/** Runs the app against the local QA backend: `npm run qa` (needs a previous `npm run build`), `npm run qa -- dev` for dev mode. */
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { startBackend } from "./backend";
const port = process.env.PORT ?? "3100", mode = process.argv.includes("dev") ? "dev" : "start";
const backend = await startBackend({ port: Number(process.env.QA_PORT ?? 3101), leads: Number(process.env.QA_LEADS ?? 0), latency: Number(process.env.QA_LATENCY ?? 0) });
const secret = "q".repeat(40);
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", mode, "--port", port], { stdio: "inherit", env: { ...process.env, QA_BACKEND: backend.url,
  NODE_OPTIONS: `--import ${pathToFileURL(resolve("tests/qa/preload.mjs")).href}`,
  NEXT_PUBLIC_SUPABASE_URL: "https://kqdcotpfzluxkqdkgyts.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "qa-publishable", SUPABASE_SECRET_KEY: "qa-service-key",
  LEAD_RATE_LIMIT_SECRET: secret, CRON_SECRET: secret, QUOTE_SHARE_SECRET: secret, NEXT_PUBLIC_SITE_URL: `http://localhost:${port}`, AUTH_SITE_URL: `http://localhost:${port}`,
  RESEND_API_KEY: process.env.QA_MAIL === "off" ? "" : "re_qa", RESEND_FROM_EMAIL: "avisos@example.invalid", LEADS_NOTIFY_EMAIL: "interno@example.invalid", CAL_API_KEY: "", META_PAGE_ACCESS_TOKEN: "" } });
const stop = () => { app.kill(); void backend.close(); };
process.once("SIGINT", stop); process.once("SIGTERM", stop);
app.once("exit", code => { void backend.close(); process.exit(code ?? 0); });
