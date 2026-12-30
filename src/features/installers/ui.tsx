import { MapPin, MessageCircle, Phone } from "lucide-react";
import { normalizePhone } from "@/features/quotes/quick";
import { telUrl, whatsappUrl } from "@/lib/links";
import type { InstallerJob } from "./schema";

/** One-tap actions for work on site. */
export function JobActions({ job }: { job: InstallerJob }) {
  const phone = normalizePhone(job.phone ?? job.whatsapp ?? ""), whatsapp = normalizePhone(job.whatsapp ?? job.phone ?? "");
  const item = "inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl px-1 text-sm font-semibold";
  return <div className="grid grid-cols-3 gap-2">
    <a className={`${item} bg-navy-700 text-white`} href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${job.address}, ${job.commune}, Chile`)}`} target="_blank" rel="noopener noreferrer"><MapPin className="size-4 shrink-0" aria-hidden="true" />Mapa</a>
    {phone && <a className={`${item} border border-line bg-white text-navy-700`} href={telUrl(phone)}><Phone className="size-4 shrink-0" aria-hidden="true" />Llamar</a>}
    {whatsapp && <a className={`${item} bg-green-700 text-white`} href={whatsappUrl(whatsapp)} target="_blank" rel="noopener noreferrer"><MessageCircle className="size-4 shrink-0" aria-hidden="true" />WhatsApp</a>}
  </div>;
}
export const fullAddress = (job: InstallerJob) => [job.address, job.building, job.unit && `Depto ${job.unit}`, job.floor && `Piso ${job.floor}`].filter(Boolean).join(", ");
