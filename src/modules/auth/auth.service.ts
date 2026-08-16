import bcrypt from "bcryptjs";
import { env } from "../../config/env.js";
import { prisma } from "../../db/prisma.js";
import { conflict, notFound, unauthorized } from "../../lib/errors.js";
import { id } from "../../lib/ids.js";
import { toJson } from "../../lib/json.js";
import { createRefreshToken, hashToken, refreshTtlDays, signAccessToken } from "../../lib/jwt.js";
import { uniqueSlug } from "../../lib/slug.js";
import { DEFAULT_PUBLIC_PAGE, DEFAULT_WORKING_HOURS, permissionsFor } from "../../types/domain.js";
import type { StaffRole } from "../../types/domain.js";
import { toBusinessDto, toUserDto } from "../views.js";

async function issueTokens(user: { id: string; businessId: string; role: string }, rememberMe?: boolean) {
  const accessToken = signAccessToken({
    sub: user.id,
    businessId: user.businessId,
    role: user.role as StaffRole,
  });
  const refreshToken = createRefreshToken();
  const days = refreshTtlDays(rememberMe);
  await prisma.refreshToken.create({
    data: {
      id: id("rt"),
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
    },
  });
  return { accessToken, refreshToken, expiresIn: env.accessTokenTtl };
}

async function sessionPayload(userId: string, rememberMe?: boolean) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { business: true },
  });
  if (!user) throw notFound("User not found");
  return {
    user: toUserDto(user),
    business: toBusinessDto(user.business),
    tokens: await issueTokens(user, rememberMe),
  };
}

export async function signup(input: {
  name: string;
  phone: string;
  businessName: string;
  businessType: string;
  email: string;
  password: string;
}) {
  const email = input.email.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw conflict("EMAIL_TAKEN", "An account with this email already exists");

  const slug = await uniqueSlug(input.businessName, async (candidate) =>
    Boolean(await prisma.business.findUnique({ where: { slug: candidate } })),
  );

  const businessId = id("biz");
  const userId = id("u");
  const passwordHash = await bcrypt.hash(input.password, 10);

  await prisma.$transaction([
    prisma.business.create({
      data: {
        id: businessId,
        name: input.businessName,
        slug,
        phone: input.phone,
        businessType: input.businessType,
        publicPage: toJson(DEFAULT_PUBLIC_PAGE),
        workingHours: toJson(DEFAULT_WORKING_HOURS),
      },
    }),
    prisma.user.create({
      data: {
        id: userId,
        businessId,
        name: input.name,
        email,
        phone: input.phone,
        passwordHash,
        role: "Owner",
        status: "Active",
      },
    }),
  ]);

  return sessionPayload(userId);
}

export async function login(input: { email: string; password: string; rememberMe?: boolean }) {
  const user = await prisma.user.findUnique({
    where: { email: input.email.toLowerCase() },
    include: { business: true },
  });
  if (!user) throw unauthorized("Invalid email or password");
  if (user.status === "Invited") throw unauthorized("Accept your invite before signing in");
  const ok = await bcrypt.compare(input.password, user.passwordHash);
  if (!ok) throw unauthorized("Invalid email or password");
  return {
    user: toUserDto(user),
    business: toBusinessDto(user.business),
    tokens: await issueTokens(user, input.rememberMe),
  };
}

export async function me(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { business: true },
  });
  if (!user) throw notFound("User not found");
  return {
    user: toUserDto(user),
    business: toBusinessDto(user.business),
    permissions: permissionsFor(user.role as StaffRole),
  };
}

export async function logout(refreshToken?: string) {
  if (!refreshToken) return;
  await prisma.refreshToken.deleteMany({ where: { tokenHash: hashToken(refreshToken) } });
}

export async function refresh(refreshToken: string) {
  const record = await prisma.refreshToken.findFirst({
    where: { tokenHash: hashToken(refreshToken) },
    include: { user: true },
  });
  if (!record || record.expiresAt < new Date()) {
    throw unauthorized("Invalid or expired refresh token");
  }
  await prisma.refreshToken.delete({ where: { id: record.id } });
  const tokens = await issueTokens(record.user);
  return { accessToken: tokens.accessToken, expiresIn: tokens.expiresIn, refreshToken: tokens.refreshToken };
}

export async function forgotPassword(email: string) {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user) return { message: "If an account exists, a reset link is on its way." };

  await prisma.passwordResetToken.deleteMany({ where: { userId: user.id } });
  const token = createRefreshToken();
  await prisma.passwordResetToken.create({
    data: {
      id: id("pw"),
      userId: user.id,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    },
  });
  const resetUrl = `${env.publicAppUrl}/reset-password?token=${token}`;
  if (env.nodeEnv !== "production") {
    console.log(`[dev] Password reset for ${user.email}: ${resetUrl}`);
  }
  return { message: "If an account exists, a reset link is on its way.", resetUrl: env.nodeEnv !== "production" ? resetUrl : undefined };
}

export async function resetPassword(token: string, password: string) {
  const record = await prisma.passwordResetToken.findFirst({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!record || record.expiresAt < new Date()) {
    throw unauthorized("Invalid or expired reset link");
  }
  const passwordHash = await bcrypt.hash(password, 10);
  await prisma.$transaction([
    prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
    prisma.passwordResetToken.deleteMany({ where: { userId: record.userId } }),
    prisma.refreshToken.deleteMany({ where: { userId: record.userId } }),
  ]);
  return { message: "Password updated. You can sign in now." };
}
