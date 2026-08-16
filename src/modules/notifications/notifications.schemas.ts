import { z } from "zod";

export const listNotificationsQuerySchema = z.object({
  unreadOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const markNotificationsSchema = z
  .object({
    readAll: z.boolean().optional(),
    ids: z.array(z.string()).optional(),
  })
  .refine((value) => value.readAll === true || (value.ids && value.ids.length > 0), {
    message: "Provide readAll or ids",
  });

export const notificationPreferencesSchema = z.object({
  customerTwoAhead: z.boolean().optional(),
  customerYourTurn: z.boolean().optional(),
  customerDelay: z.boolean().optional(),
  customerFeedback: z.boolean().optional(),
  teamWaitAboveTarget: z.boolean().optional(),
  teamNoShows: z.boolean().optional(),
  teamDailySummary: z.boolean().optional(),
  teamStaffSignIn: z.boolean().optional(),
});
