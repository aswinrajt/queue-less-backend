import { prisma } from "../../db/prisma.js";
import { id } from "../../lib/ids.js";
import { parseJson, toJson } from "../../lib/json.js";
import { DEFAULT_NOTIFICATION_PREFERENCES } from "../../types/domain.js";
import type { NotificationKind } from "../../types/domain.js";

export async function createNotification(
  businessId: string,
  title: string,
  body: string,
  kind: NotificationKind = "queue",
) {
  return prisma.notification.create({
    data: { id: id("n"), businessId, title, body, kind },
  });
}

function toDto(row: { id: string; title: string; body: string; kind: string; unread: boolean; createdAt: Date }) {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    kind: row.kind,
    unread: row.unread,
    time: row.createdAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listNotifications(
  businessId: string,
  query: { unreadOnly?: boolean; page?: number; limit?: number },
) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const where = {
    businessId,
    ...(query.unreadOnly ? { unread: true } : {}),
  };
  const [total, unreadCount, rows] = await prisma.$transaction([
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { businessId, unread: true } }),
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);
  return {
    data: rows.map(toDto),
    unreadCount,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function markNotifications(businessId: string, input: { readAll?: boolean; ids?: string[] }) {
  if (input.readAll) {
    await prisma.notification.updateMany({ where: { businessId, unread: true }, data: { unread: false } });
  } else if (input.ids?.length) {
    await prisma.notification.updateMany({
      where: { businessId, id: { in: input.ids } },
      data: { unread: false },
    });
  }
  const unreadCount = await prisma.notification.count({ where: { businessId, unread: true } });
  return { unreadCount };
}

export async function getPreferences(businessId: string) {
  const business = await prisma.business.findUniqueOrThrow({ where: { id: businessId } });
  return {
    ...DEFAULT_NOTIFICATION_PREFERENCES,
    ...parseJson<Partial<typeof DEFAULT_NOTIFICATION_PREFERENCES>>(business.notificationPreferences, {}),
  };
}

export async function putPreferences(
  businessId: string,
  input: Partial<typeof DEFAULT_NOTIFICATION_PREFERENCES>,
) {
  const current = await getPreferences(businessId);
  const next = { ...current, ...input };
  await prisma.business.update({
    where: { id: businessId },
    data: { notificationPreferences: toJson(next) },
  });
  return next;
}
