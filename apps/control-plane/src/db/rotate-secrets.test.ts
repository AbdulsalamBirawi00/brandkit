import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { newId } from "../ids";
import { createSecretBox, parseSecretKeys } from "../secrets";
import { createTestDatabase, PGLITE_SETUP_TIMEOUT } from "../test-db";

import { rotateSecrets } from "./rotate-secrets";
import { customerDatabases, customers, databaseServers, plans, products, webhooks } from "./schema";

const key = (fill: number) => Buffer.alloc(32, fill).toString("base64");
const oldBox = createSecretBox(parseSecretKeys(`old=${key(1)}`));
const newBox = createSecretBox(parseSecretKeys(`new=${key(2)},old=${key(1)}`));

let database: Awaited<ReturnType<typeof createTestDatabase>>;
const serverId = newId("srv");
const webhookId = newId("whk");
const locations = {
  server: { table: "database_servers", column: "admin_connection", recordId: serverId },
  customer: { table: "customer_databases", column: "connection", recordId: "acme" },
  webhook: { table: "webhooks", column: "secret", recordId: webhookId },
};

beforeAll(async () => {
  database = await createTestDatabase();
  const { db } = database;
  const productId = newId("prd");
  const planId = newId("pln");
  await db.insert(databaseServers).values({
    id: serverId,
    name: "main",
    engine: "postgres",
    host: "db",
    adminConnection: oldBox.encrypt("postgres://admin:pw@db", locations.server),
  });
  await db.insert(products).values({
    id: productId,
    name: "POS",
    databaseEngine: "postgres",
    migration: { type: "command", argv: ["migrate"] },
  });
  await db.insert(plans).values({ id: planId, productId, name: "Basic" });
  await db.insert(customers).values({
    id: "acme",
    productId,
    planId,
    name: "Acme",
    hosting: "shared",
    brand: { id: "acme" },
  });
  await db.insert(customerDatabases).values({
    customerId: "acme",
    engine: "postgres",
    name: "bk_acme",
    connection: oldBox.encrypt("postgres://acme:pw@db/bk_acme", locations.customer),
  });
  await db.insert(webhooks).values({
    id: webhookId,
    url: "https://hooks.example.com",
    events: ["customer.created"],
    secret: newBox.encrypt("whsec", locations.webhook),
  });
}, PGLITE_SETUP_TIMEOUT);
afterAll(() => database.close());

describe("rotateSecrets", () => {
  it("re-encrypts only values under older keys, keeping the plaintext", async () => {
    const results = await rotateSecrets(database.db, newBox);
    expect(results).toEqual([
      { table: "database_servers", column: "admin_connection", reencrypted: 1, total: 1 },
      { table: "customer_databases", column: "connection", reencrypted: 1, total: 1 },
      { table: "webhooks", column: "secret", reencrypted: 0, total: 1 },
    ]);
    const [server] = await database.db.select().from(databaseServers);
    const [customer] = await database.db.select().from(customerDatabases);
    expect(newBox.keyIdOf(server?.adminConnection ?? "")).toBe("new");
    expect(newBox.decrypt(server?.adminConnection ?? "", locations.server)).toBe(
      "postgres://admin:pw@db",
    );
    expect(newBox.decrypt(customer?.connection ?? "", locations.customer)).toBe(
      "postgres://acme:pw@db/bk_acme",
    );
  });

  it("is a no-op the second time", async () => {
    const results = await rotateSecrets(database.db, newBox);
    expect(results.map((result) => result.reencrypted)).toEqual([0, 0, 0]);
  });

  it("changes nothing when a value cannot be decrypted", async () => {
    const stranger = createSecretBox(parseSecretKeys(`other=${key(3)}`));
    await expect(rotateSecrets(database.db, stranger)).rejects.toThrow(/unknown key "new"/);
    const [server] = await database.db.select().from(databaseServers);
    expect(newBox.keyIdOf(server?.adminConnection ?? "")).toBe("new");
  });
});
