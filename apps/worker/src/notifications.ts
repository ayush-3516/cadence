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
