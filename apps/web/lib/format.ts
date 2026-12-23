// API token amounts are integers in USDC's six-decimal base units. Keep
// arithmetic in bigint so large amounts do not lose precision in the UI.
export function formatUsdc(amount: string): string {
  const units = BigInt(amount);
  const negative = units < 0n;
  const cents = ((negative ? -units : units) + 5_000n) / 10_000n;
  return `${negative ? "-" : ""}$${(cents / 100n).toLocaleString("en-US")}.${(cents % 100n).toString().padStart(2, "0")}`;
}

export function formatPeriod(seconds: number): string {
  for (const [size, label] of [[86400, "day"], [3600, "hour"], [60, "minute"], [1, "second"]] as const) {
    if (seconds > 0 && seconds % size === 0) {
      const count = seconds / size;
      return `${count} ${label}${count === 1 ? "" : "s"}`;
    }
  }
  return "0 seconds";
}
