import { Router } from "express";
import { requireAuth } from "../../middleware/auth.js";
import { routeParam } from "../../lib/params.js";
import * as ticketsService from "./tickets.service.js";

export const ticketsRouter = Router();
ticketsRouter.use(requireAuth);

ticketsRouter.get("/:ticketId", async (req, res) => {
  res.json(await ticketsService.getTicket(req.auth!, routeParam(req.params.ticketId)));
});
