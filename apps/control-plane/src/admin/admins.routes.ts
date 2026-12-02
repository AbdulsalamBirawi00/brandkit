/** `/v1/admin/admins`: panel users, owners only (P8-07). */
import { and, eq, gt, isNull, ne, sql } from "drizzle-orm";
import type { Hono } from "hono";

import { audit, changesOf, REDACTED, type Tx } from "../audit";
import { hashPassword } from "../auth/password";
import { revokeSessions } from "../auth/sessions";
import type { Database } from "../db/client";
import { admins } from "../db/schema";
import { newId } from "../ids";
import type { AppEnv } from "../http/context";
import { decodeCursor, page, param, pgCode, single, UNIQUE_VIOLATION } from "../http/helpers";
import { conflict, notFound } from "../http/problem";
import { adminRoute } from "../http/router";
import { body, parseOrThrow } from "../http/validation";

import { adminView } from "./read-models";
import { AdminInput, AdminPatch, PageQuery } from "./schemas";

/** Creates an admin; used by the API and by `control-plane create-admin` (first owner). */
export async function createAdmin(
  db: Database | Tx,
  input: { email: string; role: "owner" | "support"; password: string },
  cost?: Parameters<typeof hashPassword>[1],
) {
  try {
    const rows = await db
      .insert(admins)
      .values({
        id: newId("adm"),
        email: input.email,
        role: input.role,
        passwordHash: await hashPassword(input.password, cost),
      })
      .returning();
    return single(rows);
  } catch (error) {
    if (pgCode(error) === UNIQUE_VIOLATION) throw conflict("An admin with this email exists.");
    throw error;
  }
}

export function adminRoutes(app: Hono<AppEnv>) {
  adminRoute(app, "get", "/v1/admin/admins", "owner", async (c) => {
    const { db } = c.get("deps");
    const { limit, cursor } = parseOrThrow(PageQuery, c.req.query());
    const after = decodeCursor(cursor);
    const rows = await db
      .select()
      .from(admins)
      .where(after === undefined ? undefined : gt(admins.id, after))
      .orderBy(admins.id)
      .limit(limit + 1);
    const result = page(rows, limit, (row) => row.id);
    return c.json({ items: result.items.map(adminView), nextCursor: result.nextCursor });
  });

  adminRoute(app, "post", "/v1/admin/admins", "owner", async (c) => {
    const { db, passwordCost } = c.get("deps");
    const input = await body(c, AdminInput);
    const created = await db.transaction(async (tx) => {
      const row = await createAdmin(tx, input, passwordCost);
      await audit(tx, c, {
        action: "admin.create",
        target: { type: "admin", id: row.id },
        changes: input,
      });
      return row;
    });
    return c.json(adminView(created), 201);
  });

  adminRoute(app, "patch", "/v1/admin/admins/:adminId", "owner", async (c) => {
    const { db, passwordCost, now } = c.get("deps");
    const adminId = param(c, "adminId");
    const input = await body(c, AdminPatch);

    const updated = await db.transaction(async (tx) => {
      // Lock the owners so two requests cannot each demote "the other" last owner.
      await tx.execute(sql`select id from ${admins} where role = 'owner' for update`);
      const [current] = await tx.select().from(admins).where(eq(admins.id, adminId));
      if (current === undefined) throw notFound("Admin");
      const losesOwner =
        current.role === "owner" &&
        current.disabledAt === null &&
        (input.role === "support" || input.disabled === true);
      if (losesOwner) {
        const [other] = await tx
          .select({ id: admins.id })
          .from(admins)
          .where(and(eq(admins.role, "owner"), isNull(admins.disabledAt), ne(admins.id, adminId)))
          .limit(1);
        if (other === undefined)
          throw conflict("The last active owner cannot be demoted or disabled.");
      }
      const rows = await tx
        .update(admins)
        .set({
          ...(input.role === undefined ? {} : { role: input.role }),
          ...(input.password === undefined
            ? {}
            : { passwordHash: await hashPassword(input.password, passwordCost) }),
          ...(input.disabled === undefined
            ? {}
            : { disabledAt: input.disabled ? (current.disabledAt ?? now()) : null }),
        })
        .where(eq(admins.id, adminId))
        .returning();
      await audit(tx, c, {
        action: "admin.update",
        target: { type: "admin", id: adminId },
        changes: {
          ...changesOf(current, { role: input.role }),
          ...(input.password === undefined ? {} : { password: REDACTED }),
          ...(input.disabled === undefined
            ? {}
            : { disabled: { from: current.disabledAt !== null, to: input.disabled } }),
        },
      });
      return single(rows);
    });

    // A new password or a disabled account ends every open session of that admin.
    if (input.password !== undefined || input.disabled === true) {
      await revokeSessions(db, adminId);
    }
    return c.json(adminView(updated));
  });
}
