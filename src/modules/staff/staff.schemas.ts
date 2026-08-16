import { z } from "zod";

export const inviteStaffSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email(),
  role: z.enum(["Manager", "Counter staff"]),
  queueIds: z.array(z.string()).optional(),
});

export const updateStaffSchema = z.object({
  role: z.enum(["Owner", "Manager", "Counter staff"]).optional(),
  queueIds: z.array(z.string()).optional(),
  status: z.enum(["Active", "Off duty"]).optional(),
});

export const acceptInviteSchema = z.object({
  inviteToken: z.string().min(1),
  password: z.string().min(8),
  name: z.string().trim().min(2).max(100).optional(),
});
