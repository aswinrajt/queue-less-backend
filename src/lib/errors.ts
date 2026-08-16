export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function badRequest(message: string, details?: Record<string, unknown>) {
  return new AppError(400, "VALIDATION_ERROR", message, details);
}

export function unauthorized(message = "Missing or invalid token") {
  return new AppError(401, "UNAUTHORIZED", message);
}

export function forbidden(message = "Insufficient permissions") {
  return new AppError(403, "FORBIDDEN", message);
}

export function notFound(message = "Resource not found") {
  return new AppError(404, "NOT_FOUND", message);
}

export function conflict(code: string, message: string) {
  return new AppError(409, code, message);
}

export function unprocessable(code: string, message: string, details?: Record<string, unknown>) {
  return new AppError(422, code, message, details);
}
