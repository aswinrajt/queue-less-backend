import { prisma } from "../../db/prisma.js";
import { conflict, forbidden, notFound, unprocessable } from "../../lib/errors.js";
import { id } from "../../lib/ids.js";
import { parseJson, toJson } from "../../lib/json.js";
import { queueLimit } from "../../lib/plans.js";
import { uniqueSlug } from "../../lib/slug.js";
import { DEFAULT_QUEUE_SETTINGS } from "../../types/domain.js";
import type { QueueSettings, QueueStatus, StaffRole } from "../../types/domain.js";
import { createNotification } from "../notifications/notifications.service.js";
import { publish } from "../realtime/hub.js";
import { toQueueView } from "../views.js";

type Actor = { userId: string; businessId: string; role: StaffRole };

export async function assertQueueAccess(actor: Actor, queueId: string) {
  const queue = await prisma.queue.findFirst({
    where: { id: queueId, businessId: actor.businessId },
    include: { tickets: true },
  });
  if (!queue) throw notFound("Queue not found");

  if (actor.role === "Counter staff") {
    const user = await prisma.user.findUnique({ where: { id: actor.userId } });
    const userQueues = parseJson<string[]>(user?.queueIds ?? "[]", []);
    const assigned = parseJson<string[]>(queue.staffIds, []);
    if (userQueues.length > 0 && !userQueues.includes(queue.id) && !assigned.includes(actor.userId)) {
      throw forbidden("You are not assigned to this queue");
    }
  }
  return queue;
}

export async function listQueues(actor: Actor, query: { status?: QueueStatus; search?: string }) {
  const queues = await prisma.queue.findMany({
    where: {
      businessId: actor.businessId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search ? { name: { contains: query.search, mode: "insensitive" } } : {}),
    },
    include: { tickets: true },
    orderBy: { createdAt: "asc" },
  });

  let visible = queues;
  if (actor.role === "Counter staff") {
    const user = await prisma.user.findUnique({ where: { id: actor.userId } });
    const userQueues = parseJson<string[]>(user?.queueIds ?? "[]", []);
    if (userQueues.length > 0) {
      visible = queues.filter(
        (q) => userQueues.includes(q.id) || parseJson<string[]>(q.staffIds, []).includes(actor.userId),
      );
    }
  }
  return { data: visible.map((queue) => toQueueView(queue, queue.tickets)) };
}

export async function createQueue(
  actor: Actor,
  input: {
    name: string;
    location?: string;
    description?: string;
    avgServiceMinutes: number;
    capacity: number;
    tokenPrefix?: string;
    openHours?: string;
    status?: QueueStatus;
    staffIds?: string[];
    settings?: Partial<QueueSettings>;
  },
) {
  const business = await prisma.business.findUniqueOrThrow({ where: { id: actor.businessId } });
  const existingCount = await prisma.queue.count({ where: { businessId: actor.businessId } });
  if (existingCount >= queueLimit(business.plan)) {
    throw unprocessable("QUEUE_LIMIT", "Free plan allows 1 queue. Upgrade to add more.");
  }

  const duplicate = await prisma.queue.findFirst({
    where: { businessId: actor.businessId, name: { equals: input.name, mode: "insensitive" } },
  });
  if (duplicate) throw conflict("QUEUE_NAME_TAKEN", "A queue with that name already exists");

  const slug = await uniqueSlug(input.name, async (candidate) =>
    Boolean(await prisma.queue.findFirst({ where: { businessId: actor.businessId, slug: candidate } })),
  );

  const queue = await prisma.queue.create({
    data: {
      id: id("q"),
      businessId: actor.businessId,
      slug,
      name: input.name,
      location: input.location?.trim() || "Main counter",
      description: input.description?.trim() ?? "",
      status: input.status ?? "active",
      avgServiceMinutes: input.avgServiceMinutes,
      capacity: input.capacity,
      tokenPrefix: (input.tokenPrefix || input.name[0] || "Q").toUpperCase().slice(0, 3),
      nextTokenNumber: 1,
      openHours: input.openHours ?? "09:00 – 18:00",
      staffIds: toJson(input.staffIds ?? []),
      settings: toJson({ ...DEFAULT_QUEUE_SETTINGS, ...input.settings }),
    },
    include: { tickets: true },
  });

  await createNotification(
    actor.businessId,
    `${queue.name} created`,
    `Tokens start at ${queue.tokenPrefix}-001 · ${queue.avgServiceMinutes} min average service.`,
    "queue",
  );
  publish("business", actor.businessId, { type: "queue.status_changed", status: queue.status, queueId: queue.id });
  return toQueueView(queue, queue.tickets);
}

export async function getQueue(actor: Actor, queueId: string) {
  const queue = await assertQueueAccess(actor, queueId);
  return toQueueView(queue, queue.tickets);
}

export async function updateQueue(
  actor: Actor,
  queueId: string,
  input: {
    name?: string;
    location?: string;
    description?: string;
    avgServiceMinutes?: number;
    capacity?: number;
    tokenPrefix?: string;
    openHours?: string;
    status?: QueueStatus;
    staffIds?: string[];
    settings?: Partial<QueueSettings>;
  },
) {
  const queue = await assertQueueAccess(actor, queueId);

  if (input.name && input.name !== queue.name) {
    const duplicate = await prisma.queue.findFirst({
      where: {
        businessId: actor.businessId,
        name: { equals: input.name, mode: "insensitive" },
        NOT: { id: queueId },
      },
    });
    if (duplicate) throw conflict("QUEUE_NAME_TAKEN", "A queue with that name already exists");
  }

  const slug = input.name
    ? await uniqueSlug(input.name, async (candidate) =>
        Boolean(
          await prisma.queue.findFirst({
            where: { businessId: actor.businessId, slug: candidate, NOT: { id: queueId } },
          }),
        ),
      )
    : queue.slug;

  const updated = await prisma.queue.update({
    where: { id: queueId },
    data: {
      name: input.name ?? queue.name,
      slug,
      location: input.location ?? queue.location,
      description: input.description ?? queue.description,
      avgServiceMinutes: input.avgServiceMinutes ?? queue.avgServiceMinutes,
      capacity: input.capacity ?? queue.capacity,
      tokenPrefix: input.tokenPrefix ? input.tokenPrefix.toUpperCase().slice(0, 3) : queue.tokenPrefix,
      openHours: input.openHours ?? queue.openHours,
      status: input.status ?? queue.status,
      staffIds: input.staffIds ? toJson(input.staffIds) : queue.staffIds,
      settings: input.settings
        ? toJson({
            ...DEFAULT_QUEUE_SETTINGS,
            ...parseJson<Partial<QueueSettings>>(queue.settings, {}),
            ...input.settings,
          })
        : queue.settings,
    },
    include: { tickets: true },
  });
  if (input.status && input.status !== queue.status) {
    publish("queue", queueId, { type: "queue.status_changed", status: updated.status });
    publish("business", actor.businessId, { type: "queue.status_changed", status: updated.status, queueId });
  }
  return toQueueView(updated, updated.tickets);
}

export async function deleteQueue(actor: Actor, queueId: string) {
  const queue = await assertQueueAccess(actor, queueId);
  await prisma.queue.delete({ where: { id: queue.id } });
  await createNotification(actor.businessId, `${queue.name} deleted`, "The queue and its tickets were removed.", "queue");
  publish("queue", queueId, { type: "ticket.removed", queueId });
}
