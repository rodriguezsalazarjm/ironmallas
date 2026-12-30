import { z } from "zod";
import type { AgendaStatus } from "@/features/appointments/unified";
import type { AssessmentZone } from "@/lib/supabase/database.types";

const identity = { full_name: z.string().trim().min(2).max(120), email: z.email().max(120).transform(v => v.toLowerCase()) };
const password = z.string().min(12).max(128);
export const createInstallerSchema = z.object({ ...identity, password });
export const updateInstallerSchema = z.object({ ...identity, id: z.uuid(), email: z.union([identity.email, z.literal("")]) });
export const installerPasswordSchema = z.object({ id: z.uuid(), password });

/** Exactly what private.installer_jobs() returns: operational data only, never amounts, payments or email. */
export type InstallerJob = {
  id: string; scheduled_at: string; duration_minutes: number | null; status: AgendaStatus; service: string;
  address: string; commune: string; building: string | null; unit: string | null; floor: string | null; access_notes: string | null;
  notes: string | null; attendance_status: "pending" | "confirmed"; technical_data: Record<string, unknown>;
  name: string; phone: string | null; whatsapp: string | null;
  assessment: null | {
    zones: AssessmentZone[]; mesh_type: string | null; pillars_200: number; pillars_240: number;
    anchoring: string | null; wall_condition: string | null; access_difficulties: string | null;
    additional_materials: string | null; observations: string | null; recommendations: string | null;
  };
};
