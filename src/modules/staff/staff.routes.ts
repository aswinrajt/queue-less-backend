import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { routeParam } from "../../lib/params.js";
import { validate } from "../../middleware/validate.js";
import { inviteStaffSchema, updateStaffSchema } from "./staff.schemas.js";
import * as staffService from "./staff.service.js";

export const staffRouter = Router();
staffRouter.use(requireAuth);

staffRouter.get("/", async (req, res) => {
  res.json(await staffService.listStaff(req.auth!.businessId));
});

staffRouter.use(requireRole("Owner", "Manager"));

staffRouter.post("/invites", validate(inviteStaffSchema), async (req, res) => {
  res.status(201).json(await staffService.inviteStaff(req.auth!.businessId, req.body));
});

staffRouter.patch("/:staffId", validate(updateStaffSchema), async (req, res) => {
  res.json(await staffService.updateStaff(req.auth!, routeParam(req.params.staffId), req.body));
});

staffRouter.delete("/:staffId", async (req, res) => {
  await staffService.deleteStaff(req.auth!, routeParam(req.params.staffId));
  res.status(204).send();
});
