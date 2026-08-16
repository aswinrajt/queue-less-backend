import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { deleteBusinessSchema, updateBusinessSchema } from "./business.schemas.js";
import * as businessService from "./business.service.js";

export const businessRouter = Router();
businessRouter.use(requireAuth);

businessRouter.get("/", async (req, res) => {
  res.json(await businessService.getBusiness(req.auth!.businessId));
});

businessRouter.patch("/", requireRole("Owner", "Manager"), validate(updateBusinessSchema), async (req, res) => {
  res.json(await businessService.updateBusiness(req.auth!.businessId, req.body));
});

businessRouter.post("/close-all-queues", requireRole("Owner", "Manager"), async (req, res) => {
  res.json(await businessService.closeAllQueues(req.auth!.businessId));
});

businessRouter.delete("/", requireRole("Owner"), validate(deleteBusinessSchema), async (req, res) => {
  await businessService.deleteBusiness(req.auth!, req.body.confirmName);
  res.status(204).send();
});
