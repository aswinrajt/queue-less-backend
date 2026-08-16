import type { Queue, Ticket } from "@prisma/client";
import { prisma } from "../../db/prisma.js";
import { badRequest, notFound, unprocessable } from "../../lib/errors.js";
import { id } from "../../lib/ids.js";
import { formatToken, minutesSince, startOfUtcDay } from "../../lib/time.js";
import type { JoinChannel, StaffRole } from "../../types/domain.js";
import { notifyTicketEvent } from "../messaging/sms.js";
import { createNotification } from "../notifications/notifications.service.js";
import { assertQueueAccess } from "../queues/queues.service.js";
import { publish } from "../realtime/hub.js";
import { queueSettingsOf, toTicketView, waitingLine } from "../views.js";

type Actor = { userId: string; businessId: string; role: StaffRole };

function viewsFor(queue: Queue, tickets: Ticket[]) {
  const line = waitingLine(tickets);
  return { line, view: (ticket: Ticket) => toTicketView(ticket, queue, line) };
}

async function upsertCustomer(businessId: string, name: string, phone?: string) {
  if (!phone) return null;
  const existing = await prisma.customer.findFirst({ where: { businessId, phone } });
  if (existing) {
    return prisma.customer.update({
      where: { id: existing.id },
      data: { name, lastVisit: new Date(), visits: { increment: 1 } },
    });
  }
  return prisma.customer.create({
    data: { id: id("c"), businessId, name, phone, visits: 1, lastVisit: new Date() },
  });
}

export async function listTickets(actor: Actor, queueId: string, status?: string) {
  const queue = await assertQueueAccess(actor, queueId);
  const { view } = viewsFor(queue, queue.tickets);
  const statuses = status ? status.split(",").map((s) => s.trim()) : null;
  const waiting = waitingLine(queue.tickets).map(view);
  const serving = queue.tickets.find((t) => t.status === "serving");
  const held = queue.tickets
    .filter((t) => t.status === "held")
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .map(view);
  const closed = queue.tickets
    .filter((t) => t.status === "served" || t.status === "skipped")
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(0, 50)
    .map(view);

  if (statuses) {
    return {
      waiting: statuses.includes("waiting") ? waiting : [],
      serving: statuses.includes("serving") ? (serving ? view(serving) : null) : null,
      held: statuses.includes("held") ? held : [],
      closed: statuses.some((s) => s === "served" || s === "skipped") ? closed : [],
    };
  }
  return { waiting, serving: serving ? view(serving) : null, held, closed };
}

async function closeServing(queueId: string, status: "served" | "skipped" | "held") {
  const current = await prisma.ticket.findFirst({ where: { queueId, status: "serving" } });
  if (!current) return null;
  return prisma.ticket.update({
    where: { id: current.id },
    data: {
      status,
      waitedMinutes: minutesSince(current.joinedAt),
      serviceMinutes: status === "served" ? Math.max(1, minutesSince(current.updatedAt) || 1) : current.serviceMinutes,
    },
  });
}

export async function performAction(
  actor: Actor,
  queueId: string,
  input: { action: "call-next" | "complete" | "skip" | "hold" | "return-to-line"; ticketId?: string },
) {
  const queue = await assertQueueAccess(actor, queueId);

  if (input.action === "call-next") {
    const next = waitingLine(queue.tickets)[0];
    if (!next) throw unprocessable("NOBODY_WAITING", "Nobody is waiting in this queue");
    const closed = await closeServing(queueId, "served");
    const called = await prisma.ticket.update({ where: { id: next.id }, data: { status: "serving" } });
    const fresh = await prisma.queue.findUniqueOrThrow({ where: { id: queueId }, include: { tickets: true } });
    const { view, line } = viewsFor(fresh, fresh.tickets);
    const settings = queueSettingsOf(fresh);
    await createNotification(actor.businessId, `Now serving ${called.token}`, `${called.name} was called at ${fresh.name}.`, "queue");
    await notifyTicketEvent(actor.businessId, called.phone, "TURN", {
      token: called.token,
      queueName: fresh.name,
      location: fresh.location,
    });
    const twoAhead = line[2];
    if (twoAhead && settings.smsTwoAhead) {
      await notifyTicketEvent(actor.businessId, twoAhead.phone, "TWO_AHEAD", {
        token: twoAhead.token,
        queueName: fresh.name,
      });
    }
    publish("queue", queueId, { type: "ticket.updated", ticketId: called.id });
    publish("token", called.token, { type: "ticket.updated", ticketId: called.id });
    if (closed) publish("token", closed.token, { type: "ticket.updated", ticketId: closed.id });
    publish("business", actor.businessId, { type: "ticket.updated", queueId });
    return { called: view(called), closed: closed ? view(closed) : null };
  }

  if (input.action === "complete" || input.action === "skip" || input.action === "hold") {
    const status = input.action === "complete" ? "served" : input.action === "skip" ? "skipped" : "held";
    const closed = await closeServing(queueId, status);
    if (!closed) throw unprocessable("NOBODY_SERVING", "No one is currently being served");
    if (status === "skipped" && closed.customerId) {
      await prisma.customer.update({ where: { id: closed.customerId }, data: { noShows: { increment: 1 } } });
      await createNotification(actor.businessId, `${closed.token} skipped`, `${closed.name} was marked as a no-show.`, "customer");
    }
    const fresh = await prisma.queue.findUniqueOrThrow({ where: { id: queueId }, include: { tickets: true } });
    publish("queue", queueId, { type: "ticket.updated", ticketId: closed.id });
    publish("token", closed.token, { type: "ticket.updated", ticketId: closed.id });
    publish("business", actor.businessId, { type: "ticket.updated", queueId });
    return viewsFor(fresh, fresh.tickets).view(closed);
  }

  if (!input.ticketId) throw badRequest("ticketId is required for return-to-line");
  const ticket = queue.tickets.find((t) => t.id === input.ticketId);
  if (!ticket) throw notFound("Ticket not found");
  if (ticket.status !== "held") throw unprocessable("INVALID_STATE", "Only held tickets can return to the line");

  const updated = await prisma.ticket.update({
    where: { id: ticket.id },
    data: { status: "waiting", joinedAt: new Date() },
  });
  const fresh = await prisma.queue.findUniqueOrThrow({ where: { id: queueId }, include: { tickets: true } });
  return viewsFor(fresh, fresh.tickets).view(updated);
}

