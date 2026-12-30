import { z } from "zod";
import { safeSearch } from "@/features/crm/schema";
import { addDays, dayStart, parseKey } from "@/features/agenda/calendar";
import { LEAD_SOURCES, sourceFilterValues } from "./sources";

type Params = Record<string, string | string[] | undefined>;
export const JOB_FILTERS = { pending: "Instalación pendiente", done: "Instalación realizada" } as const;

/** One reading of the URL for the inbox and the CSV. `values` rebuilds links; `filter` is what the database receives. */
export function leadFilter(params: Params) {
  const one = (key: string) => typeof params[key] === "string" ? params[key] as string : "";
  const uuid = (value: string) => z.uuid().safeParse(value).success ? value : "";
  let from = parseKey(one("from")) ? one("from") : "", to = parseKey(one("to")) ? one("to") : "";
  const dateError = from !== one("from") || to !== one("to") || Boolean(from && to && from > to);
  if (dateError) { from = ""; to = ""; }
  const values = {
    q: safeSearch(params.q), commune: safeSearch(params.commune), status: uuid(one("status")), source: Object.hasOwn(LEAD_SOURCES, one("source")) ? one("source") : "",
    installer: one("installer") === "none" ? "none" : uuid(one("installer")), job: Object.hasOwn(JOB_FILTERS, one("job")) ? one("job") : "", from, to,
  };
  const { source, from: _f, to: _t, ...plain } = values; void _f; void _t;
  const filter: Record<string, string | string[]> = Object.fromEntries(Object.entries(plain).filter(([, v]) => v));
  if (source) filter.sources = sourceFilterValues(source);
  if (from) filter.from = dayStart(from);
  if (to) filter.to = dayStart(addDays(to, 1));
  return { values, filter, dateError, query: new URLSearchParams(Object.entries(values).filter(([, v]) => v)).toString() };
}
