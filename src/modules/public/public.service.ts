import { prisma } from "../../db/prisma.js";
import { notFound, unprocessable } from "../../lib/errors.js";
import { issueTicket } from "../tickets/tickets.service.js";
import { computeQueueStats, publicPageOf, toTicketView, waitingLine } from "../views.js";

async function findPublicQueue(slug: string, businessSlug?: string) {
  const queue = await prisma.queue.findFirst({
    where: {
      slug,
      ...(businessSlug ? { business: { slug: businessSlug } } : {}),
    },
    include: { tickets: true, business: true },
    orderBy: { createdAt: "desc" },
  });
  if (!queue) throw notFound("Queue not found");
  return queue;
}

export async function getPublicQueue(slug: string, businessSlug?: string) {
  const queue = await findPublicQueue(slug, businessSlug);
  const stats = computeQueueStats(queue, queue.tickets);
  const line = waitingLine(queue.tickets);
  const showNames = publicPageOf(queue.business).showCustomerNames;

  return {
    queue: {
      id: queue.id,
      slug: queue.slug,
      name: queue.name,
      location: queue.location,
      description: queue.description,
      status: queue.status,
      openHours: queue.openHours,
      avgServiceMinutes: queue.avgServiceMinutes,
      nowServing: stats.nowServing,
      waitingCount: stats.waiting,
      estimatedWaitMinutes: stats.waiting * queue.avgServiceMinutes,
      capacityLeft: stats.capacityLeft,
      canJoin: queue.status === "active" && stats.capacityLeft > 0,
    },
    business: {
      name: queue.business.name,
      slug: queue.business.slug,
      address: queue.business.address,
    },
    upcoming: line.slice(0, 4).map((ticket, index) => ({
      token: ticket.token,
      position: index + 1,
      waitMinutes: (index + 1) * queue.avgServiceMinutes,
      ...(showNames ? { name: ticket.name } : {}),
    })),
  };
}

export async function joinPublicQueue(
  slug: string,
  input: {
    name: string;
    phone?: string;
    partySize?: number;
    channel?: "QR scan" | "Walk-in" | "Web link" | "Reception";
    businessSlug?: string;
  },
) {
  const queue = await findPublicQueue(slug, input.businessSlug);
  const ticket = await issueTicket(queue, {
    name: input.name,
    phone: input.phone,
    partySize: input.partySize,
    channel: input.channel ?? "Web link",
  });
  return { ticket, trackingUrl: `/token/${ticket.token}` };
}

export async function getPublicToken(token: string) {
  const ticket = await prisma.ticket.findFirst({
    where: { token },
    include: { queue: { include: { tickets: true, business: true } } },
    orderBy: { joinedAt: "desc" },
  });
  if (!ticket) throw notFound("Token not found");
  const stats = computeQueueStats(ticket.queue, ticket.queue.tickets);
  const view = toTicketView(ticket, ticket.queue, waitingLine(ticket.queue.tickets));
  return {
    ticket: view,
    queue: {
      name: ticket.queue.name,
      slug: ticket.queue.slug,
      location: ticket.queue.location,
      nowServing: stats.nowServing,
      status: ticket.queue.status,
    },
    business: {
      name: ticket.queue.business.name,
      address: ticket.queue.business.address,
    },
    alerts: {
      gettingClose: ticket.status === "waiting" && view.peopleAhead <= 2,
      isYourTurn: ticket.status === "serving",
    },
  };
}

export async function leavePublicToken(token: string) {
  const ticket = await prisma.ticket.findFirst({
    where: { token },
    orderBy: { joinedAt: "desc" },
  });
  if (!ticket) throw notFound("Token not found");
  if (ticket.status !== "waiting" && ticket.status !== "held") {
    throw unprocessable("INVALID_STATE", "Only waiting or held tickets can leave the queue");
  }
  await prisma.ticket.delete({ where: { id: ticket.id } });
  const { publish } = await import("../realtime/hub.js");
  publish("queue", ticket.queueId, { type: "ticket.removed", ticketId: ticket.id });
  publish("token", ticket.token, { type: "ticket.removed", ticketId: ticket.id });
}
