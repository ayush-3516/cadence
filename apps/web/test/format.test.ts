import { describe, expect, it } from "vitest";
import { formatPeriod, formatUsdc } from "../lib/format.js";

describe("base-unit amount formatting", () => {
  it("converts API USDC base units to dollars with cent rounding", () => {
    expect(formatUsdc("20000000")).toBe("$20.00");
    expect(formatUsdc("1234567890")).toBe("$1,234.57");
    expect(formatUsdc("0")).toBe("$0.00");
    expect(formatUsdc("1999999")).toBe("$2.00");
  });

  it("keeps large integer amounts exact without floating point conversion", () => {
    expect(formatUsdc("9007199254740993123456")).toBe("$9,007,199,254,740,993.12");
    expect(formatUsdc("-20000000")).toBe("-$20.00");
  });
});

describe("billing period labels", () => {
  it("uses exact units for monthly, weekly, and sub-day plans", () => {
    expect(formatPeriod(2592000)).toBe("30 days");
    expect(formatPeriod(604800)).toBe("7 days");
    expect(formatPeriod(3600)).toBe("1 hour");
    expect(formatPeriod(90)).toBe("90 seconds");
  });
});
