import { Router } from "express";
import { requireAuth } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { loginSchema, logoutSchema, refreshSchema, signupSchema } from "./auth.schemas.js";
import * as authService from "./auth.service.js";

export const authRouter = Router();

authRouter.post("/signup", validate(signupSchema), async (req, res) => {
  const result = await authService.signup(req.body);
  res.status(201).json(result);
});

authRouter.post("/login", validate(loginSchema), async (req, res) => {
  const result = await authService.login(req.body);
  res.json(result);
});

authRouter.post("/logout", requireAuth, validate(logoutSchema), async (req, res) => {
  await authService.logout(req.body.refreshToken);
  res.status(204).send();
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const result = await authService.me(req.auth!.userId);
  res.json(result);
});

authRouter.post("/refresh", validate(refreshSchema), async (req, res) => {
  const result = await authService.refresh(req.body.refreshToken);
  res.json(result);
});
