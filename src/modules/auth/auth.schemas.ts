import { z } from "zod";

export const signupSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(6).max(30),
  businessName: z.string().trim().min(2).max(120),
  businessType: z.enum([
    "Clinic / diagnostics",
    "Salon / spa",
    "Service centre",
    "Restaurant",
    "Tuition centre",
    "Other",
  ]),
  email: z.string().trim().email(),
  password: z.string().min(8),
});

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
  rememberMe: z.boolean().optional(),
});

export const logoutSchema = z.object({
  refreshToken: z.string().optional(),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(8),
});

export { acceptInviteSchema } from "../staff/staff.schemas.js";
