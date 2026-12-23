import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createDemoServer, parseArgs } from "./demo.mjs";
import { PLAN, applyAction, createScenario } from "../demo/scenario.mjs";

describe("guided membership example", () => {
  it("accounts for the first payment and an automatic renewal", () => {
    let state = createScenario();
    for (const action of ["create-plan", "subscribe", "renew"]) state = applyAction(state, action);
    assert.equal(state.status, "Active");
    assert.equal(state.wallet, 4000);
    assert.equal(state.payments.length, 2);
    assert.equal(state.fees, 60);
    assert.equal(state.splitBalance, 7940);
    assert.equal(state.allowance, PLAN.spendingLimit - 8000);
  });

  it("shares the exact net amount with all three recipients", () => {
    let state = createScenario();
    for (const action of ["create-plan", "subscribe", "renew", "distribute"]) state = applyAction(state, action);
    assert.deepEqual(state.payouts.map((payout) => payout.amount), [4764, 2382, 794]);
    assert.equal(state.payouts.reduce((sum, payout) => sum + payout.amount, 0) + state.fees, 8000);
    assert.equal(state.splitBalance, 0);
  });

  it("does not collect money or create a paid receipt for a failed renewal", () => {
    let state = createScenario();
    for (const action of ["create-plan", "subscribe", "renew", "fail"]) state = applyAction(state, action);
    assert.equal(state.status, "Payment overdue");
    assert.equal(state.wallet, 0);
    assert.equal(state.payments.length, 2);
    assert.equal(state.fees, 60);
    assert.equal(state.allowance, PLAN.spendingLimit - 8000);
    assert.equal(state.reminders.length, 1);
  });

  it("recovers one payment, then prevents charges after cancellation", () => {
    let state = createScenario();
    for (const action of ["create-plan", "subscribe", "renew", "distribute", "fail", "recover", "cancel", "try-after-cancel"]) state = applyAction(state, action);
    assert.equal(state.status, "Canceled");
    assert.equal(state.payments.length, 3);
    assert.equal(state.payments[2].number, "DEMO-003");
    assert.equal(state.wallet, 0);
    assert.equal(state.splitBalance, 3970);
    assert.equal(state.fees, 90);
    const totalPaid = state.payments.reduce((sum, payment) => sum + payment.amount, 0);
    const distributed = state.payouts.reduce((sum, payout) => sum + payout.amount, 0);
    assert.equal(totalPaid, state.fees + distributed + state.splitBalance);
    assert.equal(applyAction(state, "renew").payments.length, 3);
    assert.equal(applyAction(state, "renew").status, "Canceled");
  });

  it("keeps completed actions idempotent and does not mutate earlier state", () => {
    const initial = createScenario();
    const joined = applyAction(applyAction(initial, "create-plan"), "subscribe");
    const repeated = applyAction(joined, "subscribe");
    assert.deepEqual(repeated, joined);
    assert.equal(initial.payments.length, 0);
    assert.equal(initial.wallet, 12000);
    assert.throws(() => applyAction(initial, "subscribe"), /Create the example plan/);
    assert.throws(() => applyAction(initial, "renew"), /Only an active membership/);
  });
});

describe("demo launcher", () => {
  let server;
  let base;
  before(async () => {
    server = createDemoServer();
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
      server.closeIdleConnections();
    });
  });

  it("serves the walkthrough and each local asset without backend services", async () => {
    for (const [path, type] of [["/", "text/html"], ["/styles.css", "text/css"], ["/demo.js", "text/javascript"], ["/scenario.mjs", "text/javascript"]]) {
      const response = await fetch(`${base}${path}`);
      assert.equal(response.status, 200);
      assert.ok(response.headers.get("content-type").startsWith(type));
      assert.ok((await response.text()).length > 0);
    }
  });

  it("labels sample data and provides presenter controls", async () => {
    const response = await fetch(base);
    const html = await response.text();
    assert.match(html, /Illustrated demo · sample data/);
    assert.match(html, /Show presenter notes/);
    assert.match(response.headers.get("content-security-policy"), /connect-src 'none'/);
  });

  it("returns no file contents for unknown paths or write requests", async () => {
    assert.equal((await fetch(`${base}/package.json`)).status, 404);
    assert.equal((await fetch(`${base}/%2e%2e/package.json`)).status, 404);
    const post = await fetch(base, { method: "POST" });
    assert.equal(post.status, 405);
    assert.equal(post.headers.get("allow"), "GET, HEAD");
  });

  it("supports HEAD without returning a response body", async () => {
    const response = await fetch(base, { method: "HEAD" });
    assert.equal(response.status, 200);
    assert.ok(Number(response.headers.get("content-length")) > 0);
    assert.equal(await response.text(), "");
  });

  it("validates launcher options", () => {
    assert.deepEqual(parseArgs([]), { port: 3020, open: false, help: false });
    assert.deepEqual(parseArgs(["--open", "--port", "3025"]), { port: 3025, open: true, help: false });
    assert.equal(parseArgs(["--help"]).help, true);
    for (const args of [["--port"], ["--port", "0"], ["--port", "65536"], ["--port", "3.5"], ["--unknown"]]) assert.throws(() => parseArgs(args));
  });
});
