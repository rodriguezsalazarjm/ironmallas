// Loaded with `node --import` in the QA server only: no request may leave this machine.
const target = process.env.QA_BACKEND;
if (!target || !/^http:\/\/127\.0\.0\.1:\d+$/.test(target)) throw new Error("QA_BACKEND local requerido");
const original = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (["127.0.0.1", "localhost"].includes(url.hostname)) return original(input, init);
  const prefix = url.hostname.endsWith(".supabase.co") ? "" : url.hostname === "api.resend.com" ? "/resend" : null;
  if (prefix === null) return Promise.reject(new Error(`QA: salida bloqueada a ${url.hostname}`));
  const local = `${target}${prefix}${url.pathname}${url.search}`;
  return input instanceof Request ? original(new Request(local, input), init) : original(local, init);
};
