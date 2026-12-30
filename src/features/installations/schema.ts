import { z } from "zod";

export const TECH_LABELS: Record<string, string> = { type: "Material / servicio", color: "Color", anchors: "Anclaje", structure: "Estructura", dimensions: "Dimensiones y superficie", location: "Ubicación" };
// Keep the original Postgres timestamp string: Date/ISO conversion loses microseconds.
export const installationEditSchema = z.object({
  id: z.uuid(),
  updated_at: z.iso.datetime({ offset: true }),
});
export const installationStatusSchema = installationEditSchema.extend({
  status: z.enum(["pending", "scheduled", "in_progress", "completed", "cancelled", "rescheduled"]),
  notes: z.string().trim().min(1).max(4000),
});
export const installationScheduleSchema = installationEditSchema.extend({
  scheduled: z.string().min(1),
  technician: z.union([z.uuid(), z.literal("")]),
  address: z.string().trim().min(3).max(240),
  commune: z.string().trim().min(2).max(60),
  notes: z.string().max(4000),
  duration: z.union([z.coerce.number().int().min(15).max(1440), z.literal("")]).default(""),
  building: z.string().trim().max(120).default(""),
  unit: z.string().trim().max(40).default(""),
  floor: z.string().trim().max(20).default(""),
  access_notes: z.string().trim().max(1000).default(""),
});
