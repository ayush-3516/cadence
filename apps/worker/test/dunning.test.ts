import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PostgreSqlContainer, StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { execSync } from "node:child_process";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { createDbClient, schema, onchainSchema, type DbClient } from "@cadence/db";
import { parseDuration, reconcileDunningState, reconcileCanceledSubscriptions, reconcileTrialEndingSoon } from "../src/dunning.js";

describe("parseDuration", () => {
  it("parses days", () => {
    expect(parseDuration("1d")).toBe(24 * 60 * 60 * 1000);
    expect(parseDuration("7d")).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it("parses hours", () => {
    expect(parseDuration("6h")).toBe(6 * 60 * 60 * 1000);
  });

  it("throws on an unrecognized format", () => {
    expect(() => parseDuration("3w")).toThrow();
    expect(() => parseDuration("abc")).toThrow();
  });
});

describe("reconcileDunningState", () => {
  let container: StartedPostgreSqlContainer;
  let db: DbClient;
  let planCounter = 0;
  let subCounter = 0;

  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16").withDatabase("cadence_test").start();
    const url = container.getConnectionUri();
    const dbCwd = path.resolve(__dirname, "../../../packages/db");
    execSync("npx drizzle-kit migrate", { cwd: dbCwd, env: { ...process.env, DATABASE_URL: url }, stdio: "inherit" });
    execSync("npx drizzle-kit migrate --config drizzle.onchain.config.ts", {
      cwd: dbCwd,
      env: { ...process.env, DATABASE_URL: url },
      stdio: "inherit",
    });
    db = createDbClient(url);
  }, 60_000);

  afterAll(async () => {
    await (db as DbClient & { $client: { end(): Promise<void> } }).$client.end();
    await container.stop();
  });

  async function seedPlan(overrides: Partial<typeof onchainSchema.onchainPlan.$inferInsert> = {}) {
    planCounter += 1;
    const onchainPlanId = String(planCounter);
    await db.insert(onchainSchema.onchainPlan).values({
      onchainPlanId,
      merchantAddress: "0xabc0000000000000000000000000000000000a",
      payoutSplit: "0xdef0000000000000000000000000000000000b",
      token: "0x0000000000000000000000000000000000000c",
      amount: "20000000",
      periodSeconds: 2592000n,
      trialSeconds: 0n,
      active: true,
      chainId: 84532,
      ...overrides,
    });
    return onchainPlanId;
  }

  async function seedSub(onchainPlanId: string, overrides: Partial<typeof onchainSchema.onchainSubscription.$inferInsert> = {}) {
    subCounter += 1;
    const onchainSubId = String(subCounter);
    await db.insert(onchainSchema.onchainSubscription).values({
      onchainSubId,
      onchainPlanId,
      subscriberAddress: "0x1110000000000000000000000000000000000d",
      status: "past_due",
      currentPeriodEnd: new Date(Date.now() - 60_000),
      pausedRemaining: 0n,
      pendingCancel: false,
      chainId: 84532,
      ...overrides,
    });
    return onchainSubId;
  }

  it("creates a dunning_state row for a newly past_due subscription using the plan's ladder", async () => {
    const planId = await seedPlan();
    await db.insert(schema.merchant).values({ name: "Test Co", ownerAddress: "0xabc0000000000000000000000000000000000a" }).onConflictDoNothing();
    const [merchantRow] = await db.select().from(schema.merchant).where(eq(schema.merchant.ownerAddress, "0xabc0000000000000000000000000000000000a"));
    await db.insert(schema.planMeta).values({ onchainPlanId: planId, merchantId: merchantRow.id, name: "Test Plan", dunningLadder: ["2d", "4d"] });
    const subId = await seedSub(planId);

    await reconcileDunningState(db, 84532, async () => {});

    const [row] = await db.select().from(schema.dunningState).where(eq(schema.dunningState.onchainSubId, subId));
    expect(row).toBeDefined();
    expect(row.attempt).toBe(1);
    expect(row.exhausted).toBe(false);
    expect(row.ladder).toEqual(["2d", "4d"]);
    const expectedRetryAt = Date.now() + parseDuration("2d");
    expect(Math.abs(row.nextRetryAt.getTime() - expectedRetryAt)).toBeLessThan(5000);
  });

  it("uses the default ladder when the plan has no plan_meta row", async () => {
    const planId = await seedPlan();
    const subId = await seedSub(planId);

    await reconcileDunningState(db, 84532, async () => {});

    const [row] = await db.select().from(schema.dunningState).where(eq(schema.dunningState.onchainSubId, subId));
    expect(row.ladder).toEqual(["1d", "3d", "5d", "7d"]);
  });

  it("deletes the dunning_state row once the subscription is no longer past_due", async () => {
    const planId = await seedPlan();
    const subId = await seedSub(planId);
    await reconcileDunningState(db, 84532, async () => {});

    await db.update(onchainSchema.onchainSubscription).set({ status: "active" }).where(eq(onchainSchema.onchainSubscription.onchainSubId, subId));
    await reconcileDunningState(db, 84532, async () => {});

    const rows = await db.select().from(schema.dunningState).where(eq(schema.dunningState.onchainSubId, subId));
    expect(rows).toHaveLength(0);
  });

  it("advances attempt and next_retry_at for a subscription still past_due past its retry window", async () => {
    const planId = await seedPlan();
    const subId = await seedSub(planId);
    await db.insert(schema.dunningState).values({
      onchainSubId: subId,
      attempt: 1,
      nextRetryAt: new Date(Date.now() - 1000),
      exhausted: false,
      ladder: ["1d", "3d", "5d", "7d"],
    });

    await reconcileDunningState(db, 84532, async () => {});

    const [row] = await db.select().from(schema.dunningState).where(eq(schema.dunningState.onchainSubId, subId));
    expect(row.attempt).toBe(2);
    expect(row.exhausted).toBe(false);
    const expectedRetryAt = Date.now() + parseDuration("3d");
    expect(Math.abs(row.nextRetryAt.getTime() - expectedRetryAt)).toBeLessThan(5000);
  });

  it("marks a row exhausted once attempt reaches the ladder's length, and does not advance further", async () => {
    const planId = await seedPlan();
    const subId = await seedSub(planId);
    await db.insert(schema.dunningState).values({
      onchainSubId: subId,
      attempt: 4,
      nextRetryAt: new Date(Date.now() - 1000),
      exhausted: false,
      ladder: ["1d", "3d", "5d", "7d"],
    });

    await reconcileDunningState(db, 84532, async () => {});

    const [row] = await db.select().from(schema.dunningState).where(eq(schema.dunningState.onchainSubId, subId));
    expect(row.exhausted).toBe(true);
    expect(row.attempt).toBe(4);

    const nextRetryAtBefore = row.nextRetryAt.getTime();
    await reconcileDunningState(db, 84532, async () => {});
    const [rowAfter] = await db.select().from(schema.dunningState).where(eq(schema.dunningState.onchainSubId, subId));
    expect(rowAfter.exhausted).toBe(true);
    expect(rowAfter.nextRetryAt.getTime()).toBe(nextRetryAtBefore);
  });

  it("does not touch a dunning_state row whose next_retry_at is still in the future", async () => {
    const planId = await seedPlan();
    const subId = await seedSub(planId);
    const futureRetry = new Date(Date.now() + 86_400_000);
    await db.insert(schema.dunningState).values({
      onchainSubId: subId,
      attempt: 1,
      nextRetryAt: futureRetry,
      exhausted: false,
      ladder: ["1d", "3d", "5d", "7d"],
    });

    await reconcileDunningState(db, 84532, async () => {});

    const [row] = await db.select().from(schema.dunningState).where(eq(schema.dunningState.onchainSubId, subId));
    expect(row.attempt).toBe(1);
    expect(row.nextRetryAt.getTime()).toBe(futureRetry.getTime());
  });

  it("respects the chainId filter when creating new dunning_state rows", async () => {
    const planId = await seedPlan({ chainId: 999 });
    const subId = await seedSub(planId, { chainId: 999 });

    await reconcileDunningState(db, 84532, async () => {});

    const rows = await db.select().from(schema.dunningState).where(eq(schema.dunningState.onchainSubId, subId));
    expect(rows).toHaveLength(0);
  });

  it("proves the ladder-indexing arithmetic across a full 4-element ladder walk (1->2->3->4->exhausted)", async () => {
    const ladder = ["1d", "3d", "5d", "7d"];
    const planId = await seedPlan();
    const subId = await seedSub(planId);
    await db.insert(schema.dunningState).values({
      onchainSubId: subId,
      attempt: 1,
      nextRetryAt: new Date(Date.now() - 1000),
      exhausted: false,
      ladder,
    });

    // attempt 1 -> 2, delay should be ladder[1] = "3d"
    await reconcileDunningState(db, 84532, async () => {});
    let [row] = await db.select().from(schema.dunningState).where(eq(schema.dunningState.onchainSubId, subId));
    expect(row.attempt).toBe(2);
    expect(Math.abs(row.nextRetryAt.getTime() - (Date.now() + parseDuration(ladder[1])))).toBeLessThan(5000);

    // attempt 2 -> 3, delay should be ladder[2] = "5d"
    await db.update(schema.dunningState).set({ nextRetryAt: new Date(Date.now() - 1000) }).where(eq(schema.dunningState.onchainSubId, subId));
    await reconcileDunningState(db, 84532, async () => {});
    [row] = await db.select().from(schema.dunningState).where(eq(schema.dunningState.onchainSubId, subId));
    expect(row.attempt).toBe(3);
    expect(Math.abs(row.nextRetryAt.getTime() - (Date.now() + parseDuration(ladder[2])))).toBeLessThan(5000);

    // attempt 3 -> 4, delay should be ladder[3] = "7d"
    await db.update(schema.dunningState).set({ nextRetryAt: new Date(Date.now() - 1000) }).where(eq(schema.dunningState.onchainSubId, subId));
    await reconcileDunningState(db, 84532, async () => {});
    [row] = await db.select().from(schema.dunningState).where(eq(schema.dunningState.onchainSubId, subId));
    expect(row.attempt).toBe(4);
    expect(Math.abs(row.nextRetryAt.getTime() - (Date.now() + parseDuration(ladder[3])))).toBeLessThan(5000);

    // attempt 4, ladder.length is 4, so 4 < 4 is false -> exhausted, no ladder[4] access (which would be undefined)
    await db.update(schema.dunningState).set({ nextRetryAt: new Date(Date.now() - 1000) }).where(eq(schema.dunningState.onchainSubId, subId));
    await reconcileDunningState(db, 84532, async () => {});
    [row] = await db.select().from(schema.dunningState).where(eq(schema.dunningState.onchainSubId, subId));
    expect(row.exhausted).toBe(true);
    expect(row.attempt).toBe(4);
  });

  it("enqueues a notification for a newly past_due subscription's customer", async () => {
    const planId = await seedPlan();
    await db.insert(schema.merchant).values({ name: "Notif Test Co", ownerAddress: "0xabc0000000000000000000000000000000000a" }).onConflictDoNothing();
    const [merchantRow] = await db.select().from(schema.merchant).where(eq(schema.merchant.ownerAddress, "0xabc0000000000000000000000000000000000a"));
    const subId = await seedSub(planId, { subscriberAddress: "0x7770000000000000000000000000000000003c" });
    await db.insert(schema.customer).values({ merchantId: merchantRow.id, address: "0x7770000000000000000000000000000000003c", email: "sub@example.com" });
    const enqueueNotification = vi.fn();

    await reconcileDunningState(db, 84532, async () => {}, enqueueNotification);

    expect(enqueueNotification).toHaveBeenCalledWith({ type: "subscription.payment_failed", customerId: expect.any(String), data: { onchain_sub_id: subId, attempt: 1 } });
  });

  it("enqueues a notification again on a retry attempt", async () => {
    const planId = await seedPlan();
    await db.insert(schema.merchant).values({ name: "Notif Retry Co", ownerAddress: "0xabc0000000000000000000000000000000000a" }).onConflictDoNothing();
    const [merchantRow] = await db.select().from(schema.merchant).where(eq(schema.merchant.ownerAddress, "0xabc0000000000000000000000000000000000a"));
    const subId = await seedSub(planId, { subscriberAddress: "0x8880000000000000000000000000000000004d" });
    await db.insert(schema.customer).values({ merchantId: merchantRow.id, address: "0x8880000000000000000000000000000000004d", email: "retry@example.com" });
    await db.insert(schema.dunningState).values({
      onchainSubId: subId,
      attempt: 1,
      nextRetryAt: new Date(Date.now() - 1000),
      exhausted: false,
      ladder: ["1d", "3d", "5d", "7d"],
    });
    const enqueueNotification = vi.fn();

    await reconcileDunningState(db, 84532, async () => {}, enqueueNotification);

    expect(enqueueNotification).toHaveBeenCalledWith({ type: "subscription.payment_failed", customerId: expect.any(String), data: { onchain_sub_id: subId, attempt: 2 } });
  });

  it("does not throw when enqueueNotification is omitted", async () => {
    const planId = await seedPlan();
    const subId = await seedSub(planId);

    await expect(reconcileDunningState(db, 84532, async () => {})).resolves.not.toThrow();
    const [row] = await db.select().from(schema.dunningState).where(eq(schema.dunningState.onchainSubId, subId));
    expect(row).toBeDefined();
  });
});

