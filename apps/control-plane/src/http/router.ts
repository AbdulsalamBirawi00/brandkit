import type { Handler, Hono } from "hono";

import { requireAdmin } from "../auth/sessions";
import type { AdminRole } from "../db/enums";

import type { AppEnv } from "./context";

type Method = "get" | "post" | "put" | "patch" | "delete";

export interface RouteRole {
  method: Method;
  /** Hono path (`:param`). */
  path: string;
  /** Lowest admin role allowed; `none` needs no session. Matches `x-brandkit-role` in the contract. */
  role: AdminRole | "none";
}

const ROLES = new WeakMap<Hono<AppEnv>, RouteRole[]>();

/** The admin role of every route registered with {@link adminRoute} (checked by contract tests). */
export const routeRolesOf = (app: Hono<AppEnv>) => ROLES.get(app) ?? [];

/** Registers an admin route behind the session, CSRF and role checks. */
export function adminRoute(
  app: Hono<AppEnv>,
  method: Method,
  path: string,
  role: AdminRole | "none",
  handler: Handler<AppEnv>,
) {
  const roles = ROLES.get(app) ?? [];
  roles.push({ method, path, role });
  ROLES.set(app, roles);
  if (role === "none") app.on(method.toUpperCase(), path, handler);
  else app.on(method.toUpperCase(), path, requireAdmin(role), handler);
}
