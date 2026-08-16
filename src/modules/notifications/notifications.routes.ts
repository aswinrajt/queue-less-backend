import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import {
  listNotificationsQuerySchema,
  markNotificationsSchema,
  notificationPreferencesSchema,
} from "./notifications.schemas.js";
import * as notificationsService from "./notifications.service.js";

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get("/", validate(listNotificationsQuerySchema, "query"), async (req, res) => {
  res.json(
    await notificationsService.listNotifications(req.auth!.businessId, {
      unreadOnly: Boolean(req.query.unreadOnly),
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    }),
  );
});

notificationsRouter.patch("/", validate(markNotificationsSchema), async (req, res) => {
  res.json(await notificationsService.markNotifications(req.auth!.businessId, req.body));
});

notificationsRouter.get("/preferences", async (req, res) => {
  res.json(await notificationsService.getPreferences(req.auth!.businessId));
});

notificationsRouter.put(
  "/preferences",
  requireRole("Owner", "Manager"),
  validate(notificationPreferencesSchema),
  async (req, res) => {
    res.json(await notificationsService.putPreferences(req.auth!.businessId, req.body));
  },
);
