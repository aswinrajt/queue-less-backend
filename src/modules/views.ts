import type { Business, Queue, Ticket, User } from "@prisma/client";
import { parseJson } from "../lib/json.js";
import { minutesSince, startOfUtcDay } from "../lib/time.js";
import {
  DEFAULT_PUBLIC_PAGE,
  DEFAULT_QUEUE_SETTINGS,
  DEFAULT_WORKING_HOURS,
  type PublicPageSettings,
  type QueueSettings,
  type TicketStatus,
  type WorkingHour,
} from "../types/domain.js";

export function toUserDto(user: User) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

export function toBusinessDto(business: Business, extra = false) {
  const base = {
    id: business.id,
    name: business.name,
    slug: business.slug,
    plan: business.plan,
    timezone: business.timezone,
    phone: business.phone,
    address: business.address,
  };
  if (!extra) return base;
  return {
    ...base,
    businessType: business.businessType,
    createdAt: business.createdAt.toISOString(),
    publicPage: {
      publicUrl: `/q/${business.slug}`,
      ...parseJson(business.publicPage, DEFAULT_PUBLIC_PAGE),
    },
    workingHours: parseJson<WorkingHour[]>(business.workingHours, DEFAULT_WORKING_HOURS),
    smsIncluded: business.smsIncluded,
    smsUsed: business.smsUsed,
    stripeCustomerId: business.stripeCustomerId || null,
  };
}

export function queueSettingsOf(queue: Queue): QueueSettings {
  return { ...DEFAULT_QUEUE_SETTINGS, ...parseJson<Partial<QueueSettings>>(queue.settings, {}) };
}

export function publicPageOf(business: Business): PublicPageSettings {
  return { ...DEFAULT_PUBLIC_PAGE, ...parseJson<Partial<PublicPageSettings>>(business.publicPage, {}) };
}

export function toQueueDto(queue: Queue) {
  return {
    id: queue.id,
    businessId: queue.businessId,
    slug: queue.slug,
    name: queue.name,
    location: queue.location,
    description: queue.description,
    status: queue.status,
    avgServiceMinutes: queue.avgServiceMinutes,
    capacity: queue.capacity,
    tokenPrefix: queue.tokenPrefix,
    nextTokenNumber: queue.nextTokenNumber,
    openHours: queue.openHours,
    staffIds: parseJson<string[]>(queue.staffIds, []),
    settings: queueSettingsOf(queue),
    createdAt: queue.createdAt.toISOString(),
    updatedAt: queue.updatedAt.toISOString(),
  };
}

export function computeQueueStats(queue: Queue, tickets: Ticket[]) {
  const today = startOfUtcDay();
  const waiting = tickets.filter((t) => t.status === "waiting");
  const held = tickets.filter((t) => t.status === "held");
  const serving = tickets.find((t) => t.status === "serving");
  const issuedToday = tickets.filter((t) => t.joinedAt >= today);
  const servedToday = issuedToday.filter((t) => t.status === "served");
  const skippedToday = issuedToday.filter((t) => t.status === "skipped");
  const closedToday = [...servedToday, ...skippedToday];
  const avgWaitMinutes =
    closedToday.length > 0
      ? Math.round(closedToday.reduce((sum, t) => sum + t.waitedMinutes, 0) / closedToday.length)
      : waiting.length > 0
        ? Math.round(waiting.reduce((sum, t) => sum + liveWait(t), 0) / waiting.length)
        : 0;

  return {
    waiting: waiting.length,
    held: held.length,
    nowServing: serving?.token ?? "—",
    servedToday: servedToday.length,
    skippedToday: skippedToday.length,
    issuedToday: issuedToday.length,
    avgWaitMinutes,
    capacityLeft: Math.max(0, queue.capacity - issuedToday.length),
  };
}

export function toQueueView(queue: Queue, tickets: Ticket[]) {
  return {
    ...toQueueDto(queue),
    ...computeQueueStats(queue, tickets),
  };
}

export function liveWait(ticket: Ticket): number {
  if (ticket.status === "served" || ticket.status === "skipped") {
    return ticket.waitedMinutes;
  }
  return minutesSince(ticket.joinedAt);
}

export function waitingLine(tickets: Ticket[]): Ticket[] {
  return tickets
    .filter((t) => t.status === "waiting")
    .sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime());
}

export function toTicketView(ticket: Ticket, queue: Queue, waiting: Ticket[]) {
  const index = waiting.findIndex((t) => t.id === ticket.id);
  const peopleAhead = ticket.status === "waiting" ? Math.max(0, index) : 0;
  return {
    id: ticket.id,
    queueId: ticket.queueId,
    token: ticket.token,
    name: ticket.name,
    phone: ticket.phone,
    partySize: ticket.partySize,
    joinedAt: ticket.joinedAt.toISOString(),
    waitedMinutes: liveWait(ticket),
    serviceMinutes: ticket.serviceMinutes,
    status: ticket.status as TicketStatus,
    channel: ticket.channel,
    waitMinutes: liveWait(ticket),
    peopleAhead,
    estimatedWait: peopleAhead * queue.avgServiceMinutes,
  };
}
