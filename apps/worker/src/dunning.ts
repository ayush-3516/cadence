import { and, eq, gte, lte, ne, notInArray, sql } from "drizzle-orm";
import { schema, onchainSchema } from "@cadence/db";
import type { DbClient } from "@cadence/db";
import { emitEvent } from "./events.js";

const DEFAULT_LADDER = ["1d", "3d", "5d", "7d"];

const DURATION_PATTERN = /^(\d+)(d|h)$/;

export function parseDuration(value: string): number {
  const match = DURATION_PATTERN.exec(value);
  if (!match) {
    throw new Error(`Unrecognized dunning ladder duration: "${value}" (expected e.g. "1d" or "6h")`);
  }
  const amount = Number(match[1]);
  const unit = match[2];
  const msPerUnit = unit === "d" ? 24 * 60 * 60 * 1000 : 60 * 60 * 1000;
  return amount * msPerUnit;
}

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

async function createRowsForNewFailures(
  db: DbClient,
  chainId: number,
  enqueueWebhookDelivery: (deliveryId: string) => Promise<void>,
  enqueueNotification?: (params: { type: string; customerId: string; data: object }) => Promise<void>,
): Promise<void> {
  const existingIds = await db.select({ id: schema.dunningState.onchainSubId }).from(schema.dunningState);
  const existingIdSet = existingIds.map((r) => r.id);

  const newlyFailed = await db
    .select()
    .from(onchainSchema.onchainSubscription)
    .where(
      and(
        eq(onchainSchema.onchainSubscription.status, "past_due"),
        eq(onchainSchema.onchainSubscription.chainId, chainId),
        existingIdSet.length > 0 ? notInArray(onchainSchema.onchainSubscription.onchainSubId, existingIdSet) : undefined,
      ),
    );

  for (const sub of newlyFailed) {
    const [plan] = await db
      .select()
      .from(onchainSchema.onchainPlan)
      .where(eq(onchainSchema.onchainPlan.onchainPlanId, sub.onchainPlanId));

    let ladder: string[] = DEFAULT_LADDER;
    if (plan) {
      const [meta] = await db
        .select()
        .from(schema.planMeta)
        .where(eq(schema.planMeta.onchainPlanId, sql`${plan.onchainPlanId}::text`));
      if (meta?.dunningLadder) {
        ladder = meta.dunningLadder as string[];
      }
    }

    await db.insert(schema.dunningState).values({
      onchainSubId: sub.onchainSubId,
      attempt: 1,
      nextRetryAt: new Date(Date.now() + parseDuration(ladder[0])),
      exhausted: false,
      ladder,
    });

    console.log(`dunning: payment_failed subId=${sub.onchainSubId} attempt=1 next_retry_at=${new Date(Date.now() + parseDuration(ladder[0])).toISOString()}`);

    const [merchant] = await db
      .select()
      .from(schema.merchant)
      .where(and(eq(schema.merchant.ownerAddress, plan?.merchantAddress ?? ""), eq(schema.merchant.livemode, false)));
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
  }
}

async function deleteRowsForRecoveredSubscriptions(db: DbClient, chainId: number): Promise<void> {
  const recovered = await db
    .select({ onchainSubId: schema.dunningState.onchainSubId })
    .from(schema.dunningState)
    .innerJoin(onchainSchema.onchainSubscription, eq(schema.dunningState.onchainSubId, onchainSchema.onchainSubscription.onchainSubId))
    .where(and(ne(onchainSchema.onchainSubscription.status, "past_due"), eq(onchainSchema.onchainSubscription.chainId, chainId)));

  for (const row of recovered) {
    await db.delete(schema.dunningState).where(eq(schema.dunningState.onchainSubId, row.onchainSubId));
    console.log(`dunning: subscription_renewed subId=${row.onchainSubId}`);
  }
}

async function advanceOrExhaustRepeatFailures(
  db: DbClient,
  chainId: number,
  enqueueWebhookDelivery: (deliveryId: string) => Promise<void>,
  enqueueNotification?: (params: { type: string; customerId: string; data: object }) => Promise<void>,
): Promise<void> {
  const dueForRetryCheck = await db
    .select({ dunning: schema.dunningState, sub: onchainSchema.onchainSubscription })
    .from(schema.dunningState)
    .innerJoin(onchainSchema.onchainSubscription, eq(schema.dunningState.onchainSubId, onchainSchema.onchainSubscription.onchainSubId))
    .where(
      and(
        eq(schema.dunningState.exhausted, false),
        lte(schema.dunningState.nextRetryAt, new Date()),
        eq(onchainSchema.onchainSubscription.status, "past_due"),
        eq(onchainSchema.onchainSubscription.chainId, chainId),
      ),
    );

  for (const { dunning, sub } of dueForRetryCheck) {
    const ladder = dunning.ladder as string[];
    if (dunning.attempt < ladder.length) {
      const nextAttempt = dunning.attempt + 1;
      const nextRetryAt = new Date(Date.now() + parseDuration(ladder[nextAttempt - 1]));
      await db
        .update(schema.dunningState)
        .set({ attempt: nextAttempt, nextRetryAt, updatedAt: new Date() })
        .where(eq(schema.dunningState.onchainSubId, dunning.onchainSubId));
      console.log(`dunning: payment_failed (retry ${nextAttempt}) subId=${dunning.onchainSubId} next_retry_at=${nextRetryAt.toISOString()}`);

      const [plan] = await db.select().from(onchainSchema.onchainPlan).where(eq(onchainSchema.onchainPlan.onchainPlanId, sub.onchainPlanId));
      const [merchant] = await db
        .select()
        .from(schema.merchant)
        .where(and(eq(schema.merchant.ownerAddress, plan?.merchantAddress ?? ""), eq(schema.merchant.livemode, false)));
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
    } else {
      await db
        .update(schema.dunningState)
        .set({ exhausted: true, updatedAt: new Date() })
        .where(eq(schema.dunningState.onchainSubId, dunning.onchainSubId));
      console.log(`dunning: exhausted subId=${dunning.onchainSubId} — on-chain status remains past_due pending subscriber cancellation`);
    }
  }
}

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
