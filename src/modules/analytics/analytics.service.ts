import { prisma } from "../../db/prisma.js";
import { startOfUtcDay } from "../../lib/time.js";

function rangeStart(range: "24h" | "7d" | "30d") {
  const now = new Date();
  if (range === "24h") return new Date(now.getTime() - 24 * 60 * 60 * 1000);
  if (range === "30d") return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
}

export async function getAnalytics(businessId: string, range: "24h" | "7d" | "30d" = "7d", queueId?: string) {
  const from = rangeStart(range);
  const queues = await prisma.queue.findMany({
    where: { businessId, ...(queueId ? { id: queueId } : {}) },
    include: { tickets: true },
  });
  const tickets = queues.flatMap((queue) => queue.tickets.filter((ticket) => ticket.joinedAt >= from));
  const served = tickets.filter((ticket) => ticket.status === "served");
  const avgWaitMinutes =
    served.length > 0
      ? Math.round(served.reduce((sum, ticket) => sum + ticket.waitedMinutes, 0) / served.length)
      : 0;

  const hourBuckets = new Map<string, { hour: string; joined: number; served: number }>();
  for (let hour = 0; hour < 24; hour += 1) {
    const label = `${String(hour).padStart(2, "0")}:00`;
    hourBuckets.set(label, { hour: label, joined: 0, served: 0 });
  }
  for (const ticket of tickets) {
    const label = `${String(ticket.joinedAt.getUTCHours()).padStart(2, "0")}:00`;
    const bucket = hourBuckets.get(label);
    if (bucket) {
      bucket.joined += 1;
      if (ticket.status === "served") bucket.served += 1;
    }
  }
  const hourly = [...hourBuckets.values()];
  const peak = hourly.reduce((best, row) => (row.joined > best.joined ? row : best), hourly[0] ?? { hour: "—", joined: 0, served: 0 });

  const dayBuckets = new Map<string, { total: number; count: number }>();
  for (const ticket of served) {
    const day = ticket.joinedAt.toISOString().slice(0, 10);
    const current = dayBuckets.get(day) ?? { total: 0, count: 0 };
    current.total += ticket.waitedMinutes;
    current.count += 1;
    dayBuckets.set(day, current);
  }
  const waitTrend = [...dayBuckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, value]) => ({ day, wait: value.count ? Math.round(value.total / value.count) : 0 }));

  const channelCounts = new Map<string, number>();
  for (const ticket of tickets) {
    channelCounts.set(ticket.channel, (channelCounts.get(ticket.channel) ?? 0) + 1);
  }
  const channelTotal = tickets.length || 1;
  const channels = [...channelCounts.entries()].map(([channel, count]) => ({
    channel,
    value: Math.round((count / channelTotal) * 100),
  }));
  const selfJoinShare = Math.round(
    (((channelCounts.get("Web link") ?? 0) + (channelCounts.get("QR scan") ?? 0)) / channelTotal) * 100,
  );

  const today = startOfUtcDay();
  return {
    overview: {
      served: served.length,
      avgWaitMinutes,
      peakHour: peak.hour,
      peakHourJoins: peak.joined,
      selfJoinShare,
    },
    hourly,
    waitTrend,
    channels,
    queues: queues.map((queue) => {
      const todayTickets = queue.tickets.filter((ticket) => ticket.joinedAt >= today);
      const servedToday = todayTickets.filter((ticket) => ticket.status === "served");
      const waiting = queue.tickets.filter((ticket) => ticket.status === "waiting").length;
      const closed = [...servedToday, ...todayTickets.filter((ticket) => ticket.status === "skipped")];
      return {
        id: queue.id,
        name: queue.name,
        servedToday: servedToday.length,
        waiting,
        avgWaitMinutes:
          closed.length > 0
            ? Math.round(closed.reduce((sum, ticket) => sum + ticket.waitedMinutes, 0) / closed.length)
            : 0,
      };
    }),
  };
}

export async function exportAnalyticsCsv(businessId: string, range: "24h" | "7d" | "30d" = "7d") {
  const data = await getAnalytics(businessId, range);
  const header = "queue,servedToday,waiting,avgWaitMinutes";
  const lines = data.queues.map((queue) =>
    [JSON.stringify(queue.name), queue.servedToday, queue.waiting, queue.avgWaitMinutes].join(","),
  );
  return [header, ...lines].join("\n");
}
