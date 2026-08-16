import { prisma } from "../../db/prisma.js";
import { notFound } from "../../lib/errors.js";
import { parseJson, toJson } from "../../lib/json.js";

function toCustomerDto(customer: {
  id: string;
  name: string;
  phone: string;
  visits: number;
  lastVisit: Date;
  noShows: number;
  avgWait: number;
  tags: string;
  notes: string;
}) {
  return {
    id: customer.id,
    name: customer.name,
    phone: customer.phone,
    visits: customer.visits,
    lastVisit: customer.lastVisit.toISOString(),
    noShows: customer.noShows,
    avgWait: customer.avgWait,
    tags: parseJson<string[]>(customer.tags, []),
    notes: customer.notes,
  };
}

export async function listCustomers(
  businessId: string,
  query: { search?: string; tab?: "all" | "regulars" | "risk"; page?: number; limit?: number },
) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const where = {
    businessId,
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: "insensitive" as const } },
            { phone: { contains: query.search } },
          ],
        }
      : {}),
    ...(query.tab === "regulars" ? { visits: { gte: 5 } } : {}),
    ...(query.tab === "risk" ? { noShows: { gte: 2 } } : {}),
  };

  const [total, rows] = await prisma.$transaction([
    prisma.customer.count({ where }),
    prisma.customer.findMany({
      where,
      orderBy: { lastVisit: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  return {
    data: rows.map(toCustomerDto),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function getCustomer(businessId: string, customerId: string) {
  const customer = await prisma.customer.findFirst({
    where: { id: customerId, businessId },
    include: {
      tickets: { include: { queue: true }, orderBy: { joinedAt: "desc" }, take: 10 },
    },
  });
  if (!customer) throw notFound("Customer not found");
  return {
    customer: toCustomerDto(customer),
    recentTickets: customer.tickets.map((t) => ({
      token: t.token,
      queueName: t.queue.name,
      status: t.status,
      date: t.joinedAt.toISOString().slice(0, 10),
    })),
  };
}

export async function updateCustomer(
  businessId: string,
  customerId: string,
  input: { tags?: string[]; notes?: string },
) {
  const existing = await prisma.customer.findFirst({ where: { id: customerId, businessId } });
  if (!existing) throw notFound("Customer not found");
  const updated = await prisma.customer.update({
    where: { id: customerId },
    data: {
      tags: input.tags ? toJson(input.tags) : existing.tags,
      notes: input.notes ?? existing.notes,
    },
  });
  return toCustomerDto(updated);
}

export async function exportCustomersCsv(businessId: string) {
  const rows = await prisma.customer.findMany({
    where: { businessId },
    orderBy: { lastVisit: "desc" },
  });
  const header = "name,phone,visits,noShows,avgWait,lastVisit,tags";
  const lines = rows.map((c) =>
    [
      JSON.stringify(c.name),
      JSON.stringify(c.phone),
      c.visits,
      c.noShows,
      c.avgWait,
      c.lastVisit.toISOString(),
      JSON.stringify(parseJson<string[]>(c.tags, []).join("|")),
    ].join(","),
  );
  return [header, ...lines].join("\n");
}
