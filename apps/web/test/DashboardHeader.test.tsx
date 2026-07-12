import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DashboardHeader } from "../components/DashboardHeader.js";

const mockDisconnect = vi.fn();
const mockPush = vi.fn();

vi.mock("wagmi", () => ({
  useDisconnect: () => ({ disconnect: mockDisconnect }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe("DashboardHeader", () => {
  beforeEach(() => {
    mockDisconnect.mockReset();
    mockPush.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows the merchant name and truncated owner address once loaded", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "m1", name: "Acme Inc", ownerAddress: "0x1234567890123456789012345678901234567890", livemode: false }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<DashboardHeader />);

    await waitFor(() => expect(screen.getByText("Acme Inc")).toBeDefined());
    expect(screen.getByText("0x1234…7890")).toBeDefined();
  });

  it("calls logout, disconnect, and redirects in order on Disconnect click", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "m1", name: "Acme Inc", ownerAddress: "0x1234567890123456789012345678901234567890", livemode: false }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<DashboardHeader />);

    await waitFor(() => expect(screen.getByText("Acme Inc")).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: /account menu/i }));
    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));

    await waitFor(() => expect(mockDisconnect).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenLastCalledWith(expect.stringContaining("/v1/auth/logout"), expect.objectContaining({ method: "POST" }));
    expect(mockPush).toHaveBeenCalledWith("/dashboard");
  });
});
