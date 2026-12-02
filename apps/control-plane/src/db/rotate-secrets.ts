import { sql } from "drizzle-orm";

import type { SecretBox } from "../secrets";

import type { Database } from "./client";

/** Every encrypted column: table, its key column and the secret column (PLATFORM.md §7.3). */
export const SECRET_COLUMNS = [
  { table: "database_servers", idColumn: "id", column: "admin_connection" },
  { table: "customer_databases", idColumn: "customer_id", column: "connection" },
  { table: "webhooks", idColumn: "id", column: "secret" },
] as const;

export interface RotationResult {
  table: string;
  column: string;
  reencrypted: number;
  total: number;
}

/**
 * Re-encrypts every secret that is not yet under the current (first) key, in one transaction:
 * either every value moves to the new key or none does. One `UPDATE … FROM (VALUES …)` per column.
 */
export async function rotateSecrets(db: Database, box: SecretBox): Promise<RotationResult[]> {
  return db.transaction(async (tx) => {
    const results: RotationResult[] = [];
    for (const { table, idColumn, column } of SECRET_COLUMNS) {
      const { rows } = (await tx.execute(
        sql`select ${sql.identifier(idColumn)} as id, ${sql.identifier(column)} as value
            from ${sql.identifier(table)} for update`,
      )) as unknown as { rows: { id: string; value: string }[] };
      const stale = rows.filter((row) => box.keyIdOf(row.value) !== box.currentKeyId);
      if (stale.length > 0) {
        const values = stale.map((row) => {
          const at = { table, column, recordId: row.id };
          return sql`(${row.id}, ${box.encrypt(box.decrypt(row.value, at), at)})`;
        });
        await tx.execute(
          sql`update ${sql.identifier(table)} as t
              set ${sql.identifier(column)} = v.value
              from (values ${sql.join(values, sql`, `)}) as v(id, value)
              where t.${sql.identifier(idColumn)} = v.id`,
        );
      }
      results.push({ table, column, reencrypted: stale.length, total: rows.length });
    }
    return results;
  });
}
