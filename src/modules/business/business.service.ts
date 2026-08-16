import { prisma } from "../../db/prisma.js";
import { forbidden, notFound, unprocessable } from "../../lib/errors.js";
import { publish } from "../realtime/hub.js";
import { parseJson, toJson } from "../../lib/json.js";
import { DEFAULT_PUBLIC_PAGE, DEFAULT_WORKING_HOURS } from "../../types/domain.js";
import type { PublicPageSettings, WorkingHour } from "../../types/domain.js";
import { publicPageOf, toBusinessDto } from "../views.js";

export async function getBusiness(businessId: string) {
  const business = await prisma.business.findUnique({ where: { id: businessId } });
  if (!business) throw notFound("Business not found");
  return toBusinessDto(business, true);
}

export async function updateBusiness(
  businessId: string,
  input: {
    name?: string;
    phone?: string;
    address?: string;
    timezone?: string;
    publicPage?: Partial<PublicPageSettings>;
    workingHours?: WorkingHour[];
  },
) {
  const business = await prisma.business.findUnique({ where: { id: businessId } });
  if (!business) throw notFound("Business not found");

  const publicPage = input.publicPage
    ? { ...publicPageOf(business), ...input.publicPage }
    : parseJson(business.publicPage, DEFAULT_PUBLIC_PAGE);
  const workingHours = input.workingHours ?? parseJson(business.workingHours, DEFAULT_WORKING_HOURS);

  const updated = await prisma.business.update({
    where: { id: businessId },
    data: {
      name: input.name ?? business.name,
      phone: input.phone ?? business.phone,
      address: input.address ?? business.address,
      timezone: input.timezone ?? business.timezone,
      publicPage: toJson(publicPage),
      workingHours: toJson(workingHours),
    },
  });
  return toBusinessDto(updated, true);
}

export async function closeAllQueues(businessId: string) {
  await prisma.queue.updateMany({ where: { businessId }, data: { status: "closed" } });
  const queues = await prisma.queue.findMany({ where: { businessId } });
  for (const queue of queues) {
    publish("queue", queue.id, { type: "queue.status_changed", status: "closed" });
  }
  publish("business", businessId, { type: "queue.status_changed", status: "closed" });
  return { closed: queues.length };
}

export async function deleteBusiness(actor: { userId: string; role: string; businessId: string }, confirmName: string) {
  if (actor.role !== "Owner") throw forbidden("Only the owner can delete this business");
  const business = await prisma.business.findUnique({ where: { id: actor.businessId } });
  if (!business) throw notFound("Business not found");
  if (business.name.trim().toLowerCase() !== confirmName.trim().toLowerCase()) {
    throw unprocessable("NAME_MISMATCH", "Business name does not match");
  }
  await prisma.business.delete({ where: { id: business.id } });
}
