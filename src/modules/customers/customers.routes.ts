import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { routeParam } from "../../lib/params.js";
import { validate } from "../../middleware/validate.js";
import { listCustomersQuerySchema, updateCustomerSchema } from "./customers.schemas.js";
import * as customersService from "./customers.service.js";
import { sendQueueLink } from "../messaging/sms.js";

export const customersRouter = Router();
customersRouter.use(requireAuth);

customersRouter.get("/", validate(listCustomersQuerySchema, "query"), async (req, res) => {
  res.json(
    await customersService.listCustomers(req.auth!.businessId, {
      search: typeof req.query.search === "string" ? req.query.search : undefined,
      tab: req.query.tab as "all" | "regulars" | "risk" | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    }),
  );
});

customersRouter.get("/export", requireRole("Owner", "Manager"), async (req, res) => {
  const csv = await customersService.exportCustomersCsv(req.auth!.businessId);
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=customers.csv");
  res.send(csv);
});

customersRouter.get("/:customerId", async (req, res) => {
  res.json(await customersService.getCustomer(req.auth!.businessId, routeParam(req.params.customerId)));
});

customersRouter.patch(
  "/:customerId",
  requireRole("Owner", "Manager"),
  validate(updateCustomerSchema),
  async (req, res) => {
    res.json(
      await customersService.updateCustomer(req.auth!.businessId, routeParam(req.params.customerId), req.body),
    );
  },
);

customersRouter.post("/:customerId/send-queue-link", async (req, res) => {
  const result = await sendQueueLink(
    req.auth!.businessId,
    routeParam(req.params.customerId),
    typeof req.body?.queueId === "string" ? req.body.queueId : undefined,
  );
  res.status(202).json(result);
});
