import { env } from "../../config/env.js";
import { prisma } from "../../db/prisma.js";
import { unprocessable } from "../../lib/errors.js";

async function stripeForm(path: string, params: Record<string, string>) {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.stripeSecretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(params),
  });
  const data = (await response.json()) as { id?: string; url?: string; error?: { message?: string } };
  if (!response.ok) {
    throw unprocessable("STRIPE_ERROR", data.error?.message ?? "Stripe request failed");
  }
  return data;
}

export async function createCheckout(businessId: string) {
  const business = await prisma.business.findUniqueOrThrow({ where: { id: businessId } });
  if (!env.stripeSecretKey || !env.stripePriceId) {
    await prisma.business.update({ where: { id: businessId }, data: { plan: "Growth" } });
    return { url: `${env.publicAppUrl}/dashboard/settings?upgraded=1`, mock: true };
  }

  let customerId = business.stripeCustomerId;
  if (!customerId) {
    const customer = await stripeForm("customers", {
      name: business.name,
      "metadata[businessId]": businessId,
    });
    customerId = customer.id ?? "";
    await prisma.business.update({ where: { id: businessId }, data: { stripeCustomerId: customerId } });
  }

  const session = await stripeForm("checkout/sessions", {
    mode: "subscription",
    customer: customerId,
    success_url: `${env.publicAppUrl}/dashboard/settings?billing=success`,
    cancel_url: `${env.publicAppUrl}/dashboard/settings?billing=cancel`,
    "line_items[0][price]": env.stripePriceId,
    "line_items[0][quantity]": "1",
    "metadata[businessId]": businessId,
  });
  return { url: session.url };
}

export async function createPortal(businessId: string) {
  const business = await prisma.business.findUniqueOrThrow({ where: { id: businessId } });
  if (!env.stripeSecretKey || !business.stripeCustomerId) {
    return { url: `${env.publicAppUrl}/dashboard/settings` };
  }
  const session = await stripeForm("billing_portal/sessions", {
    customer: business.stripeCustomerId,
    return_url: `${env.publicAppUrl}/dashboard/settings`,
  });
  return { url: session.url };
}

export async function applyCheckoutCompleted(businessId: string) {
  await prisma.business.update({ where: { id: businessId }, data: { plan: "Growth" } });
}

export async function getBilling(businessId: string) {
  const business = await prisma.business.findUniqueOrThrow({ where: { id: businessId } });
  return {
    plan: business.plan,
    smsIncluded: business.smsIncluded,
    smsUsed: business.smsUsed,
    stripeCustomerId: business.stripeCustomerId || null,
  };
}
