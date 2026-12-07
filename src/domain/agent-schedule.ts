import { z } from "zod";
import { campusDateSchema, CAMPUS_KINDS } from "./campus";

export const scheduleProposalSchema = z.strictObject({
  id: z.uuid(),
  goalId: z.uuid(),
  goalUpdatedAt: z.string(),
  revision: z.number().int().nonnegative(),
  expires: z.number().int(),
  items: z
    .array(
      z.strictObject({
        eventId: z.uuid(),
        previousTitle: z.string().max(160).optional(),
        title: z.string().trim().min(1).max(160),
        kind: z.enum(CAMPUS_KINDS),
        start: campusDateSchema,
        end: campusDateSchema,
        quote: z.string().max(600),
        warning: z.string().max(200),
      }),
    )
    .min(1)
    .max(7),
});
export type ScheduleProposal = z.infer<typeof scheduleProposalSchema>;
export interface ScheduleCard {
  schedule: ScheduleProposal;
  signature: string;
}
