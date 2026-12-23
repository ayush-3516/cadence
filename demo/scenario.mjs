export const PLAN = Object.freeze({
  name: "Maya's Creative Club", price: 4000, periodDays: 30,
  fee: 30, spendingLimit: 48000,
  recipients: [
    { name: "Maya · creator", percent: 60 },
    { name: "Jordan · editor", percent: 30 },
    { name: "Community fund", percent: 10 },
  ],
});

export function money(cents) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

export function createScenario() {
  return {
    planCreated: false, status: "Not subscribed", wallet: 12000,
    allowance: 0, payments: [], payouts: [], splitBalance: 0,
    fees: 0, completed: [], events: [], reminders: [],
  };
}

function charge(state, label) {
  if (state.wallet < PLAN.price || state.allowance < PLAN.price) throw new Error("The example needs enough funds and payment permission.");
  state.wallet -= PLAN.price;
  state.allowance -= PLAN.price;
  state.fees += PLAN.fee;
  state.splitBalance += PLAN.price - PLAN.fee;
  const number = state.payments.length + 1;
  state.payments.push({ number: `DEMO-${String(number).padStart(3, "0")}`, label, amount: PLAN.price });
  state.events.push({ title: label, detail: `${money(PLAN.price)} paid. Receipt DEMO-${String(number).padStart(3, "0")} created.`, kind: "success" });
}

export function applyAction(previous, action) {
  const state = structuredClone(previous);
  if (state.completed.includes(action)) return state;
  if (action === "try-after-cancel") {
    if (state.status !== "Canceled") throw new Error("Cancel the example membership first.");
    state.events.push({ title: "Future payment prevented", detail: "Membership canceled. No new payment or receipt was created.", kind: "neutral" });
  } else if (action === "create-plan") {
    state.planCreated = true;
    state.events.push({ title: "Membership created", detail: "$40 every 30 days. Maya chooses who shares the revenue.", kind: "neutral" });
  } else if (action === "subscribe") {
    if (!state.planCreated) throw new Error("Create the example plan first.");
    state.allowance = PLAN.spendingLimit;
    state.status = "Active";
    charge(state, "Sam joins the club");
  } else if (action === "renew") {
    if (state.status !== "Active") throw new Error("Only an active membership can renew.");
    charge(state, "Automatic renewal · 30 days later");
  } else if (action === "distribute") {
    if (state.splitBalance === 0) throw new Error("Collect a payment before sharing revenue.");
    const total = state.splitBalance;
    // This example's 60/30/10 split divides exactly into cents.
    state.payouts = PLAN.recipients.map((recipient) => ({ ...recipient, amount: total * recipient.percent / 100 }));
    state.splitBalance = 0;
    state.events.push({ title: "Revenue shared", detail: `${money(total)} distributed using Maya's chosen percentages.`, kind: "success" });
  } else if (action === "fail") {
    if (state.status !== "Active") throw new Error("Start the example membership first.");
    state.wallet = 0;
    state.status = "Payment overdue";
    state.reminders.push("Example reminder: your payment did not go through. Add funds to your wallet to keep your membership active.");
    state.events.push({ title: "Renewal failed", detail: "Sam spent the remaining wallet funds elsewhere. No payment was collected and no paid receipt was created.", kind: "warning" });
  } else if (action === "recover") {
    if (state.status !== "Payment overdue") throw new Error("Show the failed payment first.");
    state.wallet += PLAN.price;
    state.status = "Active";
    charge(state, "Payment recovered after adding funds");
  } else if (action === "cancel") {
    if (state.status !== "Active") throw new Error("Recover the example membership first.");
    state.status = "Canceled";
    state.events.push({ title: "Sam cancels the membership", detail: "Future membership charges stop. Earlier payments are not refunded by cancellation.", kind: "neutral" });
  } else {
    throw new Error(`Unknown example action: ${action}`);
  }
  state.completed.push(action);
  return state;
}
