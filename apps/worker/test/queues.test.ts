import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DbClient } from "@cadence/db";
import type { Redis } from "ioredis";
import type { WorkerConfig } from "../src/config.js";
import { createQueues } from "../src/queues.js";
import { reconcileDunningState, reconcileCanceledSubscriptions, reconcileTrialEndingSoon } from "../src/dunning.js";
import { findDueSubscriptions } from "../src/due-query.js";
import { processNotificationJob } from "../src/notifications.js";

const { queues, processors } = vi.hoisted(() => ({
  queues: new Map<string, { add: ReturnType<typeof vi.fn> }>(),
  processors: new Map<string, (job: { data: unknown }) => Promise<void>>(),
}));

vi.mock("bullmq", () => ({
  Queue: class {
    add = vi.fn().mockResolvedValue({});
    constructor(name: string) { queues.set(name, this); }
  },
  Worker: class {
    constructor(name: string, processor: (job: { data: unknown }) => Promise<void>) { processors.set(name, processor); }
  },
}));
vi.mock("../src/dunning.js", () => ({ reconcileDunningState: vi.fn(), reconcileCanceledSubscriptions: vi.fn(), reconcileTrialEndingSoon: vi.fn() }));
vi.mock("../src/due-query.js", () => ({ findDueSubscriptions: vi.fn() }));
vi.mock("../src/notifications.js", () => ({ processNotificationJob: vi.fn() }));
vi.mock("../src/invoice-storage.js", () => ({ createS3Client: vi.fn(), uploadInvoicePdf: vi.fn() }));

const config: WorkerConfig = {
  databaseUrl: "postgres://localhost/test", redisUrl: "redis://localhost:6379",
  relayerPrivateKey: `0x${"01".repeat(32)}`, rpcUrlHttp: "http://localhost:8545", chainId: 84532,
  schedulerIntervalMs: 300_000, subscriptionManagerAddress: `0x${"11".repeat(20)}`,
  webhookSigningRotationKey: "test", feeRegistryAddress: `0x${"22".repeat(20)}`,
  s3Endpoint: "http://localhost:9000", s3Bucket: "test", s3AccessKeyId: "test", s3SecretAccessKey: "test",
  s3Region: "auto", s3ForcePathStyle: true, s3PublicBaseUrl: "http://localhost:9000/test",
  resendApiKey: "test", emailFromAddress: "billing@example.com", portalBaseUrl: "https://example.com",
};

beforeEach(() => {
  vi.clearAllMocks();
  queues.clear();
  processors.clear();
  vi.mocked(findDueSubscriptions).mockResolvedValue([]);
});

describe("notification queue integration", () => {
  it("routes every reconciliation's email and webhook callbacks to the corresponding queues", async () => {
    const notification = { type: "subscription.payment_failed", customerId: "customer-1", data: { onchain_sub_id: "42" } };
    for (const reconcile of [reconcileDunningState, reconcileCanceledSubscriptions, reconcileTrialEndingSoon]) {
      vi.mocked(reconcile).mockImplementation(async (_db, _chainId, enqueueDelivery, enqueueNotification) => {
        await enqueueDelivery("delivery-1");
        await enqueueNotification?.(notification);
      });
    }
    const db = {} as DbClient;
    const { scheduleDueCharges } = createQueues(config, db, {} as Redis);
    await scheduleDueCharges();

    for (const reconcile of [reconcileDunningState, reconcileCanceledSubscriptions, reconcileTrialEndingSoon]) {
      expect(reconcile).toHaveBeenCalledWith(db, config.chainId, expect.any(Function), expect.any(Function));
    }
    expect(queues.get("notification-queue")?.add).toHaveBeenCalledTimes(3);
    expect(queues.get("notification-queue")?.add).toHaveBeenCalledWith("send", notification);
    expect(queues.get("webhook-queue")?.add).toHaveBeenCalledTimes(3);
    expect(queues.get("webhook-queue")?.add).toHaveBeenCalledWith("deliver", { deliveryId: "delivery-1" }, { jobId: "delivery-1" });
  });

  it("passes queued notifications and provider configuration to the email processor", async () => {
    const db = {} as DbClient;
    const { startNotificationWorker } = createQueues(config, db, {} as Redis);
    startNotificationWorker();
    const data = { type: "subscription.canceled", customerId: "customer-1", data: {} };
    await processors.get("notification-queue")!({ data });
    expect(processNotificationJob).toHaveBeenCalledWith(db, {
      resendApiKey: config.resendApiKey, emailFromAddress: config.emailFromAddress, portalBaseUrl: config.portalBaseUrl,
    }, data);
  });
});
