import { z } from "zod";

export const listCustomersQuerySchema = z.object({
  search: z.string().optional(),
  tab: z.enum(["all", "regulars", "risk"]).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const updateCustomerSchema = z.object({
  tags: z.array(z.string()).optional(),
  notes: z.string().max(2000).optional(),
});
