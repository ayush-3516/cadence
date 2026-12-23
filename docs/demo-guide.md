# Show Cadence to someone new

Cadence helps a business run recurring memberships: customers join, payments renew, earnings are shared, receipts are recorded, and failed payments can be recovered.

## Start the guided example

From the project folder, run:

```sh
pnpm demo --open
```

Or, with just Node.js 20 or newer installed:

```sh
node scripts/demo.mjs --open
```

The script prints a local browser address, normally **http://127.0.0.1:3020**. Open that address if a browser does not open automatically. Stop the walkthrough with **Ctrl+C** in the terminal. If the port is busy, use `pnpm demo --port 3025 --open`.

The walkthrough works independently of the rest of the project. It uses sample data in the browser, with no wallet, backend setup, real payment, or email delivery. Reloading or selecting **Restart the example** resets the story. It is designed for a local presentation on your computer.

Allow about five minutes. Click the blue button to perform each example action, then click **Continue**. Completed chapters can be revisited. The membership overview tracks the numbers throughout. **Show presenter notes** displays words you can read aloud for each chapter.

## Opening: 20 seconds

> Imagine you run a club, a newsletter, or a community with paying members. You need to collect recurring payments, pay collaborators, keep receipts, and help customers when a payment fails. Cadence brings that work together. Let's follow one forty-dollar membership from start to finish.

Introduce the two people: **Maya** runs the creative club; **Sam** is the customer. **Jordan** is Maya's editor. The community fund is the third revenue recipient.

## 1. The big picture

**Show:** the four-part overview, then select **Start the story**.

**Say:**

> Sam approves a membership. Cadence checks when payments are due and coordinates collecting them. Maya chooses how the earnings are shared, and both sides have a record of what happened. The money stays in the customer and business payment flow; Cadence does not need to hold Sam's wallet.

## 2. Maya creates the membership

**Do:** select **Create this membership**, then **Continue**.

**Say:**

> Maya charges forty dollars every thirty days. She chooses sixty percent of the earnings for herself, thirty percent for her editor Jordan, and ten percent for a community fund. The price, schedule, and sharing rules are set once. Businesses can also configure a free trial.

**Point out:** everyone can see the sharing percentages. A plan is an offer, not a payment that has already happened.

## 3. Sam joins

**Do:** select **Approve & subscribe · example**. Show the first receipt and the change in Sam's wallet balance. Continue.

**Say:**

> Sam reviews the membership before approving it. A wallet is a digital account for funds. This example uses USDC, a digital currency designed to track the US dollar. Sam approves a spending limit of four hundred and eighty dollars, enough for up to twelve forty-dollar payments. He pays forty dollars now, not four hundred and eighty dollars upfront. The membership becomes active and the first paid receipt appears.

**Point out:** Sam's example wallet starts with $120 and now holds $80. The first $40 payment creates a $0.30 example fee and $39.70 available to share.

## 4. A renewal happens

**Do:** select **Fast-forward 30 days**. Show the second receipt. Continue.

**Say:**

> Thirty days pass. Cadence sees that the next payment is due. Sam still has enough funds and permission left, so the payment can be collected without him approving it again. Maya sees the payment in her history, and Sam has another receipt.

The click advances the example clock. It represents a scheduled renewal, not a manual payment Sam must make every month.

## 5. Earnings are shared

**Do:** select **Distribute the $79.40**. Show all three recipient amounts. Continue.

**Say:**

> Two payments total eighty dollars. In this example, the platform fee is zero-point-seven-five percent: thirty cents per forty-dollar payment, or sixty cents in total. The remaining seventy-nine dollars and forty cents is available to share. When distribution runs, Maya receives forty-seven dollars and sixty-four cents; Jordan receives twenty-three dollars and eighty-two cents; the community fund receives seven dollars and ninety-four cents.

**Point out:** collecting a subscription payment and distributing earnings are separate steps. Fee settings can differ in a real deployment.

## 6. A payment fails

**Do:** select **Show a failed renewal**. Show the overdue state and illustrated reminder. Continue.

**Say:**

> Sam spent the remaining money in his wallet elsewhere. When the next renewal is due, there is nothing available to collect. The membership becomes overdue. Cadence tracks the failure and configured retries. If Sam chose email reminders, he can receive a message explaining how to fix it. This walkthrough shows an example message; it does not send one.

**Point out:** a failed payment does not create a paid receipt or a new collected fee. Two successful payments remain in the record.

## 7. The membership recovers

**Do:** select **Add $40, then run the retry**. Show the third receipt. Continue.

**Say:**

> Sam adds forty dollars to his own wallet. At the next configured retry, the overdue payment can be collected. The membership returns to active and a third paid receipt appears. Maya does not have to track down the customer and manually reconcile the missed payment.

**Point out:** the successful retry recovers one payment. It does not collect a second payment for that same example billing period.

## 8. Sam leaves the club

**Do:** select **Cancel Sam's membership**, then **Try another renewal**.

**Say:**

> Sam can cancel. This example cancels immediately, so future membership charges stop. Trying another renewal collects nothing. Past receipts remain available. Cancellation is not an automatic refund of earlier payments. Sam can also revoke payment permission in his wallet; that is a different action and can make the next attempted charge fail.

**Close:**

> Cadence joins up the business side and the customer side: one place for memberships, recurring payments, sharing revenue, receipts, payment recovery, and customer control.

## What the real product includes

| For the business | For the customer | Behind the scenes |
| --- | --- | --- |
| A dashboard for memberships, payments, payouts, and recurring revenue | A portal for viewing and managing memberships | A service that checks which payments are due |
| Plan creation with pricing, trials, and sharing rules | Wallet-based payment permission | Retry tracking for failed payments |
| Revenue and retention analytics | Membership cancellation, pause / resume where available, and allowance revocation | Payment and payout indexing so the screens can update |
| API keys and event delivery tools for connecting other software | Invoice downloads and optional email reminders | Invoice generation and event notifications |

An invoice is a payment document. A dashboard is a business overview screen. An API lets another application work with Cadence. A webhook is an automatic message to another application when something happens, such as a failed payment. None of those words are necessary to understand the customer story.

## If someone asks for the live product

Use an already configured local or deployed environment. This standalone walkthrough does not start or reconfigure that environment.

On the usual local setup, the business opens **http://localhost:3001/dashboard** and the customer opens **http://localhost:3001/portal**. Walk through the same story: create a plan, join through that plan's subscription link, show a renewal, inspect payments and payouts, then cancel. The presenter needs a funded test wallet and configured services for actual transactions.

For engineering evidence, `pnpm test:e2e` runs the API integration suite and a local billing flow with a real local-chain charge, duplicate-charge lock protection, and invoice upload. It requires the normal development dependencies, Foundry, and Docker. It is separate from this illustrated browser walkthrough.

Current release limitations and acceptance work are recorded in [implementation-status.md](implementation-status.md).
