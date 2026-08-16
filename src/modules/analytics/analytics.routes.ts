import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import * as analyticsService from "./analytics.service.js";

export const analyticsRouter = Router();
analyticsRouter.use(requireAuth);

analyticsRouter.get("/", async (req, res) => {
  const range = req.query.range === "24h" || req.query.range === "30d" ? req.query.range : "7d";
  const queueId = typeof req.query.queueId === "string" ? req.query.queueId : undefined;
  res.json(await analyticsService.getAnalytics(req.auth!.businessId, range, queueId));
});

analyticsRouter.get("/export", requireRole("Owner", "Manager"), async (req, res) => {
  const range = req.query.range === "24h" || req.query.range === "30d" ? req.query.range : "7d";
  const csv = await analyticsService.exportAnalyticsCsv(req.auth!.businessId, range);
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=analytics.csv");
  res.send(csv);
});
