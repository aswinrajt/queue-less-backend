export type QueueStatus = "active" | "paused" | "closed";
export type TicketStatus = "waiting" | "serving" | "served" | "skipped" | "held";
export type JoinChannel = "QR scan" | "Walk-in" | "Web link" | "Reception";
export type StaffRole = "Owner" | "Manager" | "Counter staff";
export type NotificationKind = "queue" | "customer" | "staff" | "system";

export type QueueSettings = {
  smsTwoAhead: boolean;
  whatsappUpdates: boolean;
  allowSelfJoin: boolean;
  askPartySize: boolean;
  priorityTokens: boolean;
};

export type PublicPageSettings = {
  welcomeMessage: string;
  showEstimatedWait: boolean;
  showWaitingCount: boolean;
  showCustomerNames: boolean;
};

export type WorkingHour = {
  day: string;
  open: string;
  close: string;
  isOpen: boolean;
};

export const DEFAULT_QUEUE_SETTINGS: QueueSettings = {
  smsTwoAhead: true,
  whatsappUpdates: false,
  allowSelfJoin: true,
  askPartySize: false,
  priorityTokens: false,
};

export const DEFAULT_NOTIFICATION_PREFERENCES = {
  customerTwoAhead: true,
  customerYourTurn: true,
  customerDelay: true,
  customerFeedback: false,
  teamWaitAboveTarget: true,
  teamNoShows: true,
  teamDailySummary: true,
  teamStaffSignIn: false,
};

export const DEFAULT_PUBLIC_PAGE: PublicPageSettings = {
  welcomeMessage: "Please join the queue from your phone.",
  showEstimatedWait: true,
  showWaitingCount: true,
  showCustomerNames: false,
};

export const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

export const DEFAULT_WORKING_HOURS: WorkingHour[] = WEEKDAYS.map((day) => ({
  day,
  open: "09:00",
  close: day === "Sunday" ? "13:00" : "18:00",
  isOpen: day !== "Sunday",
}));

export function permissionsFor(role: StaffRole): string[] {
  if (role === "Owner") {
    return ["queues:write", "staff:write", "billing:read", "billing:write", "business:delete"];
  }
  if (role === "Manager") {
    return ["queues:write", "staff:write", "billing:read"];
  }
  return ["queues:read", "tickets:write"];
}
