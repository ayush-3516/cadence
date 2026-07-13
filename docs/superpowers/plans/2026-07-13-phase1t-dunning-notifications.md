# Phase 1t: Dunning Email Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Send email notifications (via Resend) to opted-in customers on `payment_failed`, `subscription_canceled` (subscriber-initiated only), and `trial_will_end` (3 days prior) — and, for the latter two, fire their webhook events for the first time (they currently never fire at all).

**Architecture:** `emitEvent` (the existing webhook-firing function) gains an optional `customerAddress` param and `enqueueNotification` callback — when both are present and the event type is notifiable, it looks up the customer's email and enqueues a `notification-queue` job. Two new polling functions in `dunning.ts`, structured identically to the file's existing `payment_failed` detection, fire the two previously-nonexistent events by reconciling settled DB state (not raw chain logs — reorg-safe, matching the existing pattern). A new `notification_log` table dedupes the two one-shot event types. A new `notifications.ts` renders 3 plain-string email templates and sends via a raw `fetch` to Resend's REST API (no new npm dependency), mirroring `webhook-delivery.ts`'s existing style.

**Tech Stack:** BullMQ (existing), Drizzle ORM/Postgres (existing), raw `fetch` (existing pattern, no new deps), Vitest + Testcontainers (existing).

## Global Constraints

