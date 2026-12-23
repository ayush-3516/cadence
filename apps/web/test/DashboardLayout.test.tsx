import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import DashboardLayout from "../app/(dashboard)/layout.js";

vi.mock("../components/SignInButton.js", () => ({ SignInButton: () => <button>Sign in</button> }));
vi.mock("../components/DashboardHeader.js", () => ({ DashboardHeader: () => null }));
vi.mock("../components/DashboardNav.js", () => ({ DashboardNav: () => null }));
vi.mock("../components/CreateMerchantPrompt.js", () => ({ CreateMerchantPrompt: () => <p>Create merchant</p> }));

function setup(fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal("fetch", fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  render(<QueryClientProvider client={client}><DashboardLayout><p>Account content</p></DashboardLayout></QueryClientProvider>);
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("DashboardLayout", () => {
  it("shows recoverable server failures and retries without asking users to sign in", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response("Gateway unavailable", { status: 502 }));
    setup(fetchMock);
    await screen.findByRole("alert");
    expect(screen.queryByRole("button", { name: "Sign in" })).toBeNull();
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ id: "m1" })));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText("Account content");
  });

  it("shows sign-in immediately for an expired session", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ error: { type: "authentication_error", code: "invalid_session", message: "Expired" } }), { status: 401 }));
    setup(fetchMock);
    await screen.findByRole("button", { name: "Sign in" });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(screen.queryByText("Account content")).toBeNull();
  });
});
