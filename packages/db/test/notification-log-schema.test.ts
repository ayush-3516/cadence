import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PostgreSqlContainer, StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { execSync } from "node:child_process";
import path from "node:path";
import { eq, and } from "drizzle-orm";
import { createDbClient, schema, type DbClient } from "../src/client.js";

describe("notification_log schema", () => {
  let container: StartedPostgreSqlContainer;
  let db: DbClient;

  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16").withDatabase("cadence_test").start();
    const url = container.getConnectionUri();
    const cwd = path.resolve(__dirname, "..");
    execSync("npx drizzle-kit migrate", { cwd, env: { ...process.env, DATABASE_URL: url }, stdio: "inherit" });
    db = createDbClient(url);
  }, 60_000);

  afterAll(async () => {
    await (db as DbClient & { $client: { end(): Promise<void> } }).$client.end();
    await container.stop();
  });

  it("inserts a notification_log row with sentAt defaulted", async () => {
    const [row] = await db.insert(schema.notificationLog).values({ onchainSubId: "1", eventType: "subscription.canceled" }).returning();

    expect(row.onchainSubId).toBe("1");
    expect(row.eventType).toBe("subscription.canceled");
    expect(row.sentAt).toBeInstanceOf(Date);
  });

  it("allows the same onchainSubId with two different eventTypes", async () => {
    await db.insert(schema.notificationLog).values({ onchainSubId: "2", eventType: "subscription.canceled" });
    await db.insert(schema.notificationLog).values({ onchainSubId: "2", eventType: "subscription.trial_will_end" });

    const rows = await db.select().from(schema.notificationLog).where(eq(schema.notificationLog.onchainSubId, "2"));
    expect(rows).toHaveLength(2);
  });

  it("rejects a duplicate (onchainSubId, eventType) pair via the composite primary key", async () => {
    await db.insert(schema.notificationLog).values({ onchainSubId: "3", eventType: "subscription.canceled" });

    await expect(db.insert(schema.notificationLog).values({ onchainSubId: "3", eventType: "subscription.canceled" })).rejects.toThrow();
  });
});
