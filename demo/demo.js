import { PLAN, applyAction, createScenario, money } from "/scenario.mjs";

const chapters = [
  {
    short: "The big picture", title: "A membership that takes care of itself.",
    description: "Maya runs a creative club. Sam wants to join. Cadence connects the membership, recurring payments, and the people who share the revenue.",
    plain: "Think of a subscription service with a shared cash register: customers approve payments, renewals happen on schedule, and the business decides how earnings are shared.",
    narration: "Imagine Maya sells a forty-dollar membership to her creative club. Today, keeping track of renewals, splitting the money with her editor, and chasing failed payments could mean lots of manual work. Cadence brings those jobs into one place. Let's follow one customer, Sam.",
  },
  {
    short: "Create a membership", title: "Maya sets the price. And who gets paid.",
    description: "She creates a $40 membership that renews every 30 days. She also chooses a revenue split for herself, her editor, and a community fund.",
    action: "create-plan", button: "Create this membership",
    plain: "A plan is simply the offer: what it costs, how often it renews, and where the earnings should go. Businesses can also configure free trials.",
    narration: "Maya sets the price at forty dollars every thirty days. She chooses to share the earnings: sixty percent for her, thirty percent for her editor Jordan, and ten percent for a community fund. She sets this up once instead of doing the same calculations for every renewal.",
  },
  {
    short: "Sam subscribes", title: "Sam joins, with permission in his hands.",
    description: "Sam connects his wallet, reviews the membership, and approves a spending limit. His first $40 payment starts the membership and creates a receipt.",
    action: "subscribe", button: "Approve & subscribe · example",
    plain: "A wallet is a digital account for holding funds. This example uses USDC, a digital currency designed to track the US dollar. Cadence does not ask customers to hand over their wallet or private key.",
    narration: "Sam sees the price before joining. He approves a limit, not unlimited access to his money. In this example, that limit is four hundred and eighty dollars, enough for up to twelve forty-dollar payments. The first payment is collected and a receipt is recorded. The membership is now active.",
  },
  {
    short: "Automatic renewal", title: "Thirty days later, the routine work is automatic.",
    description: "A background service checks when payments are due. If Sam still has enough funds and payment permission, the next $40 payment can be collected without a new approval.",
    action: "renew", button: "Fast-forward 30 days",
    plain: "Sam does not need to remember to pay each month. Renewals work while the membership is active, there are enough funds, and the approved spending limit has not been used up or revoked.",
    narration: "Now let's move the clock forward thirty days. Cadence sees that Sam's next payment is due. His membership is active, and his wallet has enough funds and permission left, so the next payment is collected. Maya can see the payment history and Sam has a second receipt.",
  },
  {
    short: "Share the revenue", title: "One payment flow. Everyone's share accounted for.",
    description: "After the first two payments, $80 has been collected. With the example fee removed, $79.40 is available in the business's shared payout destination.",
    action: "distribute", button: "Distribute the $79.40",
    plain: "Collecting a subscription payment and distributing the earnings are separate steps. Cadence records payouts as they happen; the business chooses the destination and sharing rules.",
    narration: "Two payments total eighty dollars. Our example uses a zero-point-seven-five percent platform fee, which is sixty cents across those two payments. That leaves seventy-nine dollars and forty cents to share. When it is distributed, the chosen percentages determine exactly how much each recipient gets.",
  },
  {
    short: "When a payment fails", title: "A failed payment becomes something to fix.",
    description: "Before the following renewal, Sam spends the remaining funds in his wallet elsewhere. The wallet is empty when the next payment is due.",
    action: "fail", button: "Show a failed renewal",
    plain: "The membership becomes overdue. The business can configure retries. A customer who has chosen email reminders can receive a message explaining what to do next.",
    narration: "What happens if Sam's wallet is empty? No money can be collected, so the membership is marked overdue. Cadence tracks the failed payment and the next retry. In this example, Sam chose email reminders, so we show the kind of reminder he would receive. Nothing is actually emailed from this walkthrough.",
  },
  {
    short: "Recover the payment", title: "Sam adds funds. The next retry succeeds.",
    description: "Sam adds $40 to his wallet. When the configured retry runs, the payment is collected and the membership returns to active.",
    action: "recover", button: "Add $40, then run the retry",
    plain: "Recovery means solving the reason a payment failed, then trying again. It does not mean charging twice for the same billing period.",
    narration: "Sam adds forty dollars to his wallet. At the next scheduled retry, Cadence can collect the overdue payment. His membership is active again, and a third receipt records the successful payment. The point is to recover a missed payment without Maya having to chase it manually.",
  },
  {
    short: "Customer control", title: "Sam can stop the membership.",
    description: "Sam decides to leave the club and cancels immediately in this example. The previous payments remain in the history, and future membership charges stop.",
    action: "cancel", button: "Cancel Sam's membership",
    plain: "Cancellation stops future membership charges; it is not an automatic refund. Customers can also revoke payment permission in their wallet. Revoking permission can cause the next charge to fail; it is different from canceling the membership.",
    narration: "Finally, Sam decides to leave. He cancels the membership, which prevents future membership charges. His past receipts are still there. Maya keeps a clear record of payments and payouts, and Sam remains in control of his wallet. That's the full loop: set up, join, renew, share, recover, and cancel.",
  },
];

