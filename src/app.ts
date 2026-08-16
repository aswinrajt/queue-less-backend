import "express-async-errors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { env } from "./config/env.js";
import { prisma } from "./db/prisma.js";
import { log } from "./lib/log.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { analyticsRouter } from "./modules/analytics/analytics.routes.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { billingRouter } from "./modules/billing/billing.routes.js";
import { applyCheckoutCompleted } from "./modules/billing/billing.service.js";
import { businessRouter } from "./modules/business/business.routes.js";
import { customersRouter } from "./modules/customers/customers.routes.js";
import { notificationsRouter } from "./modules/notifications/notifications.routes.js";
import { publicRouter } from "./modules/public/public.routes.js";
import { queuesRouter } from "./modules/queues/queues.routes.js";
import { staffRouter } from "./modules/staff/staff.routes.js";
import { ticketsRouter } from "./modules/tickets/tickets.routes.js";

function isAllowedOrigin(origin: string | undefined) {
  if (!origin) return false;
  if (env.nodeEnv === "production") {
    return env.corsOrigin.includes(origin);
  }
  return (
    origin.startsWith("http://localhost:") ||
    origin.startsWith("http://127.0.0.1:") ||
    origin.startsWith("http://192.168.") ||
    env.corsOrigin.includes(origin)
  );
}

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many auth attempts", details: {} } },
});

export function createApp() {
  const app = express();

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (isAllowedOrigin(origin) && origin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS");
      res.setHeader("Vary", "Origin");
    }

    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    }),
  );
  app.use(express.json());

  app.get("/health", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ ok: true, service: "queue-less-api", database: "connected" });
    } catch (error) {
      log("error", "health check failed", { error: error instanceof Error ? error.message : "ping failed" });
      res.status(503).json({
        ok: false,
        service: "queue-less-api",
        database: "disconnected",
      });
    }
  });

  app.post("/api/v1/billing/webhook", async (req, res) => {
    const event = req.body as { type?: string; data?: { object?: { metadata?: { businessId?: string } } } };
    if (event.type === "checkout.session.completed" && event.data?.object?.metadata?.businessId) {
      await applyCheckoutCompleted(event.data.object.metadata.businessId);
    }
    res.json({ received: true });
  });

  app.use("/api/v1/auth", authLimiter, authRouter);
  app.use("/api/v1/business", businessRouter);
  app.use("/api/v1/queues", queuesRouter);
  app.use("/api/v1/tickets", ticketsRouter);
  app.use("/api/v1/public", publicRouter);
  app.use("/api/v1/customers", customersRouter);
  app.use("/api/v1/staff", staffRouter);
  app.use("/api/v1/notifications", notificationsRouter);
  app.use("/api/v1/analytics", analyticsRouter);
  app.use("/api/v1/billing", billingRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
