# Phase 1t: Dunning Email Notifications — Design Spec

## Background

The PRD (§7.6, Appendix D.8) calls for a `notification-queue` that sends
email to customers on three dunning-related events: `payment_failed`,
`trial_will_end`, and `subscription_canceled`. The dunning ladder itself
(`apps/worker/src/dunning.ts`) already exists and already fires the
`subscription.payment_failed` **webhook** on both the initial failure and
each retry — but no email is ever sent, and no `notification-queue` exists
anywhere in the codebase. Customers can already opt into email via the
existing `POST /v1/customers/:address/email` endpoint (§D.3); the presence
of `customer.email` **is** the opt-in signal — there is no separate opt-in
boolean.

Investigation during brainstorming surfaced two events this phase is named
after that don't actually fire anywhere yet:

- **`subscription_canceled`**: the indexer's `Canceled` event handler
  (`apps/indexer/src/SubscriptionManager.ts`) only updates projection state
  — it never emits a webhook event. Nothing in this codebase fires
  `subscription.canceled` today.
- **`trial_will_end`**: no job anywhere scans trialing subscriptions for an
  upcoming trial end.

A further complication: the PRD describes dunning-ladder **exhaustion**
invoking "the on-chain cancel path... a dedicated finalize." The deployed
`SubscriptionManager.cancel(subId, immediate)` requires
`msg.sender == subscriber` — the worker's relayer key cannot call it. There
is no permissionless finalize function. **This phase does not add one** —
that's a contract-level change out of scope here. Dunning-exhausted
subscriptions continue to sit in `past_due` indefinitely, exactly as they
do today (`dunning.ts` already logs this as a known, accepted terminal
state). `subscription_canceled` in this phase is scoped to the one
cancellation path that's fully functional on-chain today: **subscriber-
initiated cancellation** (`cancel(subId, true)` immediate, or
`cancel(subId, false)` scheduled and later finalized by a subsequent
`charge()` call) — both already emit the on-chain `Canceled` event; this
phase just wires that into the existing webhook/notification pipeline for
the first time.

## Scope

Backend only: `apps/worker`, one new `packages/db` migration, one new
`apps/worker`-only email-sending module. No dashboard/portal UI. No changes
to `packages/contracts` (confirmed above — no permissionless finalize is
added). No changes to `apps/api` (the email opt-in endpoint already
exists).

## Architecture

**Detection, reused pattern.** `dunning.ts` already detects
`payment_failed` by polling settled DB state (`onchain_subscription.status
= 'past_due'`) rather than reacting to raw chain logs — deliberately
reorg-safe, since the indexer's projections are the reorg-safe source of
truth. Two new functions in the same file follow the identical shape:

- `reconcileCanceledSubscriptions(db, chainId, enqueueWebhookDelivery,
  enqueueNotification)`: selects `onchain_subscription` rows where
  `status = 'canceled'` and no `notification_log` row exists yet for
  `(onchain_sub_id, 'subscription_canceled')`. For each, calls `emitEvent`
  with `type: "subscription.canceled"` and the subscriber's address, then
  inserts the `notification_log` row.
- `reconcileTrialEndingSoon(db, chainId, enqueueWebhookDelivery,
  enqueueNotification)`: selects `onchain_subscription` rows where
  `status = 'trialing'` and `current_period_end` (the trial end, since
  trialing subscriptions have no separate trial-end column — confirmed via
  `onchainSchema.onchainSubscription`) falls within the next 3 days, and no
  `notification_log` row exists yet for `(onchain_sub_id,
  'trial_will_end')`. Same emit + log pattern.

Both are called from `scheduleDueCharges` in `queues.ts` alongside the
existing `reconcileDunningState` call, once per scheduler tick.

**New state: `notification_log`.** A small dedupe table, mirroring how
`dunning_state` already dedupes repeated `payment_failed` polls:

```sql
CREATE TABLE notification_log (
  onchain_sub_id NUMERIC(78,0) NOT NULL,
  event_type TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (onchain_sub_id, event_type)
);
```

