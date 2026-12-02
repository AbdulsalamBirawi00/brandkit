import type { Handler, Hono } from "hono";

import { requireAdmin } from "../auth/sessions";
import type { AdminRole, RuntimeScope } from "../db/enums";
import { requireToken } from "../runtime/tokens";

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

export interface RouteScope {
  method: Method;
  path: string;
  /** Scope the service token needs; `undefined` = any live token. Matches `x-brandkit-scopes`. */
  scope: RuntimeScope | undefined;
}

const SCOPES = new WeakMap<Hono<AppEnv>, RouteScope[]>();

/** The token scope of every route registered with {@link runtimeRoute} (checked by contract tests). */
export const routeScopesOf = (app: Hono<AppEnv>) => SCOPES.get(app) ?? [];

/** Registers a runtime route behind the service-token check. */
export function runtimeRoute(
  app: Hono<AppEnv>,
  method: Method,
  path: string,
  scope: RuntimeScope | undefined,
  handler: Handler<AppEnv>,
) {
  const scopes = SCOPES.get(app) ?? [];
  scopes.push({ method, path, scope });
  SCOPES.set(app, scopes);
  app.on(method.toUpperCase(), path, requireToken(scope), handler);
}
