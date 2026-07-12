import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import PlansPage from "../app/(dashboard)/dashboard/plans/page.js";

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe("PlansPage", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows an EmptyState with a New Plan CTA when there are no plans", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: [], has_more: false, next_cursor: null }), { status: 200, headers: { "content-type": "application/json" } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<PlansPage />);

    await waitFor(() => expect(screen.getByText(/no plans/i)).toBeDefined());
    const link = screen.getByRole("link", { name: "New Plan" });
    expect(link.getAttribute("href")).toBe("/dashboard/plans/new");
  });

  it("renders formatted currency amounts for existing plans", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [{ onchain_plan_id: "1", name: "Pro", amount: "1234.567890", token: "USDC", period_seconds: 2592000, active: true }],
          has_more: false,
          next_cursor: null,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<PlansPage />);

    await waitFor(() => expect(screen.getByText("$1,234.57 USDC")).toBeDefined());
  });
});
