import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";

vi.mock("node:fs", () => ({
  readFileSync: vi.fn(() => JSON.stringify({
    subscriptionManager: "0x1111111111111111111111111111111111111111",
    feeRegistry: "0x2222222222222222222222222222222222222222",
  })),
}));

const REQUIRED_ENV = {
  DATABASE_URL: "postgres://cadence:cadence@localhost:5432/cadence",
  REDIS_URL: "redis://localhost:6379",
  RELAYER_PRIVATE_KEY: "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  RPC_URL_HTTP: "http://localhost:8545",
  CHAIN_ID: "84532",
  WEBHOOK_SIGNING_ROTATION_KEY: "0123456789abcdef0123456789abcdef",
  S3_ENDPOINT: "http://localhost:9000",
  S3_BUCKET: "cadence-invoices-dev",
  S3_ACCESS_KEY_ID: "minioadmin",
  S3_SECRET_ACCESS_KEY: "minioadmin",
  S3_PUBLIC_BASE_URL: "http://localhost:9000/cadence-invoices-dev",
  RESEND_API_KEY: "re_test_key",
  EMAIL_FROM_ADDRESS: "billing@example.com",
  PORTAL_BASE_URL: "http://localhost:3000",
};

describe("loadConfig", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("loads all required fields with a default scheduler interval", () => {
    for (const [key, value] of Object.entries(REQUIRED_ENV)) vi.stubEnv(key, value);
    vi.stubEnv("CHARGE_SCHEDULER_INTERVAL_MS", undefined);

    const config = loadConfig();
    expect(config.databaseUrl).toBe(REQUIRED_ENV.DATABASE_URL);
    expect(config.chainId).toBe(84532);
    expect(config.schedulerIntervalMs).toBe(300_000);
    expect(config.subscriptionManagerAddress).toBe("0x1111111111111111111111111111111111111111");
    expect(config.feeRegistryAddress).toBe("0x2222222222222222222222222222222222222222");
  });

  it("respects a custom scheduler interval", () => {
    for (const [key, value] of Object.entries(REQUIRED_ENV)) vi.stubEnv(key, value);
    vi.stubEnv("CHARGE_SCHEDULER_INTERVAL_MS", "60000");

    expect(loadConfig().schedulerIntervalMs).toBe(60_000);
  });

  it("throws a clear error when RELAYER_PRIVATE_KEY is missing", () => {
    vi.stubEnv("RELAYER_PRIVATE_KEY", undefined);
    for (const [key, value] of Object.entries(REQUIRED_ENV)) {
      if (key !== "RELAYER_PRIVATE_KEY") vi.stubEnv(key, value);
    }
    expect(() => loadConfig()).toThrow(/RELAYER_PRIVATE_KEY/);
  });
});
