import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import PayoutsPage from "../app/(dashboard)/dashboard/payouts/page.js";

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe("PayoutsPage", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows an EmptyState with no CTA when there are no payouts", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [], has_more: false, next_cursor: null }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<PayoutsPage />);

    await waitFor(() => expect(screen.getByText(/no payouts/i)).toBeDefined());
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("renders formatted currency amounts for existing payouts", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ data: [{ id: "p1", recipient: "0xabc", token: "USDC", amount: "500.123456", distributed_at: "2026-07-01T00:00:00Z", tx_hash: null, split_address: "0x123", usd_value: null }], has_more: false, next_cursor: null }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<PayoutsPage />);

    await waitFor(() => expect(screen.getByText("$500.12")).toBeDefined());
  });
});
