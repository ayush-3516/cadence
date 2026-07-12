import { describe, expect, it } from "vitest";
import { formatCurrency } from "../src/formatCurrency.js";

describe("formatCurrency", () => {
  it("formats a whole number with thousands separators", () => {
    expect(formatCurrency(1234)).toBe("$1,234.00");
  });

  it("formats a decimal string, rounding to 2 places", () => {
    expect(formatCurrency("1234.567890")).toBe("$1,234.57");
  });

  it("formats zero", () => {
    expect(formatCurrency("0")).toBe("$0.00");
  });

  it("formats a small decimal without losing the leading zero", () => {
    expect(formatCurrency("0.5")).toBe("$0.50");
  });
});
