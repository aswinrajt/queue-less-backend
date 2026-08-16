import { prisma } from "../../db/prisma.js";
import { notFound } from "../../lib/errors.js";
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
