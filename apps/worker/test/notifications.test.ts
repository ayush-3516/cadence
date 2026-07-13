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
