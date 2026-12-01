import { readFileSync } from "node:fs";

import { generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import { describe, expect, it } from "vitest";

import * as schema from "./schema";

const meta = new URL("../../drizzle/meta/", import.meta.url);
const journal = JSON.parse(readFileSync(new URL("_journal.json", meta), "utf8")) as {
  entries: { idx: number; tag: string }[];
};

describe("schema.ts ↔ generated migrations", () => {
  it("has no change that is missing a migration (run `pnpm db:generate`)", async () => {
    const last = journal.entries.at(-1);
    const snapshotFile = `${String(last?.idx).padStart(4, "0")}_snapshot.json`;
    const snapshot = JSON.parse(readFileSync(new URL(snapshotFile, meta), "utf8")) as Parameters<
      typeof generateMigration
    >[0];
    const current = generateDrizzleJson(schema, snapshot.id);
    expect(await generateMigration(snapshot, current)).toEqual([]);
  });

  it("keeps the migration journal in order", () => {
    expect(journal.entries.map((entry) => entry.idx)).toEqual(
      journal.entries.map((_, index) => index),
    );
    expect(journal.entries.map((entry) => entry.tag)).toEqual([
      "0000_init",
      "0001_audit_events_append_only",
    ]);
  });
});
