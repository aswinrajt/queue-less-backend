export function queueLimit(plan: string) {
  return plan === "Free" ? 1 : 100;
}

export function staffSeatLimit(plan: string) {
  return plan === "Free" ? 3 : 7;
}