let state = createScenario();
let chapter = 0;
let unlocked = 0;
const $ = (id) => document.getElementById(id);
const safe = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const done = (action) => state.completed.includes(action);
const receipt = (payment) => `<div class="receipt"><div><span class="eyebrow">Example paid receipt</span><strong>${safe(payment.number)}</strong><span>${safe(payment.label)}</span></div><b>${money(payment.amount)}</b><span class="receipt-stamp">Paid</span></div>`;
const allocations = () => `<div class="allocation-bar" aria-label="Revenue allocation: creator 60 percent, editor 30 percent, community 10 percent"><span class="creator"></span><span class="editor"></span><span class="community"></span></div><ul class="recipient-list">${PLAN.recipients.map((person, i) => `<li><span class="recipient-dot color-${i}"></span><span>${person.name}</span><strong>${person.percent}%</strong></li>`).join("")}</ul>`;

function stage() {
  switch (chapter) {
    case 0: return `<div class="overview-heading"><span class="eyebrow">Meet the example business</span><h2>Maya's Creative Club</h2><p>A creative community, supported by recurring memberships.</p></div><div class="flow-grid"><div><span>01</span><strong>Customer joins</strong><p>Reviews the price and approves payment permission.</p></div><div><span>02</span><strong>Payments renew</strong><p>Due payments are collected when funds and permission are available.</p></div><div><span>03</span><strong>Revenue is shared</strong><p>The business's chosen split determines each recipient's earnings.</p></div><div><span>04</span><strong>Everyone has a record</strong><p>Payments, receipts, and payouts stay visible.</p></div></div>`;
    case 1: return `<div class="mock-window"><span class="window-label">Business view</span><div class="plan-summary"><span class="eyebrow">Maya's Creative Club</span><h2>$40<span> every 30 days</span></h2><p>Community access, creative sessions, and member resources.</p></div><h3>Who shares the earnings?</h3>${allocations()}${done("create-plan") ? '<p class="success-note">✓ Membership created. Ready for Sam to join.</p>' : '<p class="subtle">Choose the offer and sharing rules once.</p>'}</div>`;
    case 2: return `<div class="mock-window"><span class="window-label">Customer view</span><h2>Welcome to the club, Sam.</h2><div class="permission-row"><span>Membership price</span><strong>$40 / 30 days</strong></div><div class="permission-row"><span>Example spending limit</span><strong>$480 total</strong></div><p class="subtle">Up to 12 payments of $40. This is a limit on payment permission, not an upfront $480 payment. Sam keeps control of the wallet.</p>${done("subscribe") ? receipt(state.payments[0]) : '<div class="permission-box">Sam reviews and approves the membership before the first payment.</div>'}</div>`;
    case 3: return `<div class="renewal-grid"><div><span class="eyebrow">Day 1</span><h2>Sam joins</h2><p class="large-amount">$40</p><span class="status-pill active">Paid</span></div><span class="renewal-arrow" aria-hidden="true">→</span><div><span class="eyebrow">30 days later</span><h2>Membership renews</h2><p class="large-amount">$40</p><span class="status-pill ${done("renew") ? "active" : "neutral"}">${done("renew") ? "Paid automatically" : "Upcoming"}</span></div></div>${done("renew") ? receipt(state.payments[1]) : '<p class="subtle">Use the button below to move the example clock forward.</p>'}`;
    case 4: return `<div class="payment-equation"><div><span>Two payments</span><strong>$80.00</strong></div><span aria-hidden="true">−</span><div><span>Example fees</span><strong>$0.60</strong></div><span aria-hidden="true">=</span><div><span>To share</span><strong>$79.40</strong></div></div>${allocations()}${done("distribute") ? `<div class="payout-results">${state.payouts.map((person) => `<div><span>${person.name}</span><strong>${money(person.amount)}</strong><span class="paid-label">Shared</span></div>`).join("")}</div>` : '<p class="subtle">These funds are available to distribute. They have not yet been paid to the three recipients in this example.</p>'}`;
    case 5: return `<div class="problem-card"><span class="eyebrow">A common payment problem</span><h2>There are no funds available.</h2><p>The customer may still want the membership, but the next payment cannot be collected.</p><div class="permission-row"><span>Amount collected at this step</span><strong>$0.00</strong></div></div>${done("fail") ? `<div class="example-message"><span class="eyebrow">Illustrated email · not sent</span><h3>Your membership payment needs attention</h3><p>${safe(state.reminders[0])}</p><span class="subtle">Sam opted into reminders in this story.</span></div>` : '<p class="subtle">No paid receipt or new fee is created for a failed payment.</p>'}`;
    case 6: return `<div class="recovery-steps"><div><span class="step-dot">1</span><h3>Add funds</h3><p>Sam adds $40 to his own wallet.</p></div><div><span class="step-dot">2</span><h3>Retry when due</h3><p>Cadence checks and retries the overdue payment.</p></div><div><span class="step-dot">3</span><h3>Restore the membership</h3><p>A successful payment returns the membership to active.</p></div></div>${done("recover") ? receipt(state.payments[2]) : '<p class="subtle">The original permission still has enough of its spending limit left.</p>'}`;
    case 7: return `<div class="finish-card"><span class="eyebrow">The customer stays in control</span><h2>${done("cancel") ? "Membership canceled." : "Leave when you need to."}</h2><p>${done("cancel") ? "Three successful payments remain in the history. No new membership payment should be collected." : "Sam can cancel the membership through the customer portal. This example uses immediate cancellation."}</p>${done("cancel") ? `<button id="try-canceled" class="button secondary" ${done("try-after-cancel") ? "disabled" : ""}>${done("try-after-cancel") ? "✓ Future payment prevented" : "Try another renewal"}</button>` : '<span class="status-pill active">Currently active</span>'}</div><div class="takeaways"><h3>What Cadence brings together</h3><p>Membership plans · customer permissions · scheduled billing · revenue sharing · receipts · recovery · cancellation</p></div>`;
  }
}

