import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import type { StaffRole } from "../types/domain.js";

export type AccessPayload = {
  sub: string;
  businessId: string;
  role: StaffRole;
};

export function signAccessToken(payload: AccessPayload): string {
  return jwt.sign(payload, env.jwtAccessSecret, { expiresIn: env.accessTokenTtl });
}

export function verifyAccessToken(token: string): AccessPayload {
  return jwt.verify(token, env.jwtAccessSecret) as AccessPayload;
}

export function createRefreshToken(): string {
  return randomBytes(48).toString("hex");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function refreshTtlDays(rememberMe?: boolean): number {
  return rememberMe ? env.refreshTokenTtlDaysRemember : env.refreshTokenTtlDays;
}
