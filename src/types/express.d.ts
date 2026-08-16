import type { StaffRole } from "./domain.js";

declare global {
  namespace Express {
    interface Request {
      auth?: {
        userId: string;
        businessId: string;
        role: StaffRole;
      };
    }
  }
}

export {};
