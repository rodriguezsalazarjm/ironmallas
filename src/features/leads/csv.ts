import { agendaStatuses, type AgendaStatus } from "@/features/appointments/unified";
import { santiagoInput } from "@/features/crm/time";
import { sourceLabel } from "./sources";

/** Row returned by private.export_leads(). */
export type LeadExportRow = {
  id: string; created_at: string; name: string; phone: string | null; whatsapp: string | null; email: string | null; commune: string | null; address: string | null;
  source: string; status: string; total: number | null; scheduled_at: string | null; job_status: AgendaStatus | null; installer: string | null; notes: string | null; last_activity_at: string;
};

/** Always quoted. A leading = + - @ would run as a formula in Excel, so it is neutralised with an apostrophe. */
export function csvCell(value: string | number | null) {
  const text = String(value ?? "").replace(/\r\n?/g, "\n");
  return `"${(/^\s*[=+\-@]|^[\t\n]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
}
/** Grouped digits stay text in Excel: "56912345678" alone would become 5,69E+10. */
export function csvPhone(value: string | null) {
  return (value ?? "").replace(/\D/g, "").replace(/\B(?=(\d{4})+$)/g, " ").replace(/^569 /, "56 9 ");
}
const when = (iso: string | null) => { const v = santiagoInput(iso); return v && `${v.slice(8, 10)}-${v.slice(5, 7)}-${v.slice(0, 4)} ${v.slice(11)}`; };

const COLUMNS: [string, (r: LeadExportRow) => string | number | null][] = [
  ["ID", r => r.id], ["Fecha de registro", r => when(r.created_at)], ["Nombre completo", r => r.name], ["Teléfono", r => csvPhone(r.phone)], ["WhatsApp", r => csvPhone(r.whatsapp)],
  ["Correo", r => r.email], ["Comuna", r => r.commune], ["Dirección", r => r.address], ["Origen", r => sourceLabel(r.source)], ["Estado comercial", r => r.status], ["Monto cotizado (CLP)", r => r.total],
  ["Fecha de instalación", r => when(r.scheduled_at)], ["Estado de instalación", r => r.job_status && agendaStatuses[r.job_status]], ["Instalador asignado", r => r.installer],
  ["Observaciones comerciales", r => r.notes], ["Última actualización", r => when(r.last_activity_at)],
];
const line = (cells: (string | number | null)[]) => `${cells.map(csvCell).join(";")}\r\n`;
/** BOM + semicolons: Excel in Spanish opens it with accents and columns in place. */
export const csvHeader = () => `\uFEFF${line(COLUMNS.map(([name]) => name))}`;
export const csvRows = (rows: LeadExportRow[]) => rows.map(r => line(COLUMNS.map(([, read]) => read(r)))).join("");
