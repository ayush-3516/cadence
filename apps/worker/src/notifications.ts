import { eq } from "drizzle-orm";
import { schema } from "@cadence/db";
import type { DbClient } from "@cadence/db";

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
    const response = await fetch(config.resendApiUrl ?? "https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.resendApiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: config.emailFromAddress, to: customer.email, subject: template.subject, html: template.html }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.error(`notification send rejected for customerId=${job.customerId} type=${job.type} status=${response.status}`);
    }
    // The body is unused; release it without buffering provider data.
    await response.body?.cancel();
  } catch (err) {
    // Fire-and-forget by design (PRD D.2: "low priority; non-blocking") -- unlike
    // webhook-queue, a failed send here is not retried at the application level.
    console.error(`notification send failed for customerId=${job.customerId} type=${job.type}:`, err);
  }
}
