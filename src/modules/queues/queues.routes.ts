import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { routeParam } from "../../lib/params.js";
import { validate } from "../../middleware/validate.js";
import { ticketActionSchema, walkInSchema } from "../tickets/tickets.schemas.js";
import * as ticketsService from "../tickets/tickets.service.js";
import { createQueueSchema, listQueuesQuerySchema, updateQueueSchema } from "./queues.schemas.js";
import * as queuesService from "./queues.service.js";

export const queuesRouter = Router();
queuesRouter.use(requireAuth);

queuesRouter.get("/", validate(listQueuesQuerySchema, "query"), async (req, res) => {
  res.json(
    await queuesService.listQueues(req.auth!, {
      status: req.query.status as "active" | "paused" | "closed" | undefined,
      search: req.query.search as string | undefined,
    }),
  );
});

queuesRouter.post("/", requireRole("Owner", "Manager"), validate(createQueueSchema), async (req, res) => {
  res.status(201).json(await queuesService.createQueue(req.auth!, req.body));
});

queuesRouter.get("/:queueId", async (req, res) => {
  res.json(await queuesService.getQueue(req.auth!, routeParam(req.params.queueId)));
});

queuesRouter.patch("/:queueId", requireRole("Owner", "Manager"), validate(updateQueueSchema), async (req, res) => {
  res.json(await queuesService.updateQueue(req.auth!, routeParam(req.params.queueId), req.body));
});

queuesRouter.delete("/:queueId", requireRole("Owner", "Manager"), async (req, res) => {
  await queuesService.deleteQueue(req.auth!, routeParam(req.params.queueId));
  res.status(204).send();
});

queuesRouter.get("/:queueId/tickets", async (req, res) => {
  res.json(
    await ticketsService.listTickets(
      req.auth!,
      routeParam(req.params.queueId),
      typeof req.query.status === "string" ? req.query.status : undefined,
    ),
  );
});

queuesRouter.post("/:queueId/tickets/actions", validate(ticketActionSchema), async (req, res) => {
  res.json(await ticketsService.performAction(req.auth!, routeParam(req.params.queueId), req.body));
});

queuesRouter.post("/:queueId/tickets/walk-in", validate(walkInSchema), async (req, res) => {
  res.status(201).json(await ticketsService.walkIn(req.auth!, routeParam(req.params.queueId), req.body));
});