- No changes to `packages/contracts` — `subscription.canceled` covers only subscriber-initiated cancellation (the on-chain `Canceled` event already fires for this path today); dunning-ladder exhaustion has no permissionless finalize function and is explicitly out of scope.
- No dashboard/portal UI changes. No changes to `apps/api` (the customer email opt-in endpoint already exists).
- `customer.email`'s presence is the sole opt-in signal — no new boolean/flag field.
- No new npm dependency for email sending — raw `fetch` to `https://api.resend.com/emails`, matching `webhook-delivery.ts`'s existing raw-fetch-with-timeout style.
- Failed notification sends are not retried at the application level (PRD: "low priority; non-blocking") — unlike `webhook-queue`'s explicit 8-attempt backoff ladder.
- All new/changed function signatures that existing tests call must keep new parameters **optional**, so existing call sites and tests remain valid without modification (mirrors `emitEvent`'s own existing optional `onchainTxHash` param).
- Money/time math conventions from the existing codebase apply: `numeric(78,0)` for on-chain sub IDs, `timestamp with time zone` for all timestamps.

---

### Task 1: `notification_log` table (`packages/db`)

**Files:**
- Modify: `packages/db/src/schema.ts`
- Create: `packages/db/migrations/0007_add_notification_log.sql` (generated, not hand-written — see Step 3)
- Create: `packages/db/migrations/meta/0007_snapshot.json` (generated)
- Modify: `packages/db/migrations/meta/_journal.json` (generated)
- Test: `packages/db/test/notification-log-schema.test.ts`

**Interfaces:**
- Produces: `schema.notificationLog` — Drizzle table `notification_log(onchain_sub_id NUMERIC(78,0), event_type TEXT, sent_at TIMESTAMPTZ, PRIMARY KEY(onchain_sub_id, event_type))`. Consumed by Tasks 4 and 5 (the two new reconciliation functions' dedupe checks).

- [ ] **Step 1: Add the table to the schema**

Modify `packages/db/src/schema.ts` — add near `dunningState` (after its definition, before the `webhookStatusEnum` block):

```typescript
export const notificationLog = pgTable(
  "notification_log",
  {
    onchainSubId: numeric("onchain_sub_id", { precision: 78, scale: 0 }).notNull(),
    eventType: text("event_type").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.onchainSubId, table.eventType] })],
);
```

`primaryKey` is already imported in this file (used by `analyticsDaily`) — no new import needed.

- [ ] **Step 2: Write the failing schema test**

```typescript
// packages/db/test/notification-log-schema.test.ts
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
```

- [ ] **Step 3: Generate the migration**

Run: `cd packages/db && npm run generate`
Expected: drizzle-kit detects the new `notification_log` table and writes `migrations/0007_add_notification_log.sql` (or a similarly auto-named file if drizzle-kit picks a random tag — rename it to `0007_add_notification_log.sql` for clarity if it doesn't match, and update the corresponding `tag` field in `migrations/meta/_journal.json` to match), plus `migrations/meta/0007_snapshot.json`, and appends an entry to `migrations/meta/_journal.json`. Read the generated SQL file to confirm it contains exactly a `CREATE TABLE "notification_log" (...)` statement with a composite primary key on `(onchain_sub_id, event_type)` — matching the table defined in Step 1.

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd packages/db && npx vitest run test/notification-log-schema.test.ts`
Expected: PASS (3/3). This runs `drizzle-kit migrate` against a fresh testcontainer, which applies the new migration from Step 3.

- [ ] **Step 5: Typecheck**

Run: `cd packages/db && npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 6: Rebuild the package so downstream workspaces see the new export**

Run: `cd packages/db && npm run build`
Expected: exit 0. (`apps/worker` imports `@cadence/db` from its built `dist/`, per this monorepo's established pattern — a stale build here would cause spurious "property does not exist" errors in later tasks, a documented recurring gotcha in this codebase.)

- [ ] **Step 7: Commit**

```bash
git add packages/db/src/schema.ts packages/db/migrations/ packages/db/test/notification-log-schema.test.ts
git commit -m "Add notification_log table for dunning-email dedupe"
```

---

### Task 2: Extend `emitEvent` with notification enqueue (`apps/worker`)

**Files:**
- Modify: `apps/worker/src/events.ts`
- Modify: `apps/worker/test/events.test.ts`

**Interfaces:**
- Consumes: `schema.customer` (existing, `packages/db/src/schema.ts` — `{ id, merchantId, address, email, createdAt }`).
- Produces: `EmitEventParams` gains an optional `customerAddress?: string`. `emitEvent`'s signature gains an optional 4th param `enqueueNotification?: (params: { type: string; customerId: string; data: object }) => Promise<void>`. When `enqueueNotification` and `params.customerAddress` are both provided and `params.type` is in the new exported `NOTIFIABLE_EVENT_TYPES` set, `emitEvent` looks up `schema.customer` by `(merchantId, customerAddress)` and, if `customer.email` is non-null, calls `enqueueNotification({ type, customerId: customer.id, data })`. Consumed by Task 3 (dunning.ts's existing payment_failed emission), Task 4, and Task 5.

- [ ] **Step 1: Write the failing tests**

Add to `apps/worker/test/events.test.ts`, inside the existing `describe("emitEvent", ...)` block, after the last existing `it(...)` (the `"stores onchainTxHash..."` test):

```typescript
  async function seedCustomer(merchantId: string, address: string, email: string | null) {
    const [row] = await db.insert(schema.customer).values({ merchantId, address, email: email ?? undefined }).returning();
    return row;
  }

  it("enqueues a notification when customerAddress is given, the type is notifiable, and the customer has an email", async () => {
    const merchant = await seedMerchant();
    const customer = await seedCustomer(merchant.id, "0x2220000000000000000000000000000000000e", "customer@example.com");
    const enqueueNotification = vi.fn();

    await emitEvent(
      db,
      { merchantId: merchant.id, type: "subscription.payment_failed", data: { onchain_sub_id: "1" }, customerAddress: customer.address },
      vi.fn(),
      enqueueNotification,
    );

    expect(enqueueNotification).toHaveBeenCalledWith({ type: "subscription.payment_failed", customerId: customer.id, data: { onchain_sub_id: "1" } });
  });

  it("does not enqueue a notification when the customer has no email on file", async () => {
    const merchant = await seedMerchant();
    const customer = await seedCustomer(merchant.id, "0x3330000000000000000000000000000000000f", null);
    const enqueueNotification = vi.fn();

    await emitEvent(
      db,
      { merchantId: merchant.id, type: "subscription.payment_failed", data: {}, customerAddress: customer.address },
      vi.fn(),
      enqueueNotification,
    );

    expect(enqueueNotification).not.toHaveBeenCalled();
  });

  it("does not enqueue a notification for a non-notifiable event type even with a customerAddress and email", async () => {
    const merchant = await seedMerchant();
    const customer = await seedCustomer(merchant.id, "0x4440000000000000000000000000000000001a", "customer@example.com");
    const enqueueNotification = vi.fn();

    await emitEvent(db, { merchantId: merchant.id, type: "subscription.renewed", data: {}, customerAddress: customer.address }, vi.fn(), enqueueNotification);

    expect(enqueueNotification).not.toHaveBeenCalled();
  });

  it("does not throw when enqueueNotification is omitted, even for a notifiable type with a customerAddress", async () => {
    const merchant = await seedMerchant();
    const customer = await seedCustomer(merchant.id, "0x5550000000000000000000000000000000002b", "customer@example.com");

    await expect(
      emitEvent(db, { merchantId: merchant.id, type: "subscription.payment_failed", data: {}, customerAddress: customer.address }, vi.fn()),
    ).resolves.not.toThrow();
  });

  it("does not enqueue a notification when no customer row exists for the given address", async () => {
    const merchant = await seedMerchant();
    const enqueueNotification = vi.fn();

    await emitEvent(
      db,
      { merchantId: merchant.id, type: "subscription.payment_failed", data: {}, customerAddress: "0x9990000000000000000000000000000000009f" },
      vi.fn(),
      enqueueNotification,
    );

    expect(enqueueNotification).not.toHaveBeenCalled();
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd apps/worker && npx vitest run test/events.test.ts`
Expected: FAIL — `enqueueNotification` is not called anywhere yet (current `emitEvent` has no 4th param or notification logic).

- [ ] **Step 3: Implement**

Replace `apps/worker/src/events.ts` in full:

```typescript
import { and, eq } from "drizzle-orm";
import { schema } from "@cadence/db";
import type { DbClient } from "@cadence/db";

export interface EmitEventParams {
  merchantId: string;
  type: string;
  data: object;
  onchainTxHash?: string;
  customerAddress?: string;
}

export const NOTIFIABLE_EVENT_TYPES = new Set(["subscription.payment_failed", "subscription.canceled", "subscription.trial_will_end"]);

export async function emitEvent(
  db: DbClient,
  params: EmitEventParams,
  enqueueDelivery: (deliveryId: string) => Promise<void>,
  enqueueNotification?: (params: { type: string; customerId: string; data: object }) => Promise<void>,
): Promise<void> {
  const [merchant] = await db.select().from(schema.merchant).where(eq(schema.merchant.id, params.merchantId));
  if (!merchant) {
    throw new Error(`emitEvent: no merchant found for id ${params.merchantId}`);
  }

  const [evt] = await db
    .insert(schema.event)
    .values({
      merchantId: params.merchantId,
      type: params.type,
      data: params.data,
      onchainTxHash: params.onchainTxHash,
      livemode: merchant.livemode,
    })
    .returning();

  const endpoints = await db
    .select()
    .from(schema.webhookEndpoint)
    .where(and(eq(schema.webhookEndpoint.merchantId, params.merchantId), eq(schema.webhookEndpoint.status, "enabled")));

  const matching = endpoints.filter((endpoint) => {
    const enabledEvents = endpoint.enabledEvents as string[];
    return enabledEvents.includes("*") || enabledEvents.includes(params.type);
  });

  for (const endpoint of matching) {
    const payload = { id: `evt_${evt.id}`, type: evt.type, created: evt.createdAt.toISOString(), livemode: evt.livemode, data: evt.data };
    const [delivery] = await db
      .insert(schema.webhookDelivery)
      .values({ endpointId: endpoint.id, eventId: evt.id, eventType: params.type, payload })
      .returning();
    await enqueueDelivery(delivery.id);
  }

  if (enqueueNotification && params.customerAddress && NOTIFIABLE_EVENT_TYPES.has(params.type)) {
    const [customer] = await db
      .select()
      .from(schema.customer)
      .where(and(eq(schema.customer.merchantId, params.merchantId), eq(schema.customer.address, params.customerAddress)));
    if (customer?.email) {
      await enqueueNotification({ type: params.type, customerId: customer.id, data: params.data });
    }
  }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd apps/worker && npx vitest run test/events.test.ts`
Expected: PASS (all tests — the 7 pre-existing plus the 5 new ones — 12/12 total).

- [ ] **Step 5: Typecheck**

Run: `cd apps/worker && npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add apps/worker/src/events.ts apps/worker/test/events.test.ts
git commit -m "Extend emitEvent to enqueue notifications for notifiable event types"
```

---

### Task 3: Wire notification enqueue into the existing `payment_failed` emission (`apps/worker`)

**Files:**
- Modify: `apps/worker/src/dunning.ts`
- Modify: `apps/worker/test/dunning.test.ts`

**Interfaces:**
- Consumes: `emitEvent`'s new 4th param and `customerAddress` field (Task 2).
- Produces: `reconcileDunningState`'s signature gains an optional 4th param: `reconcileDunningState(db, chainId, enqueueWebhookDelivery, enqueueNotification?)`. `enqueueNotification` has the same shape as `emitEvent`'s new param. Threaded through to `createRowsForNewFailures` and `advanceOrExhaustRepeatFailures` (both already take `enqueueWebhookDelivery` — they gain the same optional 4th param), and both of their existing `emitEvent` calls gain `customerAddress: sub.subscriberAddress` and pass through `enqueueNotification`. Consumed by Task 8 (queues.ts wiring).

- [ ] **Step 1: Write the failing test**

Add to `apps/worker/test/dunning.test.ts`, inside the existing `describe("reconcileDunningState", ...)` block, after the last existing `it(...)` (the ladder-walk test):

```typescript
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
```

Add `vi` to the existing `vitest` import at the top of the file (currently `import { afterAll, beforeAll, describe, expect, it } from "vitest";` — add `vi`).

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd apps/worker && npx vitest run test/dunning.test.ts`
Expected: FAIL — `reconcileDunningState` doesn't accept or use a 4th param yet.

- [ ] **Step 3: Implement**

Modify `apps/worker/src/dunning.ts`. Change the `reconcileDunningState` function signature and body:

```typescript
export async function reconcileDunningState(
  db: DbClient,
  chainId: number,
  enqueueWebhookDelivery: (deliveryId: string) => Promise<void>,
  enqueueNotification?: (params: { type: string; customerId: string; data: object }) => Promise<void>,
): Promise<void> {
  await createRowsForNewFailures(db, chainId, enqueueWebhookDelivery, enqueueNotification);
  await deleteRowsForRecoveredSubscriptions(db, chainId);
  await advanceOrExhaustRepeatFailures(db, chainId, enqueueWebhookDelivery, enqueueNotification);
}
```

Change `createRowsForNewFailures`'s signature and its `emitEvent` call:

```typescript
async function createRowsForNewFailures(
  db: DbClient,
  chainId: number,
  enqueueWebhookDelivery: (deliveryId: string) => Promise<void>,
  enqueueNotification?: (params: { type: string; customerId: string; data: object }) => Promise<void>,
): Promise<void> {
```

(signature only — the function body is unchanged except the `emitEvent` call, which becomes:)

```typescript
    if (merchant) {
      await emitEvent(
        db,
        { merchantId: merchant.id, type: "subscription.payment_failed", data: { onchain_sub_id: sub.onchainSubId, attempt: 1 }, customerAddress: sub.subscriberAddress },
        async (deliveryId) => {
          await enqueueWebhookDelivery(deliveryId);
        },
        enqueueNotification,
      );
    }
```

Change `advanceOrExhaustRepeatFailures`'s signature and its `emitEvent` call identically:

```typescript
async function advanceOrExhaustRepeatFailures(
  db: DbClient,
  chainId: number,
  enqueueWebhookDelivery: (deliveryId: string) => Promise<void>,
  enqueueNotification?: (params: { type: string; customerId: string; data: object }) => Promise<void>,
): Promise<void> {
```

```typescript
      if (merchant) {
        await emitEvent(
          db,
          { merchantId: merchant.id, type: "subscription.payment_failed", data: { onchain_sub_id: dunning.onchainSubId, attempt: nextAttempt }, customerAddress: sub.subscriberAddress },
          async (deliveryId) => {
            await enqueueWebhookDelivery(deliveryId);
          },
          enqueueNotification,
        );
      }
```

Note: `sub` is already in scope in `advanceOrExhaustRepeatFailures`'s loop (`for (const { dunning, sub } of dueForRetryCheck)`), so `sub.subscriberAddress` requires no new query.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd apps/worker && npx vitest run test/dunning.test.ts`
Expected: PASS (all tests — the 8 pre-existing plus the 3 new ones — 11/11 total).

- [ ] **Step 5: Typecheck**

Run: `cd apps/worker && npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add apps/worker/src/dunning.ts apps/worker/test/dunning.test.ts
git commit -m "Thread notification enqueue through payment_failed dunning emission"
```

---

### Task 4: `reconcileCanceledSubscriptions` (`apps/worker`)

**Files:**
- Modify: `apps/worker/src/dunning.ts`
- Modify: `apps/worker/test/dunning.test.ts`

**Interfaces:**
- Consumes: `schema.notificationLog` (Task 1), `emitEvent` with `customerAddress` + `enqueueNotification` (Tasks 2-3).
- Produces: `reconcileCanceledSubscriptions(db: DbClient, chainId: number, enqueueWebhookDelivery: (deliveryId: string) => Promise<void>, enqueueNotification?: (params: { type: string; customerId: string; data: object }) => Promise<void>): Promise<void>`. Fires `subscription.canceled` exactly once per subscription. Consumed by Task 8 (queues.ts wiring).

- [ ] **Step 1: Write the failing tests**

Add to `apps/worker/test/dunning.test.ts`, as a new top-level `describe` block after the existing `describe("reconcileDunningState", ...)` block closes:

```typescript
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
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd apps/worker && npx vitest run test/dunning.test.ts`
Expected: FAIL — `reconcileCanceledSubscriptions` is not exported/defined yet.

- [ ] **Step 3: Implement**

Add to `apps/worker/src/dunning.ts`, after `advanceOrExhaustRepeatFailures` (at the end of the file):

```typescript
export async function reconcileCanceledSubscriptions(
  db: DbClient,
  chainId: number,
  enqueueWebhookDelivery: (deliveryId: string) => Promise<void>,
  enqueueNotification?: (params: { type: string; customerId: string; data: object }) => Promise<void>,
): Promise<void> {
  const alreadyNotified = await db
    .select({ onchainSubId: schema.notificationLog.onchainSubId })
    .from(schema.notificationLog)
    .where(eq(schema.notificationLog.eventType, "subscription.canceled"));
  const notifiedIds = alreadyNotified.map((r) => r.onchainSubId);

  const newlyCanceled = await db
    .select()
    .from(onchainSchema.onchainSubscription)
    .where(
      and(
        eq(onchainSchema.onchainSubscription.status, "canceled"),
        eq(onchainSchema.onchainSubscription.chainId, chainId),
        notifiedIds.length > 0 ? notInArray(onchainSchema.onchainSubscription.onchainSubId, notifiedIds) : undefined,
      ),
    );

  for (const sub of newlyCanceled) {
    const [plan] = await db.select().from(onchainSchema.onchainPlan).where(eq(onchainSchema.onchainPlan.onchainPlanId, sub.onchainPlanId));
    if (!plan) continue;

    const [merchant] = await db
      .select()
      .from(schema.merchant)
      .where(and(eq(schema.merchant.ownerAddress, plan.merchantAddress), eq(schema.merchant.livemode, false)));
    if (!merchant) continue;

    await emitEvent(
      db,
      { merchantId: merchant.id, type: "subscription.canceled", data: { onchain_sub_id: sub.onchainSubId }, customerAddress: sub.subscriberAddress },
      async (deliveryId) => {
        await enqueueWebhookDelivery(deliveryId);
      },
      enqueueNotification,
    );

    await db.insert(schema.notificationLog).values({ onchainSubId: sub.onchainSubId, eventType: "subscription.canceled" });
    console.log(`dunning: subscription_canceled subId=${sub.onchainSubId}`);
  }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd apps/worker && npx vitest run test/dunning.test.ts`
Expected: PASS (all tests — 11 pre-existing plus 5 new — 16/16 total).

- [ ] **Step 5: Typecheck**

Run: `cd apps/worker && npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add apps/worker/src/dunning.ts apps/worker/test/dunning.test.ts
git commit -m "Add reconcileCanceledSubscriptions to fire subscription.canceled"
```

---

### Task 5: `reconcileTrialEndingSoon` (`apps/worker`)

**Files:**
- Modify: `apps/worker/src/dunning.ts`
- Modify: `apps/worker/test/dunning.test.ts`

**Interfaces:**
- Consumes: same as Task 4.
- Produces: `reconcileTrialEndingSoon(db: DbClient, chainId: number, enqueueWebhookDelivery: (deliveryId: string) => Promise<void>, enqueueNotification?: (params: { type: string; customerId: string; data: object }) => Promise<void>, now?: Date): Promise<void>`. Fires `subscription.trial_will_end` exactly once per subscription, for `trialing` subs whose `current_period_end` (trial end) falls within the next 3 days. The optional `now` param (defaulting to `new Date()`) exists solely so tests can inject a fixed clock rather than relying on real wall-clock timing. Consumed by Task 8.

- [ ] **Step 1: Write the failing tests**

Add to `apps/worker/test/dunning.test.ts`, as a new top-level `describe` block after `reconcileCanceledSubscriptions`'s block closes. This reuses the same `seedCanceledPlan`-style helper shape but for trialing subs — define fresh local helpers to keep this block self-contained:

```typescript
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
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd apps/worker && npx vitest run test/dunning.test.ts`
Expected: FAIL — `reconcileTrialEndingSoon` is not exported/defined yet.

- [ ] **Step 3: Implement**

Add to `apps/worker/src/dunning.ts`, after `reconcileCanceledSubscriptions`:

```typescript
const TRIAL_ENDING_SOON_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

export async function reconcileTrialEndingSoon(
  db: DbClient,
  chainId: number,
  enqueueWebhookDelivery: (deliveryId: string) => Promise<void>,
  enqueueNotification?: (params: { type: string; customerId: string; data: object }) => Promise<void>,
  now: Date = new Date(),
): Promise<void> {
  const alreadyNotified = await db
    .select({ onchainSubId: schema.notificationLog.onchainSubId })
    .from(schema.notificationLog)
    .where(eq(schema.notificationLog.eventType, "subscription.trial_will_end"));
  const notifiedIds = alreadyNotified.map((r) => r.onchainSubId);

  const windowEnd = new Date(now.getTime() + TRIAL_ENDING_SOON_WINDOW_MS);

  const endingSoon = await db
    .select()
    .from(onchainSchema.onchainSubscription)
    .where(
      and(
        eq(onchainSchema.onchainSubscription.status, "trialing"),
        eq(onchainSchema.onchainSubscription.chainId, chainId),
        gte(onchainSchema.onchainSubscription.currentPeriodEnd, now),
        lte(onchainSchema.onchainSubscription.currentPeriodEnd, windowEnd),
        notifiedIds.length > 0 ? notInArray(onchainSchema.onchainSubscription.onchainSubId, notifiedIds) : undefined,
      ),
    );

  for (const sub of endingSoon) {
    const [plan] = await db.select().from(onchainSchema.onchainPlan).where(eq(onchainSchema.onchainPlan.onchainPlanId, sub.onchainPlanId));
    if (!plan) continue;

    const [merchant] = await db
      .select()
      .from(schema.merchant)
      .where(and(eq(schema.merchant.ownerAddress, plan.merchantAddress), eq(schema.merchant.livemode, false)));
    if (!merchant) continue;

    await emitEvent(
      db,
      { merchantId: merchant.id, type: "subscription.trial_will_end", data: { onchain_sub_id: sub.onchainSubId }, customerAddress: sub.subscriberAddress },
      async (deliveryId) => {
        await enqueueWebhookDelivery(deliveryId);
      },
      enqueueNotification,
    );

    await db.insert(schema.notificationLog).values({ onchainSubId: sub.onchainSubId, eventType: "subscription.trial_will_end" });
    console.log(`dunning: trial_will_end subId=${sub.onchainSubId}`);
  }
}
```

Add `gte` and `lte` to the existing drizzle-orm import at the top of the file (currently `import { and, eq, lte, ne, notInArray, sql } from "drizzle-orm";` — `lte` is already imported; add `gte`).

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd apps/worker && npx vitest run test/dunning.test.ts`
Expected: PASS (all tests — 16 pre-existing plus 6 new — 22/22 total).

- [ ] **Step 5: Typecheck**

Run: `cd apps/worker && npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add apps/worker/src/dunning.ts apps/worker/test/dunning.test.ts
git commit -m "Add reconcileTrialEndingSoon to fire subscription.trial_will_end"
```

---

### Task 6: Email templates (`apps/worker`)

**Files:**
- Create: `apps/worker/src/notifications.ts`
- Create: `apps/worker/test/notifications.test.ts`

**Interfaces:**
- Produces: `renderTemplate(type: string, data: object, portalBaseUrl: string): { subject: string; html: string } | null`, exported from `apps/worker/src/notifications.ts`. Handles exactly the three `NOTIFIABLE_EVENT_TYPES` values (Task 2); returns `null` for anything else. Consumed by Task 7 (`processNotificationJob`, added to this same file in the next task).

- [ ] **Step 1: Write the failing tests**

```typescript
// apps/worker/test/notifications.test.ts
import { describe, expect, it } from "vitest";
import { renderTemplate } from "../src/notifications.js";

describe("renderTemplate", () => {
  it("renders subscription.payment_failed with a subscription link", () => {
    const result = renderTemplate("subscription.payment_failed", { onchain_sub_id: "42" }, "https://app.cadence.dev");

    expect(result).not.toBeNull();
    expect(result!.subject).toBe("Action needed: your subscription payment failed");
    expect(result!.html).toContain("https://app.cadence.dev/portal/subscriptions/42");
    expect(result!.html).toContain("Top up");
  });

  it("renders subscription.trial_will_end with a subscription link", () => {
    const result = renderTemplate("subscription.trial_will_end", { onchain_sub_id: "7" }, "https://app.cadence.dev");

    expect(result).not.toBeNull();
    expect(result!.subject).toBe("Your trial ends in 3 days");
    expect(result!.html).toContain("https://app.cadence.dev/portal/subscriptions/7");
  });

  it("renders subscription.canceled with no subscription link", () => {
    const result = renderTemplate("subscription.canceled", { onchain_sub_id: "9" }, "https://app.cadence.dev");

    expect(result).not.toBeNull();
    expect(result!.subject).toBe("Your subscription has been canceled");
    expect(result!.html).not.toContain("https://app.cadence.dev/portal/subscriptions");
  });

  it("returns null for an unrecognized event type", () => {
    expect(renderTemplate("subscription.renewed", { onchain_sub_id: "1" }, "https://app.cadence.dev")).toBeNull();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd apps/worker && npx vitest run test/notifications.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```typescript
// apps/worker/src/notifications.ts
export function renderTemplate(type: string, data: object, portalBaseUrl: string): { subject: string; html: string } | null {
  switch (type) {
    case "subscription.payment_failed":
      return {
        subject: "Action needed: your subscription payment failed",
        html: `<p>Your last payment didn't go through. Top up your wallet balance to keep your subscription active.</p>
               <p><a href="${portalBaseUrl}/portal/subscriptions/${(data as { onchain_sub_id: string }).onchain_sub_id}">View subscription</a></p>`,
      };
    case "subscription.trial_will_end":
      return {
        subject: "Your trial ends in 3 days",
        html: `<p>Your trial period ends in 3 days. Make sure your wallet is funded to continue seamlessly.</p>
               <p><a href="${portalBaseUrl}/portal/subscriptions/${(data as { onchain_sub_id: string }).onchain_sub_id}">View subscription</a></p>`,
      };
    case "subscription.canceled":
      return {
        subject: "Your subscription has been canceled",
        html: `<p>Your subscription has been canceled and you will not be charged again.</p>`,
      };
    default:
      return null;
  }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd apps/worker && npx vitest run test/notifications.test.ts`
Expected: PASS (4/4).

- [ ] **Step 5: Typecheck**

Run: `cd apps/worker && npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add apps/worker/src/notifications.ts apps/worker/test/notifications.test.ts
git commit -m "Add email templates for dunning notifications"
```

---

### Task 7: `processNotificationJob` (`apps/worker`)

**Files:**
- Modify: `apps/worker/src/notifications.ts`
- Modify: `apps/worker/test/notifications.test.ts`

**Interfaces:**
- Consumes: `renderTemplate` (Task 6), `schema.customer` (existing).
- Produces: `processNotificationJob(db: DbClient, config: { resendApiKey: string; emailFromAddress: string; portalBaseUrl: string }, job: { type: string; customerId: string; data: object }): Promise<void>`. Consumed by Task 8 (queues.ts's notification worker).

- [ ] **Step 1: Write the failing tests**

Add to `apps/worker/test/notifications.test.ts`. This file needs a Postgres testcontainer (to seed a real `customer` row) and a local HTTP server standing in for Resend's API — mirroring `webhook-delivery.test.ts`'s exact pattern. Replace the file's imports and add a new `describe` block:

```typescript
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { PostgreSqlContainer, StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { execSync } from "node:child_process";
import path from "node:path";
import { createServer, type Server } from "node:http";
import { eq } from "drizzle-orm";
import { createDbClient, schema, type DbClient } from "@cadence/db";
import { renderTemplate, processNotificationJob } from "../src/notifications.js";

describe("renderTemplate", () => {
  // ...unchanged from Task 6...
});

describe("processNotificationJob", () => {
  let container: StartedPostgreSqlContainer;
  let db: DbClient;
  let server: Server;
  let serverPort: number;
  let receivedRequests: { headers: Record<string, string | string[] | undefined>; body: string }[] = [];
  let responseStatus = 200;

  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16").withDatabase("cadence_test").start();
    const url = container.getConnectionUri();
    const dbCwd = path.resolve(__dirname, "../../../packages/db");
    execSync("npx drizzle-kit migrate", { cwd: dbCwd, env: { ...process.env, DATABASE_URL: url }, stdio: "inherit" });
    db = createDbClient(url);

    server = createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        receivedRequests.push({ headers: req.headers, body });
        res.writeHead(responseStatus);
        res.end("{}");
      });
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    serverPort = (server.address() as { port: number }).port;
  }, 60_000);

  afterEach(() => {
    receivedRequests = [];
    responseStatus = 200;
  });

  afterAll(async () => {
    await (db as DbClient & { $client: { end(): Promise<void> } }).$client.end();
    await container.stop();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  async function seedCustomer(email: string | null) {
    const [merchant] = await db.insert(schema.merchant).values({ name: "Notif Job Test", ownerAddress: `0x${Date.now()}${Math.random()}`.padEnd(42, "0").slice(0, 42), livemode: false }).returning();
    const [customer] = await db.insert(schema.customer).values({ merchantId: merchant.id, address: "0x1230000000000000000000000000000000000f", email: email ?? undefined }).returning();
    return customer;
  }

  const testConfig = { resendApiKey: "re_test_key", emailFromAddress: "billing@cadence.dev", portalBaseUrl: "https://app.cadence.dev" };

  it("sends an email via the configured provider URL with the correct headers and body", async () => {
    const customer = await seedCustomer("recipient@example.com");

    await processNotificationJob(db, { ...testConfig, resendApiUrl: `http://127.0.0.1:${serverPort}` }, { type: "subscription.payment_failed", customerId: customer.id, data: { onchain_sub_id: "42" } });

    expect(receivedRequests).toHaveLength(1);
    const [req] = receivedRequests;
    expect(req.headers.authorization).toBe("Bearer re_test_key");
    const body = JSON.parse(req.body);
    expect(body.to).toBe("recipient@example.com");
    expect(body.from).toBe("billing@cadence.dev");
    expect(body.subject).toBe("Action needed: your subscription payment failed");
    expect(body.html).toContain("https://app.cadence.dev/portal/subscriptions/42");
  });

  it("is a silent no-op when the customer has no email on file at send time", async () => {
    const customer = await seedCustomer(null);

    await processNotificationJob(db, { ...testConfig, resendApiUrl: `http://127.0.0.1:${serverPort}` }, { type: "subscription.payment_failed", customerId: customer.id, data: {} });

    expect(receivedRequests).toHaveLength(0);
  });

  it("is a silent no-op when the customer no longer exists", async () => {
    await processNotificationJob(db, { ...testConfig, resendApiUrl: `http://127.0.0.1:${serverPort}` }, { type: "subscription.payment_failed", customerId: "00000000-0000-0000-0000-000000000000", data: {} });

    expect(receivedRequests).toHaveLength(0);
  });

  it("is a silent no-op for an unrecognized event type", async () => {
    const customer = await seedCustomer("recipient2@example.com");

    await processNotificationJob(db, { ...testConfig, resendApiUrl: `http://127.0.0.1:${serverPort}` }, { type: "subscription.renewed", customerId: customer.id, data: {} });

    expect(receivedRequests).toHaveLength(0);
  });

  it("does not throw when the provider responds with a non-2xx status", async () => {
    responseStatus = 500;
    const customer = await seedCustomer("recipient3@example.com");

    await expect(
      processNotificationJob(db, { ...testConfig, resendApiUrl: `http://127.0.0.1:${serverPort}` }, { type: "subscription.payment_failed", customerId: customer.id, data: { onchain_sub_id: "1" } }),
    ).resolves.not.toThrow();
  });
});
```

Note: the test config includes a `resendApiUrl` override (pointing at the local test server) that production config won't set — this is threaded through Step 3's implementation as an optional config field defaulting to the real Resend endpoint, purely so this test can intercept the call without a live network dependency, matching `webhook-delivery.test.ts`'s exact same local-server-substitution approach (that file points `webhookEndpoint.url` at `http://127.0.0.1:${serverPort}` rather than mocking `fetch` globally).

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd apps/worker && npx vitest run test/notifications.test.ts`
Expected: FAIL — `processNotificationJob` is not exported/defined yet.

- [ ] **Step 3: Implement**

Add to `apps/worker/src/notifications.ts` (keep `renderTemplate` from Task 6 unchanged, add below it):

```typescript
import { eq } from "drizzle-orm";
import { schema } from "@cadence/db";
import type { DbClient } from "@cadence/db";

export interface NotificationConfig {
  resendApiKey: string;
  emailFromAddress: string;
  portalBaseUrl: string;
  resendApiUrl?: string; // overridable for tests; defaults to the real Resend endpoint
}

export async function processNotificationJob(
  db: DbClient,
  config: NotificationConfig,
  job: { type: string; customerId: string; data: object },
): Promise<void> {
  const [customer] = await db.select().from(schema.customer).where(eq(schema.customer.id, job.customerId));
  if (!customer?.email) return; // opted out since enqueue, or the row is gone — no-op

  const template = renderTemplate(job.type, job.data, config.portalBaseUrl);
  if (!template) return; // unknown type — defensive; should never happen given NOTIFIABLE_EVENT_TYPES gates enqueue

  try {
    await fetch(config.resendApiUrl ?? "https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.resendApiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: config.emailFromAddress, to: customer.email, subject: template.subject, html: template.html }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    // Fire-and-forget by design (PRD D.2: "low priority; non-blocking") -- unlike
    // webhook-queue, a failed send here is not retried at the application level.
    console.error(`notification send failed for customerId=${job.customerId} type=${job.type}:`, err);
  }
  // A non-2xx response is not inspected either, for the same reason -- there is
  // no delivery-tracking table for notifications (unlike webhook_delivery).
}
```

Add the top-of-file imports (`eq`, `schema`, `DbClient`) above the existing `renderTemplate` function — the final file has both functions.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd apps/worker && npx vitest run test/notifications.test.ts`
Expected: PASS (all tests — 4 pre-existing `renderTemplate` tests plus 5 new `processNotificationJob` tests — 9/9 total).

- [ ] **Step 5: Typecheck**

Run: `cd apps/worker && npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add apps/worker/src/notifications.ts apps/worker/test/notifications.test.ts
git commit -m "Add processNotificationJob to send dunning emails via Resend"
```

---

### Task 8: Wire the notification queue into `queues.ts`, `config.ts`, and `index.ts` (`apps/worker`)

**Files:**
- Modify: `apps/worker/src/queues.ts`
- Modify: `apps/worker/src/config.ts`
- Modify: `apps/worker/src/index.ts`
- Test: `apps/worker/test/queues.test.ts` (create if it doesn't already exist — check first)

**Interfaces:**
- Consumes: `reconcileCanceledSubscriptions`, `reconcileTrialEndingSoon` (Tasks 4-5), `processNotificationJob` (Task 7), `reconcileDunningState`'s new optional param (Task 3).
- Produces: `createQueues`'s returned object gains `notificationQueue` and `startNotificationWorker`. `WorkerConfig` gains `resendApiKey: string`, `emailFromAddress: string`, `portalBaseUrl: string`.

- [ ] **Step 1: Check for an existing queues test file**

Run: `test -f apps/worker/test/queues.test.ts && echo EXISTS || echo MISSING`

If `EXISTS`, read it in full before proceeding and add the new test below into its existing conventions rather than assuming the structure shown here. If `MISSING`, this task's integration behavior is instead verified via the full worker test suite run in Step 5 (every reconciliation function this task wires together already has its own direct unit tests from Tasks 3-5) — skip writing a new queues-specific test file and proceed straight to Step 2's implementation, since `queues.ts`'s existing `scheduleDueCharges`/`processChargeJob` functions also have no direct test file today (confirmed: they're covered only by the full-suite run, matching this codebase's established practice of not testing BullMQ wiring directly).

- [ ] **Step 2: Add the 3 new config fields**

Modify `apps/worker/src/config.ts`. Add to the `WorkerConfig` interface (after `s3PublicBaseUrl`):

```typescript
  resendApiKey: string;
  emailFromAddress: string;
  portalBaseUrl: string;
```

Add to `loadConfig`'s returned object (after `s3PublicBaseUrl`):

```typescript
    resendApiKey: requireEnv("RESEND_API_KEY"),
    emailFromAddress: requireEnv("EMAIL_FROM_ADDRESS"),
    portalBaseUrl: requireEnv("PORTAL_BASE_URL"),
```

- [ ] **Step 3: Wire the notification queue and worker into `queues.ts`**

Modify `apps/worker/src/queues.ts`. Add to the imports at the top:

```typescript
import { reconcileDunningState, reconcileCanceledSubscriptions, reconcileTrialEndingSoon } from "./dunning.js";
import { processNotificationJob } from "./notifications.js";
```

(the existing `import { reconcileDunningState } from "./dunning.js";` line becomes the combined import above — a straight replacement, not an addition, since `reconcileDunningState` was already imported).

Add a new exported constant near the top, alongside the other queue-name constants:

```typescript
export const NOTIFICATION_QUEUE_NAME = "notification-queue";
```

Add a new job-data interface near `WebhookJobData`:

```typescript
export interface NotificationJobData {
  type: string;
  customerId: string;
  data: object;
}
```

Inside `createQueues`, add the new queue declaration alongside the existing ones:

```typescript
  const notificationQueue = new Queue<NotificationJobData>(NOTIFICATION_QUEUE_NAME, connection);
```

Change `scheduleDueCharges`'s body — replace:

```typescript
  async function scheduleDueCharges(): Promise<void> {
    await reconcileDunningState(db, config.chainId, async (deliveryId) => {
      await webhookQueue.add("deliver", { deliveryId }, { jobId: deliveryId });
    });
    const due = await findDueSubscriptions(db, { chainId: config.chainId, batchSize: 100 });
```

with:

```typescript
  async function enqueueNotification(params: { type: string; customerId: string; data: object }): Promise<void> {
    await notificationQueue.add("send", params);
  }

  async function scheduleDueCharges(): Promise<void> {
    const enqueueWebhookDelivery = async (deliveryId: string) => {
      await webhookQueue.add("deliver", { deliveryId }, { jobId: deliveryId });
    };
    await reconcileDunningState(db, config.chainId, enqueueWebhookDelivery, enqueueNotification);
    await reconcileCanceledSubscriptions(db, config.chainId, enqueueWebhookDelivery, enqueueNotification);
    await reconcileTrialEndingSoon(db, config.chainId, enqueueWebhookDelivery, enqueueNotification);
    const due = await findDueSubscriptions(db, { chainId: config.chainId, batchSize: 100 });
```

(the rest of `scheduleDueCharges`'s body — the `for (const sub of due) { ... }` loop — is unchanged.)

Add a new processor + worker-starter function, after `startWebhookWorker`:

```typescript
  async function processNotificationJobWrapper(job: Job<NotificationJobData>): Promise<void> {
    await processNotificationJob(db, { resendApiKey: config.resendApiKey, emailFromAddress: config.emailFromAddress, portalBaseUrl: config.portalBaseUrl }, job.data);
  }

  function startNotificationWorker(): Worker<NotificationJobData> {
    return new Worker<NotificationJobData>(NOTIFICATION_QUEUE_NAME, processNotificationJobWrapper, connection);
  }
```

Change the final `return` statement:

```typescript
  return { chargeSchedulerQueue, chargeQueue, webhookQueue, notificationQueue, scheduleDueCharges, startChargeWorker, startWebhookWorker, startNotificationWorker };
```

- [ ] **Step 4: Wire the notification worker into `index.ts`**

Modify `apps/worker/src/index.ts`. Change the `createQueues` destructuring:

```typescript
  const { chargeSchedulerQueue, scheduleDueCharges, startChargeWorker, startWebhookWorker, startNotificationWorker } = createQueues(config, db, redis);
```

Add, alongside `const webhookWorker = startWebhookWorker();`:

```typescript
  const notificationWorker = startNotificationWorker();
```

Add to `shutdown`'s body, alongside the other `.close()` calls:

```typescript
    await notificationWorker.close();
```

- [ ] **Step 5: Run the full worker test suite to confirm no regression**

Run: `cd apps/worker && npx vitest run`
Expected: all files pass together (every test file from Tasks 2-7 plus this task's config/queues/index changes, which have no dedicated new test file per Step 1's finding — their correctness is exercised transitively since `dunning.ts`'s functions, now called with real queue-backed callbacks instead of test stubs, are unchanged in their own logic).

- [ ] **Step 6: Typecheck**

Run: `cd apps/worker && npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 7: Update the worker's env documentation if one exists**

Run: `find apps/worker -iname ".env.example" -o -iname "*.env.sample"`

If a file is found, add the 3 new required env vars (`RESEND_API_KEY`, `EMAIL_FROM_ADDRESS`, `PORTAL_BASE_URL`) to it, following its existing entries' format (check the file's existing style — e.g. `S3_BUCKET=` — and match it exactly). If no such file exists in this repo, skip this step (this codebase does not maintain one, matching Phase 1n/1q/1r's precedent of not requiring `.env.example` updates for new required config).

- [ ] **Step 8: Commit**

```bash
git add apps/worker/src/queues.ts apps/worker/src/config.ts apps/worker/src/index.ts
git commit -m "Wire notification-queue into the worker's scheduler and startup"
```

(If Step 7 found and modified an env file, include it in this commit's `git add` too.)
