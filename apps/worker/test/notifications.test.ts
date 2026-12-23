import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PostgreSqlContainer, StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { execSync } from "node:child_process";
import path from "node:path";
import { createServer, type Server } from "node:http";
import { eq } from "drizzle-orm";
import { createDbClient, schema, type DbClient } from "@cadence/db";
import { renderTemplate, processNotificationJob } from "../src/notifications.js";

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
    vi.restoreAllMocks();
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
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    responseStatus = 500;
    const customer = await seedCustomer("recipient3@example.com");

    await expect(
      processNotificationJob(db, { ...testConfig, resendApiUrl: `http://127.0.0.1:${serverPort}` }, { type: "subscription.payment_failed", customerId: customer.id, data: { onchain_sub_id: "1" } }),
    ).resolves.not.toThrow();
    expect(log).toHaveBeenCalledWith(expect.stringContaining("status=500"));
  });

  it("logs network failures without retrying or throwing", async () => {
    const customer = await seedCustomer("network@example.com");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const send = vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error("Network unavailable"));
    await expect(processNotificationJob(db, testConfig, { type: "subscription.canceled", customerId: customer.id, data: {} })).resolves.not.toThrow();
    expect(send).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledWith(expect.stringContaining(`customerId=${customer.id}`), expect.any(Error));
  });
});
