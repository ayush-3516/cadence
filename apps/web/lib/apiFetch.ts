export class ApiError extends Error {
  readonly type: string;
  readonly code: string;
  readonly param?: string;
  readonly status: number;

  constructor(params: { type: string; code: string; message: string; param?: string; status: number }) {
    super(params.message);
    this.name = "ApiError";
    this.type = params.type;
    this.code = params.code;
    this.param = params.param;
    this.status = params.status;
  }
}

const BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3000";

export async function apiFetch(path: string, options: RequestInit = {}): Promise<unknown> {
  // Only claim a JSON body when one exists — Fastify rejects
  // `Content-Type: application/json` with an empty body
  // (FST_ERR_CTP_EMPTY_JSON_BODY), e.g. on POST /v1/auth/nonce.
  const headers = new Headers(options.headers);
  if (options.body != null && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    credentials: "include",
    headers,
  });

  const text = await response.text();
  let parsed: unknown;
  try {
    parsed = text.trim().length > 0 ? JSON.parse(text) : undefined;
  } catch {
    throw new ApiError({
      type: "api_error",
      code: response.ok ? "invalid_response" : "unknown_error",
      message: response.ok ? "The server returned an invalid response. Try again." : `Request failed with status ${response.status}`,
      status: response.status,
    });
  }

  if (!response.ok) {
    if (typeof parsed === "object" && parsed !== null && "error" in parsed) {
      const envelope = (parsed as { error: { type: string; code: string; message: string; param?: string } }).error;
      throw new ApiError({ ...envelope, status: response.status });
    }
    throw new ApiError({ type: "api_error", code: "unknown_error", message: `Request failed with status ${response.status}`, status: response.status });
  }

  return parsed;
}
