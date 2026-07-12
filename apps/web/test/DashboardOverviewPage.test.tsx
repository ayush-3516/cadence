import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import DashboardOverviewPage from "../app/(dashboard)/dashboard/page.js";

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe("DashboardOverviewPage", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("renders formatted currency values once loaded", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ mrr_usd: "1234.567890", arr_usd: "14814.814680", active_subscriptions: 12, arpu_usd: "102.880000" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<DashboardOverviewPage />);

    await waitFor(() => expect(screen.getByText("$1,234.57")).toBeDefined());
    expect(screen.getByText("$14,814.81")).toBeDefined();
    expect(screen.getByText("$102.88")).toBeDefined();
    expect(screen.getByText("12")).toBeDefined();
  });
});
