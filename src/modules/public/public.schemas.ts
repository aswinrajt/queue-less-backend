import { z } from "zod";

export const joinQueueSchema = z.object({
  name: z.string().trim().min(1).max(100),
  phone: z.string().trim().max(30).optional(),
  partySize: z.number().int().min(1).optional(),
  channel: z.enum(["QR scan", "Walk-in", "Web link", "Reception"]).optional(),
  businessSlug: z.string().trim().optional(),
});

export const publicQueueQuerySchema = z.object({
  businessSlug: z.string().optional(),
});
