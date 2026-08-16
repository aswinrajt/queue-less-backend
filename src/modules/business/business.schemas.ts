import { z } from "zod";

export const updateBusinessSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(500).optional(),
  timezone: z.string().trim().min(1).optional(),
  publicPage: z
    .object({
      welcomeMessage: z.string().optional(),
      showEstimatedWait: z.boolean().optional(),
      showWaitingCount: z.boolean().optional(),
      showCustomerNames: z.boolean().optional(),
    })
    .optional(),
  workingHours: z
    .array(
      z.object({
        day: z.string(),
        open: z.string(),
        close: z.string(),
        isOpen: z.boolean(),
      }),
    )
    .length(7)
    .optional(),
});

export const deleteBusinessSchema = z.object({
  confirmName: z.string().trim().min(1),
});
