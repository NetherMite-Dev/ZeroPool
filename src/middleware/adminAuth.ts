import type { MiddlewareHandler } from "hono";
import { safeEqual } from "../utils/crypto.js";

export function createAdminAuth(adminToken: string): MiddlewareHandler {
  return async (c, next) => {
    const auth = c.req.header("authorization") || "";
    const parts = auth.trim().split(/\s+/);
    const bearer = parts.length === 2 && parts[0]?.toLowerCase() === "bearer" ? parts[1] : "";
    const headerToken = c.req.header("x-admin-token") || "";
    const candidate = bearer || headerToken;

    if (!candidate || !safeEqual(candidate, adminToken)) {
      return c.json(
        { error: { message: "Unauthorized admin token.", code: "unauthorized" } },
        401
      );
    }
    await next();
  };
}