export async function issueTicket(
  queue: Queue & { tickets: Ticket[] },
  input: { name: string; phone?: string; partySize?: number; channel?: JoinChannel },
) {
  if (queue.status === "paused") {
    throw unprocessable("QUEUE_PAUSED", "This queue is paused and is not taking new tokens");
  }
  if (queue.status === "closed") {
    throw unprocessable("QUEUE_CLOSED", "This queue is closed");
  }

  const issuedToday = queue.tickets.filter((t) => t.joinedAt >= startOfUtcDay()).length;
  if (issuedToday >= queue.capacity) {
    throw unprocessable("QUEUE_CAPACITY_FULL", "Today's token limit for this queue is full");
  }

  const customer = await upsertCustomer(queue.businessId, input.name, input.phone);

  const ticket = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Queue" WHERE id = ${queue.id} FOR UPDATE`;
    const locked = await tx.queue.findUniqueOrThrow({ where: { id: queue.id } });
    const created = await tx.ticket.create({
      data: {
        id: id("t"),
        queueId: queue.id,
        customerId: customer?.id,
        token: formatToken(locked.tokenPrefix, locked.nextTokenNumber),
        name: input.name.trim(),
        phone: input.phone?.trim() ?? "",
        partySize: input.partySize ?? 1,
        channel: input.channel ?? "Web link",
        status: "waiting",
      },
    });
    await tx.queue.update({ where: { id: queue.id }, data: { nextTokenNumber: { increment: 1 } } });
    return created;
  });

  const fresh = await prisma.queue.findUniqueOrThrow({ where: { id: queue.id }, include: { tickets: true } });
  const settings = queueSettingsOf(fresh);
  if (input.phone) {
    await notifyTicketEvent(queue.businessId, input.phone, "JOIN", {
      token: ticket.token,
      queueName: fresh.name,
    });
  }
  const line = waitingLine(fresh.tickets);
  const twoAhead = line[2];
  if (twoAhead && settings.smsTwoAhead) {
    await notifyTicketEvent(queue.businessId, twoAhead.phone, "TWO_AHEAD", {
      token: twoAhead.token,
      queueName: fresh.name,
    });
  }
  publish("queue", queue.id, { type: "ticket.created", ticketId: ticket.id });
  publish("token", ticket.token, { type: "ticket.created", ticketId: ticket.id });
  publish("business", queue.businessId, { type: "ticket.created", queueId: queue.id });
  return viewsFor(fresh, fresh.tickets).view(ticket);
}

export async function walkIn(
  actor: Actor,
  queueId: string,
  input: { name: string; phone?: string; partySize?: number },
) {
  const queue = await assertQueueAccess(actor, queueId);
  return issueTicket(queue, { ...input, channel: "Reception" });
}

export async function getTicket(actor: Actor, ticketId: string) {
  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    include: { queue: { include: { tickets: true } } },
  });
  if (!ticket || ticket.queue.businessId !== actor.businessId) throw notFound("Ticket not found");
  return viewsFor(ticket.queue, ticket.queue.tickets).view(ticket);
}
