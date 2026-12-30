/** Cookie header of a QA session, in the format written by @supabase/ssr. */
export async function sessionCookie(backend: string, email: string, password: string) {
  const response = await fetch(`${backend}/auth/v1/token?grant_type=password`, { method: "POST", body: JSON.stringify({ email, password }) });
  if (!response.ok) return null;
  return `sb-kqdcotpfzluxkqdkgyts-auth-token=base64-${Buffer.from(JSON.stringify(await response.json())).toString("base64url")}`;
}
