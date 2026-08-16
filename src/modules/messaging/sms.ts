import { env } from "../../config/env.js";
import { prisma } from "../../db/prisma.js";
import { notFound, unprocessable } from "../../lib/errors.js";

export async function sendSms(phone: string, body: string, businessId?: string) {
  if (businessId) {
    const business = await prisma.business.findUnique({ where: { id: businessId } });
    if (business && business.smsUsed >= business.smsIncluded) {
      throw unprocessable("SMS_CREDITS_EMPTY", "No SMS credits remaining");
    }
    if (business) {
      await prisma.business.update({
        where: { id: businessId },
        data: { smsUsed: { increment: 1 } },
      });
    }
  }

  if (!env.twilioAccountSid || !env.twilioAuthToken || !env.twilioFromNumber) {
    console.log(`[dev] SMS to ${phone}: ${body}`);
    return { messageId: `dev_${Date.now()}`, creditsUsed: 1, delivered: false };
  }

  const auth = Buffer.from(`${env.twilioAccountSid}:${env.twilioAuthToken}`).toString("base64");
  const response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${env.twilioAccountSid}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        To: phone,
        From: env.twilioFromNumber,
        Body: body,
      }),
    },
  );
  const data = (await response.json()) as { sid?: string; message?: string };
  if (!response.ok) {
    console.error("[sms] Twilio error", data);
    return { messageId: null, creditsUsed: 1, delivered: false };
  }
  return { messageId: data.sid ?? "sent", creditsUsed: 1, delivered: true };
}

export async function notifyTicketEvent(
  businessId: string,
  phone: string | undefined,
  template: "JOIN" | "TWO_AHEAD" | "TURN",
  vars: { token: string; queueName: string; location?: string },
) {
  if (!phone) return;
  const messages = {
    JOIN: `QueueLess: token ${vars.token} reserved for ${vars.queueName}. Track your place from your link.`,
    TWO_AHEAD: `QueueLess: you're 2 away. Token ${vars.token} · ${vars.queueName}.`,
    TURN: `QueueLess: it's your turn. Token ${vars.token} — please go to ${vars.location ?? vars.queueName}.`,
  };
  try {
    await sendSms(phone, messages[template], businessId);
  } catch (error) {
    console.error("[sms] notify failed", error);
  }
}

export async function sendQueueLink(businessId: string, customerId: string, queueId?: string) {
  const customer = await prisma.customer.findFirst({ where: { id: customerId, businessId } });
  if (!customer) throw notFound("Customer not found");
  const queue = queueId
    ? await prisma.queue.findFirst({ where: { id: queueId, businessId } })
    : await prisma.queue.findFirst({ where: { businessId, status: "active" } });
  if (!queue) throw unprocessable("NO_ACTIVE_QUEUE", "No active queue to share");
  const url = `${env.publicAppUrl}/q/${queue.slug}`;
  await sendSms(customer.phone, `Join the ${queue.name} queue: ${url}`, businessId);
  return { message: "SMS queued" };
}

export async function sendWhatsApp(phone: string, body: string) {
  if (!env.twilioAccountSid) {
    console.log(`[dev] WhatsApp to ${phone}: ${body}`);
    return { messageId: `dev_wa_${Date.now()}` };
  }
  return sendSms(`whatsapp:${phone}`, body);
}
