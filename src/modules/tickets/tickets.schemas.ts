import { z } from "zod";

export const ticketActionSchema = z.object({
  action: z.enum(["call-next", "complete", "skip", "hold", "return-to-line"]),
  ticketId: z.string().optional(),
});

export const walkInSchema = z.object({
  name: z.string().trim().min(1).max(100),
  phone: z.string().trim().max(30).optional(),
  partySize: z.number().int().min(1).optional(),
});
