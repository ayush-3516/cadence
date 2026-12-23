import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch, ApiError } from "../lib/apiFetch.js";

describe("apiFetch", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends credentials: 'include' and the configured base URL", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await apiFetch("/v1/merchants/me");

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/v1/merchants/me");
    expect(init.credentials).toBe("include");
    expect(result).toEqual({ ok: true });
  });

  it("omits the JSON content-type header on bodyless requests", async () => {
    // Fastify rejects `Content-Type: application/json` with an empty body
    // (FST_ERR_CTP_EMPTY_JSON_BODY), e.g. POST /v1/auth/nonce.
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ nonce: "abc" }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    await apiFetch("/v1/auth/nonce", { method: "POST" });

    const [, init] = fetchMock.mock.calls[0];
    expect(new Headers(init.headers).get("Content-Type")).toBeNull();
  });

  it("sends the JSON content-type header when a body is present", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    await apiFetch("/v1/auth/verify", { method: "POST", body: JSON.stringify({ message: "m", signature: "s" }) });

    const [, init] = fetchMock.mock.calls[0];
    expect(new Headers(init.headers).get("Content-Type")).toBe("application/json");
  });

  it("throws an ApiError with the parsed envelope on a non-2xx response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { type: "invalid_request_error", code: "merchant_not_found", message: "No merchant account exists for this session yet." } }), {
        status: 400,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const request = apiFetch("/v1/merchants/me");
    await expect(request).rejects.toMatchObject({ code: "merchant_not_found", status: 400 });
    await expect(request).rejects.toBeInstanceOf(ApiError);
  });

  it("reports a non-JSON gateway failure as an ApiError", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<h1>Bad Gateway</h1>", { status: 502 })));
    await expect(apiFetch("/v1/merchants/me")).rejects.toMatchObject({ name: "ApiError", status: 502, code: "unknown_error" });
  });

  it("reports malformed successful responses and accepts empty responses", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response("invalid json", { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 })));
    await expect(apiFetch("/v1/merchants/me")).rejects.toMatchObject({ code: "invalid_response" });
    await expect(apiFetch("/v1/auth/logout", { method: "POST" })).resolves.toBeUndefined();
  });

  it("preserves headers supplied as a Headers object", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    await apiFetch("/v1/example", { method: "POST", body: "text", headers: new Headers({ "Content-Type": "text/plain", "X-Request-Id": "request-1" }) });
    const headers = new Headers(fetchMock.mock.calls[0][1].headers);
    expect(headers.get("Content-Type")).toBe("text/plain");
    expect(headers.get("X-Request-Id")).toBe("request-1");
  });
});
