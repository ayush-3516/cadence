import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import DevelopersPage from "../app/(dashboard)/dashboard/developers/page.js";

const endpoint = { id: "ep1", url: "https://example.com/hooks", status: "enabled" };
const delivery = { id: "d1", eventType: "subscription.payment_failed", status: "failed", attempts: 2, responseCode: 500 };
const page = (data: unknown[], next: string | null = null) => ({ data, has_more: next !== null, next_cursor: next });
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });

function setup(options: { failCreate?: boolean; failReplay?: boolean; paginate?: boolean } = {}) {
  const fetchMock = vi.fn().mockImplementation(async (url: string, init: RequestInit) => {
    if (url.endsWith("/v1/api-keys")) return json([]);
    if (url.endsWith("/replay")) return options.failReplay ? json({ error: { type: "api_error", code: "unavailable", message: "Replay unavailable. Try again." } }, 503) : json({ replayed: true });
    if (url.includes("/v1/webhook-endpoints")) {
      if (init.method === "POST") return options.failCreate ? json({ error: { type: "api_error", code: "unavailable", message: "Endpoint unavailable. Try again." } }, 503) : json({ ...endpoint, signingSecret: "whsec_once" });
      return json(page([]));
    }
    if (url.includes("starting_after=cursor-1")) return json(page([{ ...delivery, id: "d2", eventType: "subscription.renewed", status: "succeeded" }]));
    return json(page([delivery], options.paginate ? "cursor-1" : null));
  });
  vi.stubGlobal("fetch", fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><DevelopersPage /></QueryClientProvider>);
  return fetchMock;
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("DevelopersPage", () => {
  it("shows the signing secret after creation, supports copy, and hides it on dismissal", async () => {
    const copy = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText: copy } });
    setup();
    fireEvent.change(screen.getByLabelText("Endpoint URL"), { target: { value: endpoint.url } });
    fireEvent.click(screen.getByRole("button", { name: "Add endpoint" }));
    expect(await screen.findByText("whsec_once")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Add endpoint" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Copy signing secret" }));
    await screen.findByText("Copied to clipboard.");
    expect(copy).toHaveBeenCalledWith("whsec_once");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss signing secret" }));
    expect(screen.queryByText("whsec_once")).toBeNull();
    expect(screen.getByRole("button", { name: "Add endpoint" })).toBeDefined();
  });

  it("keeps the endpoint URL on failure and reports replay failures", async () => {
    setup({ failCreate: true, failReplay: true });
    fireEvent.change(screen.getByLabelText("Endpoint URL"), { target: { value: endpoint.url } });
    fireEvent.click(screen.getByRole("button", { name: "Add endpoint" }));
    await screen.findByText("Endpoint unavailable. Try again.");
    expect((screen.getByLabelText("Endpoint URL") as HTMLInputElement).value).toBe(endpoint.url);
    fireEvent.click(await screen.findByRole("button", { name: /Replay subscription.payment_failed/ }));
    await screen.findByText("Replay unavailable. Try again.");
    expect((screen.getByRole("button", { name: /Replay subscription.payment_failed/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("loads older deliveries without dropping the first page", async () => {
    const fetchMock = setup({ paginate: true });
    fireEvent.click(await screen.findByRole("button", { name: "Load more deliveries" }));
    await screen.findByText("subscription.renewed");
    expect(screen.getByText("subscription.payment_failed")).toBeDefined();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Load more deliveries" })).toBeNull());
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("starting_after=cursor-1"), expect.anything());
  });
});
