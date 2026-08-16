import { Router } from "express";
import rateLimit from "express-rate-limit";
import { routeParam } from "../../lib/params.js";
import { validate } from "../../middleware/validate.js";
import { joinQueueSchema, publicQueueQuerySchema } from "./public.schemas.js";
import * as publicService from "./public.service.js";

export const publicRouter = Router();

publicRouter.use(
  rateLimit({
    windowMs: 60_000,
    limit: 30,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: { code: "RATE_LIMITED", message: "Too many requests", details: {} } },
  }),
);

publicRouter.get("/queues/:slug", validate(publicQueueQuerySchema, "query"), async (req, res) => {
  res.json(
    await publicService.getPublicQueue(
      routeParam(req.params.slug),
      typeof req.query.businessSlug === "string" ? req.query.businessSlug : undefined,
    ),
  );
});

publicRouter.post("/queues/:slug/join", validate(joinQueueSchema), async (req, res) => {
  res.status(201).json(await publicService.joinPublicQueue(routeParam(req.params.slug), req.body));
});

publicRouter.get("/tokens/:token", async (req, res) => {
  res.json(await publicService.getPublicToken(routeParam(req.params.token)));
});

publicRouter.delete("/tokens/:token", async (req, res) => {
  await publicService.leavePublicToken(routeParam(req.params.token));
  res.status(204).send();
});