describe("reconcileCanceledSubscriptions", () => {
  let container: StartedPostgreSqlContainer;
  let db: DbClient;
  let planCounter = 1000;
  let subCounter = 1000;

  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16").withDatabase("cadence_test").start();
    const url = container.getConnectionUri();
    const dbCwd = path.resolve(__dirname, "../../../packages/db");
    execSync("npx drizzle-kit migrate", { cwd: dbCwd, env: { ...process.env, DATABASE_URL: url }, stdio: "inherit" });
    execSync("npx drizzle-kit migrate --config drizzle.onchain.config.ts", { cwd: dbCwd, env: { ...process.env, DATABASE_URL: url }, stdio: "inherit" });
    db = createDbClient(url);
  }, 60_000);

  afterAll(async () => {
    await (db as DbClient & { $client: { end(): Promise<void> } }).$client.end();
    await container.stop();
  });

  async function seedCanceledPlan(overrides: Partial<typeof onchainSchema.onchainPlan.$inferInsert> = {}) {
    planCounter += 1;
    const onchainPlanId = String(planCounter);
    await db.insert(onchainSchema.onchainPlan).values({
      onchainPlanId,
      merchantAddress: "0xcba0000000000000000000000000000000000a",
      payoutSplit: "0xdef0000000000000000000000000000000000b",
      token: "0x0000000000000000000000000000000000000c",
      amount: "20000000",
      periodSeconds: 2592000n,
      trialSeconds: 0n,
      active: true,
      chainId: 84532,
      ...overrides,
    });
    return onchainPlanId;
  }

  async function seedCanceledSub(onchainPlanId: string, overrides: Partial<typeof onchainSchema.onchainSubscription.$inferInsert> = {}) {
    subCounter += 1;
    const onchainSubId = String(subCounter);
    await db.insert(onchainSchema.onchainSubscription).values({
      onchainSubId,
      onchainPlanId,
      subscriberAddress: "0x2220000000000000000000000000000000000e",
      status: "canceled",
      currentPeriodEnd: new Date(Date.now() - 60_000),
      pausedRemaining: 0n,
      pendingCancel: false,
      canceledAt: new Date(),
      chainId: 84532,
      ...overrides,
    });
    return onchainSubId;
  }

  it("fires subscription.canceled exactly once for a newly canceled subscription", async () => {
    const planId = await seedCanceledPlan();
    await db.insert(schema.merchant).values({ name: "Cancel Test Co", ownerAddress: "0xcba0000000000000000000000000000000000a" }).onConflictDoNothing();
    const subId = await seedCanceledSub(planId);
    const enqueueWebhookDelivery = vi.fn();

    await reconcileCanceledSubscriptions(db, 84532, enqueueWebhookDelivery);

    const logRows = await db.select().from(schema.notificationLog).where(and(eq(schema.notificationLog.onchainSubId, subId), eq(schema.notificationLog.eventType, "subscription.canceled")));
    expect(logRows).toHaveLength(1);
  });

  it("does not re-fire on a second reconciliation pass for the same subscription", async () => {
    const planId = await seedCanceledPlan();
    await db.insert(schema.merchant).values({ name: "Cancel Test Co 2", ownerAddress: "0xcba0000000000000000000000000000000000a" }).onConflictDoNothing();
    const subId = await seedCanceledSub(planId);

    await reconcileCanceledSubscriptions(db, 84532, async () => {});
    const enqueueWebhookDelivery = vi.fn();
    await reconcileCanceledSubscriptions(db, 84532, enqueueWebhookDelivery);

    expect(enqueueWebhookDelivery).not.toHaveBeenCalled();
    const logRows = await db.select().from(schema.notificationLog).where(and(eq(schema.notificationLog.onchainSubId, subId), eq(schema.notificationLog.eventType, "subscription.canceled")));
    expect(logRows).toHaveLength(1);
  });

  it("does not fire for a subscription that is not canceled", async () => {
    const planId = await seedCanceledPlan();
    await db.insert(schema.merchant).values({ name: "Cancel Test Co 3", ownerAddress: "0xcba0000000000000000000000000000000000a" }).onConflictDoNothing();
    const subId = await seedCanceledSub(planId, { status: "active" });
    const enqueueWebhookDelivery = vi.fn();

    await reconcileCanceledSubscriptions(db, 84532, enqueueWebhookDelivery);

    expect(enqueueWebhookDelivery).not.toHaveBeenCalled();
    const logRows = await db.select().from(schema.notificationLog).where(eq(schema.notificationLog.onchainSubId, subId));
    expect(logRows).toHaveLength(0);
  });

  it("respects the chainId filter", async () => {
    const planId = await seedCanceledPlan({ chainId: 999 });
    await db.insert(schema.merchant).values({ name: "Cancel Test Co 4", ownerAddress: "0xcba0000000000000000000000000000000000a" }).onConflictDoNothing();
    const subId = await seedCanceledSub(planId, { chainId: 999 });
    const enqueueWebhookDelivery = vi.fn();

    await reconcileCanceledSubscriptions(db, 84532, enqueueWebhookDelivery);

    expect(enqueueWebhookDelivery).not.toHaveBeenCalled();
    const logRows = await db.select().from(schema.notificationLog).where(eq(schema.notificationLog.onchainSubId, subId));
    expect(logRows).toHaveLength(0);
  });

  it("passes the subscriber's address as customerAddress so an opted-in customer gets a notification enqueued", async () => {
    const planId = await seedCanceledPlan();
    const [merchantRow] = await db.insert(schema.merchant).values({ name: "Cancel Test Co 5", ownerAddress: "0xcba0000000000000000000000000000000000a", livemode: false }).onConflictDoNothing().returning();
    const merchant = merchantRow ?? (await db.select().from(schema.merchant).where(eq(schema.merchant.ownerAddress, "0xcba0000000000000000000000000000000000a")))[0];
    const subId = await seedCanceledSub(planId, { subscriberAddress: "0x6660000000000000000000000000000000005e" });
    await db.insert(schema.customer).values({ merchantId: merchant.id, address: "0x6660000000000000000000000000000000005e", email: "canceled@example.com" });
    const enqueueNotification = vi.fn();

    await reconcileCanceledSubscriptions(db, 84532, async () => {}, enqueueNotification);

    expect(enqueueNotification).toHaveBeenCalledWith({ type: "subscription.canceled", customerId: expect.any(String), data: { onchain_sub_id: subId } });
  });
});