`payment_failed` needs no such table — `dunning_state`'s own
attempt-tracking already prevents duplicate fires (a new `dunning_state`
row on first failure, an `attempt` bump on each retry — each transition
fires exactly once, already true of today's webhook-only behavior).

**`emitEvent` extended with notification enqueue.** `emitEvent`
(`apps/worker/src/events.ts`) already fires webhooks for any event type;
it gains an optional `customerAddress` param and a second callback,
`enqueueNotification`, mirroring the existing `enqueueDelivery` callback
shape exactly:

```typescript
export interface EmitEventParams {
  merchantId: string;
  type: string;
  data: object;
  onchainTxHash?: string;
  customerAddress?: string; // NEW
}

const NOTIFIABLE_EVENT_TYPES = new Set([
  "subscription.payment_failed",
  "subscription.canceled",
  "subscription.trial_will_end",
]);

export async function emitEvent(
  db: DbClient,
  params: EmitEventParams,
  enqueueDelivery: (deliveryId: string) => Promise<void>,
  enqueueNotification?: (params: { type: string; customerId: string; data: object }) => Promise<void>, // NEW
): Promise<void> {
  // ...existing webhook logic unchanged...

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

All three call sites in `dunning.ts` that already call `emitEvent` for
`subscription.payment_failed` (both the "new failure" and "retry" paths)
pass `customerAddress: sub.subscriberAddress` and the new
`enqueueNotification` callback. The two new reconciliation functions do
the same for their respective event types. `queues.ts`'s existing
`subscription.renewed` and `invoice.created` emits are **not** notifiable
types, so they pass no `customerAddress` and are unaffected — `emitEvent`
skips the notification branch entirely when either the type isn't in the
set or no `customerAddress` is given.

**`notification-queue` (BullMQ).** New queue in `queues.ts`, job data
`{ type: string; customerId: string; data: object }` — exactly the shape
in PRD D.2. A new `apps/worker/src/notifications.ts` holds the processor:

```typescript
export async function processNotificationJob(
  db: DbClient,
  config: { resendApiKey: string; emailFromAddress: string; portalBaseUrl: string },
  job: { type: string; customerId: string; data: object },
): Promise<void> {
  const [customer] = await db.select().from(schema.customer).where(eq(schema.customer.id, job.customerId));
  if (!customer?.email) return; // opted out since enqueue, or deleted — no-op

  const template = renderTemplate(job.type, job.data, config.portalBaseUrl);
  if (!template) return; // unknown type — defensive, should never happen given NOTIFIABLE_EVENT_TYPES

  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${config.resendApiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: config.emailFromAddress, to: customer.email, subject: template.subject, html: template.html }),
    signal: AbortSignal.timeout(10_000),
  });
  // Fire-and-forget by design (PRD D.2: "low priority; non-blocking"): a failed
  // send is not retried at the application level. BullMQ's own default job
  // retry (if configured) is the sole retry mechanism, matching this queue's
  // "low concurrency / non-blocking" characterization in the PRD -- unlike
  // webhook-queue, which has an explicit application-level backoff ladder because
  // webhook delivery failure is a merchant-visible, billable-consequence event.
}
```

This mirrors `webhook-delivery.ts`'s raw-`fetch`-with-timeout style — no
new npm dependency (`resend`'s SDK is a thin wrapper over the same REST
call; the codebase's established preference, confirmed by Phase 1s's
explicit "no new icon library" constraint and this file's own precedent,
favors raw `fetch` over adding a dependency for one HTTP call).

**Templates.** A plain function per type in `notifications.ts`, no
templating library:

```typescript
function renderTemplate(type: string, data: object, portalBaseUrl: string): { subject: string; html: string } | null {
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

**New config** (`apps/worker/src/config.ts`, following the file's existing
`requireEnv`/optional-with-default pattern): `RESEND_API_KEY` (required),
`EMAIL_FROM_ADDRESS` (required), `PORTAL_BASE_URL` (required, e.g.
`https://app.cadence.dev`).

## Data flow (payment_failed, as the representative example)

1. `dunning.ts`'s existing `createRowsForNewFailures` detects a newly
   `past_due` subscription.
2. Calls `emitEvent(db, { merchantId, type: "subscription.payment_failed",
   data, customerAddress: sub.subscriberAddress }, enqueueWebhookDelivery,
   enqueueNotification)`.
3. `emitEvent` writes the `event` row, enqueues matching webhook
   deliveries (unchanged), and — new — looks up the customer by
   `(merchantId, subscriberAddress)`; if `customer.email` exists, enqueues
   a `notification-queue` job.
4. The notification worker picks up the job, re-fetches the customer
   (email may have changed/been removed since enqueue — always re-check at
   send time, never trust the enqueue-time snapshot), renders the
   template, sends via Resend.

`subscription_canceled` and `trial_will_end` follow the identical shape
via the two new reconciliation functions, with the added `notification_log`
dedupe check before the `emitEvent` call (webhooks for these two types are
similarly new — see Background — so `notification_log` also incidentally
serves as this phase's dedupe for the **webhook** side of these two event
types, not just the email side).

## Testing

- **`reconcileCanceledSubscriptions` / `reconcileTrialEndingSoon`**: unit
  tests mirroring `dunning.test.ts`'s existing style — seed
  `onchain_subscription` rows via direct DB inserts, assert the function
  emits exactly once per subscription and inserts the `notification_log`
  row, assert a second call does not re-fire.
- **`emitEvent`'s notification branch**: extend the existing
  `events.test.ts` (if present) or add tests asserting: customer with
  email → `enqueueNotification` called with correct args; customer without
  email → not called; non-notifiable event type → not called even with a
  `customerAddress`.
- **`processNotificationJob`**: unit test with a mocked global `fetch`
  (matching `webhook-delivery.ts`'s test convention), asserting the Resend
  API is called with the correct `to`/`subject`/`html`, and that a
  since-removed customer email is a silent no-op.
- **Template rendering**: pure unit tests per type, asserting subject/html
  content and correct link construction from `portalBaseUrl`.
- **Coverage target**: matches PRD §7.11's existing ≥85% bar for worker
  services — this phase's new files are small and fully unit-testable
  without testcontainers for the template/emit-branch logic; the
  reconciliation functions need the existing Postgres testcontainer setup
  `dunning.test.ts` already uses.

## Out of scope (explicit)

- Any contract change (a permissionless dunning-exhaustion finalize
  function) — `subscription.canceled` in this phase covers
  subscriber-initiated cancellation only.
- Dashboard/portal UI for notification history or preferences.
- SMS or any non-email notification channel.
- A separate opt-in boolean — `customer.email`'s presence remains the
  sole opt-in signal, unchanged from the existing endpoint.
- Retry/backoff for failed email sends — matches the PRD's own
  "low priority, non-blocking" characterization of `notification-queue`,
  distinct from `webhook-queue`'s explicit retry ladder.
