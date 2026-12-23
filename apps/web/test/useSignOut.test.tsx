import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useSignOut } from "../lib/hooks/useSignOut.js";

const { disconnect, push } = vi.hoisted(() => ({ disconnect: vi.fn(), push: vi.fn() }));
vi.mock("wagmi", () => ({ useDisconnect: () => ({ disconnect }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

function setup() {
  const client = new QueryClient();
  client.setQueryData(["merchant"], { id: "previous-account" });
  client.setQueryData(["api-keys"], [{ prefix: "previous-key" }]);
  const hook = renderHook(() => useSignOut(), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
  return { client, ...hook };
}

describe("useSignOut", () => {
  it("clears the previous account's cached data and merchant before redirecting", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    const { client, result } = setup();
    await act(() => result.current.signOut());
    expect(client.getQueryData(["api-keys"])).toBeUndefined();
    expect(client.getQueryData(["merchant"])).toBeNull();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(push).toHaveBeenCalledWith("/dashboard");
  });

  it("keeps account state and reports an error when logout fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("Gateway unavailable", { status: 502 })));
    const { client, result } = setup();
    await act(() => result.current.signOut());
    expect(client.getQueryData(["merchant"])).toEqual({ id: "previous-account" });
    expect(disconnect).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(result.current.error).toContain("502");
    expect(result.current.isPending).toBe(false);
  });
});