describe("reconcileTrialEndingSoon", () => {
  let container: StartedPostgreSqlContainer;
  let db: DbClient;
  let planCounter = 2000;
  let subCounter = 2000;

  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16").withDatabase("cadence_test").start();
    const url = container.getConnectionUri();
    const dbCwd = path.resolve(__dirname, "../../../packages/db");
    execSync("npx drizzle-kit migrate", { cwd: dbCwd, env: { ...process.env, DATABASE_URL: url }, stdio: "inherit" });
    execSync("npx drizzle-kit migrate --config drizzle.onchain.config.ts", { cwd: dbCwd, env: { ...process.env, DATABASE_URL: url }, stdio: "inherit" });
    db = createDbClient(url);
  }, 60_000);

  afterAll(async () => {
    await (db as DbClient & { $client: { end(): Promise<void> } }).$client.end();
    await container.stop();
  });

  async function seedTrialPlan(overrides: Partial<typeof onchainSchema.onchainPlan.$inferInsert> = {}) {
    planCounter += 1;
    const onchainPlanId = String(planCounter);
    await db.insert(onchainSchema.onchainPlan).values({
      onchainPlanId,
      merchantAddress: "0xfed0000000000000000000000000000000000a",
      payoutSplit: "0xdef0000000000000000000000000000000000b",
      token: "0x0000000000000000000000000000000000000c",
      amount: "20000000",
      periodSeconds: 2592000n,
      trialSeconds: 604800n,
      active: true,
      chainId: 84532,
      ...overrides,
    });
    return onchainPlanId;
  }

  async function seedTrialSub(onchainPlanId: string, currentPeriodEnd: Date, overrides: Partial<typeof onchainSchema.onchainSubscription.$inferInsert> = {}) {
    subCounter += 1;
    const onchainSubId = String(subCounter);
    await db.insert(onchainSchema.onchainSubscription).values({
      onchainSubId,
      onchainPlanId,
      subscriberAddress: "0x2220000000000000000000000000000000000e",
      status: "trialing",
      currentPeriodEnd,
      pausedRemaining: 0n,
      pendingCancel: false,
      chainId: 84532,
      ...overrides,
    });
    return onchainSubId;
  }

  const NOW = new Date("2026-07-13T00:00:00Z");

  it("fires trial_will_end for a trial ending in 2 days (within the 3-day window)", async () => {
    const planId = await seedTrialPlan();
    await db.insert(schema.merchant).values({ name: "Trial Test Co", ownerAddress: "0xfed0000000000000000000000000000000000a" }).onConflictDoNothing();
    const subId = await seedTrialSub(planId, new Date(NOW.getTime() + 2 * 86_400_000));
    const enqueueWebhookDelivery = vi.fn();

    await reconcileTrialEndingSoon(db, 84532, enqueueWebhookDelivery, undefined, NOW);

    expect(enqueueWebhookDelivery).toHaveBeenCalledTimes(0); // no webhook endpoint registered, but the log row still gets written
    const logRows = await db.select().from(schema.notificationLog).where(and(eq(schema.notificationLog.onchainSubId, subId), eq(schema.notificationLog.eventType, "subscription.trial_will_end")));
    expect(logRows).toHaveLength(1);
  });

  it("does not fire for a trial ending in 5 days (outside the 3-day window)", async () => {
    const planId = await seedTrialPlan();
    await db.insert(schema.merchant).values({ name: "Trial Test Co 2", ownerAddress: "0xfed0000000000000000000000000000000000a" }).onConflictDoNothing();
    const subId = await seedTrialSub(planId, new Date(NOW.getTime() + 5 * 86_400_000));

    await reconcileTrialEndingSoon(db, 84532, async () => {}, undefined, NOW);

    const logRows = await db.select().from(schema.notificationLog).where(eq(schema.notificationLog.onchainSubId, subId));
    expect(logRows).toHaveLength(0);
  });

  it("does not fire for a trial that already ended (in the past)", async () => {
    const planId = await seedTrialPlan();
    await db.insert(schema.merchant).values({ name: "Trial Test Co 3", ownerAddress: "0xfed0000000000000000000000000000000000a" }).onConflictDoNothing();
    const subId = await seedTrialSub(planId, new Date(NOW.getTime() - 60_000));

    await reconcileTrialEndingSoon(db, 84532, async () => {}, undefined, NOW);

    const logRows = await db.select().from(schema.notificationLog).where(eq(schema.notificationLog.onchainSubId, subId));
    expect(logRows).toHaveLength(0);
  });

  it("does not fire for a subscription that is not trialing", async () => {
    const planId = await seedTrialPlan();
    await db.insert(schema.merchant).values({ name: "Trial Test Co 4", ownerAddress: "0xfed0000000000000000000000000000000000a" }).onConflictDoNothing();
    const subId = await seedTrialSub(planId, new Date(NOW.getTime() + 2 * 86_400_000), { status: "active" });

    await reconcileTrialEndingSoon(db, 84532, async () => {}, undefined, NOW);

    const logRows = await db.select().from(schema.notificationLog).where(eq(schema.notificationLog.onchainSubId, subId));
    expect(logRows).toHaveLength(0);
  });

  it("does not re-fire on a second reconciliation pass", async () => {
    const planId = await seedTrialPlan();
    await db.insert(schema.merchant).values({ name: "Trial Test Co 5", ownerAddress: "0xfed0000000000000000000000000000000000a" }).onConflictDoNothing();
    const subId = await seedTrialSub(planId, new Date(NOW.getTime() + 2 * 86_400_000));

    await reconcileTrialEndingSoon(db, 84532, async () => {}, undefined, NOW);
    const logRowsFirst = await db.select().from(schema.notificationLog).where(and(eq(schema.notificationLog.onchainSubId, subId), eq(schema.notificationLog.eventType, "subscription.trial_will_end")));
    expect(logRowsFirst).toHaveLength(1);

    await reconcileTrialEndingSoon(db, 84532, async () => {}, undefined, NOW);
    const logRowsSecond = await db.select().from(schema.notificationLog).where(and(eq(schema.notificationLog.onchainSubId, subId), eq(schema.notificationLog.eventType, "subscription.trial_will_end")));
    expect(logRowsSecond).toHaveLength(1);
  });

  it("passes the subscriber's address as customerAddress so an opted-in customer gets a notification enqueued", async () => {
    const planId = await seedTrialPlan();
    const [merchantRow] = await db.insert(schema.merchant).values({ name: "Trial Test Co 6", ownerAddress: "0xfed0000000000000000000000000000000000a", livemode: false }).onConflictDoNothing().returning();
    const merchant = merchantRow ?? (await db.select().from(schema.merchant).where(eq(schema.merchant.ownerAddress, "0xfed0000000000000000000000000000000000a")))[0];
    const subId = await seedTrialSub(planId, new Date(NOW.getTime() + 2 * 86_400_000), { subscriberAddress: "0x7770000000000000000000000000000000006f" });
    await db.insert(schema.customer).values({ merchantId: merchant.id, address: "0x7770000000000000000000000000000000006f", email: "trial@example.com" });
    const enqueueNotification = vi.fn();

    await reconcileTrialEndingSoon(db, 84532, async () => {}, enqueueNotification, NOW);

    expect(enqueueNotification).toHaveBeenCalledWith({ type: "subscription.trial_will_end", customerId: expect.any(String), data: { onchain_sub_id: subId } });
  });
});
