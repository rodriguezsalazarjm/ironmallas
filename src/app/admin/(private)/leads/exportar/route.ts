import type { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { todayKey } from "@/features/agenda/calendar";
import { csvHeader, csvRows, type LeadExportRow } from "@/features/leads/csv";
import { leadFilter } from "@/features/leads/filter";

const BATCH = 1000;
/** Streams every matching lead in batches, so thousands of rows never sit in memory. No parameters means all leads. */
export async function GET(request: NextRequest) {
  const { db } = await requireAdmin();
  const { filter, dateError } = leadFilter(Object.fromEntries(request.nextUrl.searchParams));
  if (dateError) return new Response("El período no es válido.", { status: 400 });
  const batch = async (last?: LeadExportRow) => {
    const { data, error } = await db.rpc("export_leads", { p: filter, p_after_created: last?.created_at ?? null, p_after_id: last?.id ?? null, p_limit: BATCH });
    if (error) throw new Error("export_failed");
    return data as unknown as LeadExportRow[];
  };
  let rows: LeadExportRow[];
  try { rows = await batch(); } catch { console.error("[leads] export failed"); return new Response("No se pudo generar la exportación. Vuelve a intentar.", { status: 500 }); }
  const encoder = new TextEncoder();
  let started = false;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      controller.enqueue(encoder.encode((started ? "" : csvHeader()) + csvRows(rows))); started = true;
      if (rows.length < BATCH) return controller.close();
      // A failure here aborts the download: a truncated file must never look complete.
      rows = await batch(rows.at(-1));
      if (!rows.length) controller.close();
    },
  });
  return new Response(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="iron-mallas-leads-${todayKey()}.csv"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
