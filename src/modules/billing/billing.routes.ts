import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import * as billingService from "./billing.service.js";

export const billingRouter = Router();
billingRouter.use(requireAuth);
billingRouter.use(requireRole("Owner"));

billingRouter.get("/", async (req, res) => {
  res.json(await billingService.getBilling(req.auth!.businessId));
});

billingRouter.post("/checkout", async (req, res) => {
  res.json(await billingService.createCheckout(req.auth!.businessId));
});

billingRouter.post("/portal", async (req, res) => {
  res.json(await billingService.createPortal(req.auth!.businessId));
});
