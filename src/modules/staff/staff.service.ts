import bcrypt from "bcryptjs";
import { env } from "../../config/env.js";
import { prisma } from "../../db/prisma.js";
import { conflict, forbidden, notFound, unprocessable } from "../../lib/errors.js";
import { id } from "../../lib/ids.js";
import { parseJson, toJson } from "../../lib/json.js";
import { createRefreshToken, hashToken } from "../../lib/jwt.js";
import { staffSeatLimit } from "../../lib/plans.js";
import { startOfUtcDay } from "../../lib/time.js";
import * as authService from "../auth/auth.service.js";

function seatsFor(plan: string) {
  return staffSeatLimit(plan);
}

export async function listStaff(businessId: string) {
  const [business, users, queues, servedToday] = await Promise.all([
    prisma.business.findUniqueOrThrow({ where: { id: businessId } }),
    prisma.user.findMany({ where: { businessId }, orderBy: { createdAt: "asc" } }),
    prisma.queue.findMany({ where: { businessId }, select: { id: true, name: true } }),
    prisma.ticket.count({
      where: { queue: { businessId }, status: "served", updatedAt: { gte: startOfUtcDay() } },
    }),
  ]);

  const data = users.map((user) => {
    const queueIds = parseJson<string[]>(user.queueIds, []);
    const names =
      queueIds.length === 0
        ? "All queues"
        : queueIds.map((queueId) => queues.find((queue) => queue.id === queueId)?.name ?? queueId).join(", ");
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      queues: names,
      queueAssignments: queueIds.length === 0 ? ["All queues"] : queueIds,
      servedToday: 0,
    };
  });

  const onDutyNow = users.filter((u) => u.status === "Active").length;
  return {
    data,
    stats: {
      totalMembers: users.length,
      onDutyNow,
      servedToday,
      seatsRemaining: Math.max(0, seatsFor(business.plan) - users.length),
      busiestCounter: null,
    },
  };
}

export async function inviteStaff(
  businessId: string,
  input: { name: string; email: string; role: "Manager" | "Counter staff"; queueIds?: string[] },
) {
  const business = await prisma.business.findUniqueOrThrow({ where: { id: businessId } });
  const used = await prisma.user.count({ where: { businessId } });
  if (used >= seatsFor(business.plan)) {
    throw unprocessable("SEAT_LIMIT", "Staff seat limit reached for this plan");
  }
  const email = input.email.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw conflict("EMAIL_TAKEN", "This email is already on a team");

  const token = createRefreshToken();
  const passwordHash = await bcrypt.hash(createRefreshToken(), 10);
  const staff = await prisma.user.create({
    data: {
      id: id("s"),
      businessId,
      name: input.name,
      email,
      phone: "",
      passwordHash,
      role: input.role,
      status: "Invited",
      queueIds: toJson(input.queueIds ?? []),
      inviteTokenHash: hashToken(token),
    },
  });

  const acceptUrl = `${env.publicAppUrl}/accept-invite?token=${token}`;
  if (env.nodeEnv !== "production") {
    console.log(`[dev] Staff invite for ${email}: ${acceptUrl}`);
  }

  return {
    staff: {
      id: staff.id,
      name: staff.name,
      email: staff.email,
      role: staff.role,
      status: staff.status,
    },
    inviteSent: true,
    acceptUrl: env.nodeEnv !== "production" ? acceptUrl : undefined,
  };
}

export async function updateStaff(
  actor: { userId: string; role: string; businessId: string },
  staffId: string,
  input: { role?: string; queueIds?: string[]; status?: string },
) {
  const staff = await prisma.user.findFirst({ where: { id: staffId, businessId: actor.businessId } });
  if (!staff) throw notFound("Staff member not found");
  if (input.role && actor.role !== "Owner") throw forbidden("Only the owner can change roles");
  return prisma.user.update({
    where: { id: staffId },
    data: {
      role: input.role ?? staff.role,
      status: input.status ?? staff.status,
      queueIds: input.queueIds ? toJson(input.queueIds) : staff.queueIds,
    },
  });
}

export async function deleteStaff(actor: { userId: string; businessId: string }, staffId: string) {
  const staff = await prisma.user.findFirst({ where: { id: staffId, businessId: actor.businessId } });
  if (!staff) throw notFound("Staff member not found");
  if (staff.id === actor.userId) throw unprocessable("CANNOT_REMOVE_SELF", "You cannot remove yourself");
  const owners = await prisma.user.count({ where: { businessId: actor.businessId, role: "Owner" } });
  if (staff.role === "Owner" && owners <= 1) {
    throw unprocessable("LAST_OWNER", "Cannot remove the last owner");
  }
  await prisma.user.delete({ where: { id: staffId } });
}

export async function acceptInvite(input: { inviteToken: string; password: string; name?: string }) {
  const staff = await prisma.user.findFirst({
    where: { inviteTokenHash: hashToken(input.inviteToken), status: "Invited" },
  });
  if (!staff) throw notFound("Invite is invalid or expired");
  const passwordHash = await bcrypt.hash(input.password, 10);
  await prisma.user.update({
    where: { id: staff.id },
    data: {
      passwordHash,
      name: input.name ?? staff.name,
      status: "Active",
      inviteTokenHash: "",
    },
  });
  return authService.login({ email: staff.email, password: input.password });
}