function render(message = "") {
  const current = chapters[chapter];
  $("chapter-list").innerHTML = chapters.map((item, index) => `<li><button data-chapter="${index}" ${index > unlocked ? "disabled" : ""} ${index === chapter ? 'aria-current="step"' : ""}><span class="chapter-number">${item.action && done(item.action) ? "✓" : String(index + 1).padStart(2, "0")}</span><span>${item.short}</span></button></li>`).join("");
  $("chapter-count").textContent = `Chapter ${chapter + 1} of ${chapters.length}`;
  $("story-title").textContent = current.title;
  $("story-description").textContent = current.description;
  $("plain-explanation").textContent = current.plain;
  $("narration").textContent = current.narration;
  $("story-stage").innerHTML = stage();
  $("action-feedback").textContent = message;
  $("back").disabled = chapter === 0;
  $("primary").textContent = chapter === 0 ? "Start the story →" : current.action && !done(current.action) ? current.button : chapter === chapters.length - 1 ? "Start a new example" : "Continue →";
  $("wallet-total").textContent = money(state.wallet);
  $("payment-count").textContent = String(state.payments.length);
  $("paid-total").textContent = money(state.payments.reduce((sum, payment) => sum + payment.amount, 0));
  $("fee-total").textContent = money(state.fees);
  $("distributed-total").textContent = money(state.payouts.reduce((sum, payout) => sum + payout.amount, 0));
  $("split-total").textContent = money(state.splitBalance);
  $("membership-status").textContent = state.status;
  $("membership-status").className = `status-pill ${state.status === "Active" ? "active" : state.status === "Payment overdue" ? "warning" : "neutral"}`;
  $("event-list").innerHTML = state.events.length ? state.events.map((event) => `<li class="event-${event.kind}"><strong>${safe(event.title)}</strong><p>${safe(event.detail)}</p></li>`).join("") : '<li class="empty-event">The story has not started yet.</li>';
  $("try-canceled")?.addEventListener("click", () => {
    state = applyAction(state, "try-after-cancel");
    render("No new payment. Sam's membership is canceled.");
  });
}

function navigate(next) {
  chapter = Math.max(0, Math.min(next, unlocked));
  render();
  $("story").focus({ preventScroll: true });
  if (matchMedia("(max-width: 700px)").matches) $("story").scrollIntoView({ block: "start" });
}

function restart() {
  state = createScenario(); chapter = 0; unlocked = 0;
  render("A fresh example is ready.");
  $("story").focus({ preventScroll: true });
}

$("primary").addEventListener("click", () => {
  const current = chapters[chapter];
  if (current.action && !done(current.action)) {
    try {
      state = applyAction(state, current.action);
      unlocked = Math.max(unlocked, Math.min(chapter + 1, chapters.length - 1));
      render(state.events.at(-1).detail);
    } catch (error) { $("action-feedback").textContent = error.message; }
  } else if (chapter === chapters.length - 1) restart();
  else { unlocked = Math.max(unlocked, chapter + 1); navigate(chapter + 1); }
});
$("back").addEventListener("click", () => navigate(chapter - 1));
$("restart").addEventListener("click", restart);
$("chapter-list").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-chapter]");
  if (button && !button.disabled) navigate(Number(button.dataset.chapter));
});
$("notes-toggle").addEventListener("click", () => {
  const open = $("notes-toggle").getAttribute("aria-expanded") === "true";
  $("notes-toggle").setAttribute("aria-expanded", String(!open));
  $("notes-toggle").textContent = open ? "Show presenter notes" : "Hide presenter notes";
  $("presenter-notes").hidden = open;
});
render();
