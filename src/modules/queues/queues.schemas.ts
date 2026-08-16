import { z } from "zod";

const queueSettingsSchema = z.object({
  smsTwoAhead: z.boolean().optional(),
  whatsappUpdates: z.boolean().optional(),
  allowSelfJoin: z.boolean().optional(),
  askPartySize: z.boolean().optional(),
  priorityTokens: z.boolean().optional(),
});

export const createQueueSchema = z.object({
  name: z.string().trim().min(1).max(120),
  location: z.string().trim().max(200).optional(),
  description: z.string().trim().max(1000).optional(),
  avgServiceMinutes: z.number().int().min(1),
  capacity: z.number().int().min(1),
  tokenPrefix: z.string().trim().max(3).optional(),
  openHours: z.string().trim().max(80).optional(),
  status: z.enum(["active", "paused", "closed"]).optional(),
  staffIds: z.array(z.string()).optional(),
  settings: queueSettingsSchema.optional(),
});

export const updateQueueSchema = createQueueSchema.partial();

export const listQueuesQuerySchema = z.object({
  status: z.enum(["active", "paused", "closed"]).optional(),
  search: z.string().optional(),
});
