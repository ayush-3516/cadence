# Phase 1s: Dashboard Design System + Account Surface Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the dashboard route group real visual intent (elevation, loading/empty states, currency formatting) and its first account surface (identity, disconnect, settings) — turning it from a scaffolded skeleton into a credible product.

**Architecture:** Four new generic primitives (`Card`, `Skeleton`, `EmptyState`, `formatCurrency`) land in `packages/ui` first, since every later task consumes them. A new `POST /v1/auth/logout` backend route mirrors `POST /v1/auth/verify`'s cookie handling in reverse. A new `useMerchant` hook (mirroring `usePlans.ts`'s `useQuery` + `apiFetch` shape) backs both the new `DashboardHeader` account menu and the new `/dashboard/settings` page. `DashboardNav` gains active-route highlighting and icons; `layout.tsx` is restructured to host `DashboardHeader` above `{children}` inside the content column. Every existing dashboard page (Overview, Plans, Payouts, Subscriptions, New Plan form) is then updated in place to consume the new primitives — no business-logic changes anywhere.

**Tech Stack:** Next.js 15.5/React 18.3 + Tailwind v4 (`apps/web`), NestJS 11/Fastify (`apps/api`), wagmi 2.19 (`useDisconnect`, introduced fresh — not used anywhere else in this codebase today), TanStack Query 5.x, Vitest 2.1 + Testing Library.

## Global Constraints

- Scope is `apps/web/app/(dashboard)/**` and the components it exclusively uses, plus `packages/ui` and one new `apps/api` route. Marketing (`/`) and `(portal)` are untouched.
- Full literal Tailwind class strings in lookup objects only — never interpolated fragments (`bg-${x}/10`) — matching `StatusBadge.tsx`'s established convention. Tailwind's static analyzer only extracts whole class-string literals from source.
- `Card`/`Skeleton`/`EmptyState` follow `StatusBadge.tsx`'s exact shape: a plain function component, an exported `XProps` interface, default export via `export { X, type XProps } from "./X.js";` in `packages/ui/src/index.ts`.
- No new npm dependencies — icons are inline SVG, not an icon library.
- `POST /v1/auth/logout` calls `reply.clearCookie(SESSION_COOKIE_NAME, { path: "/" })` (same cookie name/path `verify` uses when setting it) and returns `204`, no auth guard.
- Disconnect flow order: `POST /v1/auth/logout` via `apiFetch`, then wagmi's `useDisconnect()`, then `router.push("/dashboard")` — matching the design spec exactly.
- No validation-logic changes to `PlanDetailsForm.tsx` — the New Plan form task is visual `Card`-wrapping only.
- No live wallet/RPC calls in any test; wagmi hooks are mocked via `vi.mock("wagmi", …)` matching `useRevokeAllowance.test.tsx`/`SignInButton.test.tsx`'s established pattern.
- After any `packages/ui` or `packages/shared` source change, downstream `tsc --noEmit` checks may need `cd packages/ui && npm run typecheck` re-run to catch stale-build issues — this is a known environment quirk (see prior phases), not a source bug.

---

### Task 1: `Card` primitive (`packages/ui`)

**Files:**
- Create: `packages/ui/src/Card.tsx`
- Modify: `packages/ui/src/index.ts`
- Test: `packages/ui/test/Card.test.tsx`

**Interfaces:**
- Produces: `Card` — `function Card({ children, className }: CardProps)`, `CardProps = { children: React.ReactNode; className?: string }`. Renders a `<div>` with elevated-surface classes plus any caller-supplied `className` appended. Consumed by Tasks 9-13 (existing page updates).

- [ ] **Step 1: Write the failing test**

```tsx
// packages/ui/test/Card.test.tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Card } from "../src/Card.js";

describe("Card", () => {
  it("renders children inside an elevated surface", () => {
    render(<Card>Hello</Card>);
    const el = screen.getByText("Hello");
    expect(el.className).toContain("rounded-lg");
    expect(el.className).toContain("border");
    expect(el.className).toContain("shadow-sm");
  });

  it("appends a caller-supplied className", () => {
    render(<Card className="grid grid-cols-4">Hello</Card>);
    expect(screen.getByText("Hello").className).toContain("grid-cols-4");
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd packages/ui && npx vitest run test/Card.test.tsx`
Expected: FAIL — `Cannot find module '../src/Card.js'`.

- [ ] **Step 3: Implement**

```tsx
// packages/ui/src/Card.tsx
export interface CardProps {
  children: React.ReactNode;
  className?: string;
}

export function Card({ children, className }: CardProps) {
  const classes = ["rounded-lg", "border", "border-slate/15", "bg-paper", "shadow-sm", "p-4"];
  if (className) classes.push(className);
  return <div className={classes.join(" ")}>{children}</div>;
}
```

- [ ] **Step 4: Export from the barrel**

Modify `packages/ui/src/index.ts`, add:

```ts
export { Card, type CardProps } from "./Card.js";
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `cd packages/ui && npx vitest run test/Card.test.tsx`
Expected: PASS (2/2).

- [ ] **Step 6: Typecheck**

Run: `cd packages/ui && npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 7: Commit**

```bash
git add packages/ui/src/Card.tsx packages/ui/src/index.ts packages/ui/test/Card.test.tsx
git commit -m "Add Card primitive to packages/ui"
```

---

### Task 2: `Skeleton` primitive (`packages/ui`)

**Files:**
- Create: `packages/ui/src/Skeleton.tsx`
- Modify: `packages/ui/src/index.ts`
- Test: `packages/ui/test/Skeleton.test.tsx`

**Interfaces:**
- Produces: `Skeleton` — `function Skeleton({ width, height, className }: SkeletonProps)`, `SkeletonProps = { width?: string; height?: string; className?: string }`. `width`/`height` are literal Tailwind size values (e.g. `"w-full"`, `"h-6"`), not raw CSS lengths, defaulting to `"w-full"`/`"h-4"`. Consumed by Tasks 9-12.

- [ ] **Step 1: Write the failing test**

```tsx
// packages/ui/test/Skeleton.test.tsx
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { Skeleton } from "../src/Skeleton.js";

describe("Skeleton", () => {
  it("renders a pulsing placeholder with default sizing", () => {
    const { container } = render(<Skeleton />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.className).toContain("animate-pulse");
    expect(el.className).toContain("w-full");
    expect(el.className).toContain("h-4");
  });

  it("accepts custom width/height Tailwind classes", () => {
    const { container } = render(<Skeleton width="w-24" height="h-10" />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.className).toContain("w-24");
    expect(el.className).toContain("h-10");
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd packages/ui && npx vitest run test/Skeleton.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```tsx
// packages/ui/src/Skeleton.tsx
export interface SkeletonProps {
  width?: string;
  height?: string;
  className?: string;
}

export function Skeleton({ width = "w-full", height = "h-4", className }: SkeletonProps) {
  const classes = ["animate-pulse", "rounded-md", "bg-slate/15", width, height];
  if (className) classes.push(className);
  return <div className={classes.join(" ")} />;
}
```

- [ ] **Step 4: Export from the barrel**

Modify `packages/ui/src/index.ts`, add:

```ts
export { Skeleton, type SkeletonProps } from "./Skeleton.js";
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `cd packages/ui && npx vitest run test/Skeleton.test.tsx`
Expected: PASS (2/2).

- [ ] **Step 6: Typecheck**

Run: `cd packages/ui && npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 7: Commit**

```bash
git add packages/ui/src/Skeleton.tsx packages/ui/src/index.ts packages/ui/test/Skeleton.test.tsx
git commit -m "Add Skeleton primitive to packages/ui"
```

---

### Task 3: `EmptyState` primitive (`packages/ui`)

**Files:**
- Create: `packages/ui/src/EmptyState.tsx`
- Modify: `packages/ui/src/index.ts`
- Test: `packages/ui/test/EmptyState.test.tsx`

**Interfaces:**
- Produces: `EmptyState` — `function EmptyState({ heading, description, action }: EmptyStateProps)`, `EmptyStateProps = { heading: string; description: string; action?: { label: string; href: string } }`. Renders a centered icon slot (a static inline SVG, not a prop — this phase has no icon library so `EmptyState` ships one generic "empty tray" glyph reused everywhere), heading, description, and — if `action` is supplied — a `next/link` styled as a button. Consumed by Tasks 10-12.

- [ ] **Step 1: Write the failing test**

```tsx
// packages/ui/test/EmptyState.test.tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { EmptyState } from "../src/EmptyState.js";

describe("EmptyState", () => {
  it("renders heading and description", () => {
    render(<EmptyState heading="No plans yet" description="Create your first plan to get started." />);
    expect(screen.getByText("No plans yet")).toBeDefined();
    expect(screen.getByText("Create your first plan to get started.")).toBeDefined();
  });

  it("omits the CTA link when no action is supplied", () => {
    render(<EmptyState heading="No plans yet" description="Create your first plan to get started." />);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("renders a CTA link when an action is supplied", () => {
    render(<EmptyState heading="No plans yet" description="Create one." action={{ label: "New Plan", href: "/dashboard/plans/new" }} />);
    const link = screen.getByRole("link", { name: "New Plan" });
    expect(link.getAttribute("href")).toBe("/dashboard/plans/new");
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd packages/ui && npx vitest run test/EmptyState.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

`packages/ui` has no `next/link` dependency (it's a UI-primitive package, not a Next.js app) — check `package.json` first. It doesn't list `next` as a dependency, so `EmptyState`'s action renders a plain `<a>` tag, not `next/link` (Next's own pages already wrap navigation via `<a>` correctly in the App Router when not using client-side prefetch; a plain anchor is the right primitive for a framework-agnostic package).

```tsx
// packages/ui/src/EmptyState.tsx
export interface EmptyStateAction {
  label: string;
  href: string;
}

export interface EmptyStateProps {
  heading: string;
  description: string;
  action?: EmptyStateAction;
}

export function EmptyState({ heading, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center text-center gap-3 py-16 px-6">
      <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-slate/40" aria-hidden="true">
        <path d="M3 7h18l-1.5 12a2 2 0 0 1-2 1.8H6.5a2 2 0 0 1-2-1.8L3 7Z" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M8 7V5a4 4 0 0 1 8 0v2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <h3 className="font-display text-lg">{heading}</h3>
      <p className="font-body text-sm text-slate max-w-sm">{description}</p>
      {action && (
        <a href={action.href} className="mt-2 rounded-md bg-sapphire text-paper px-4 py-2 font-body text-sm font-semibold">
          {action.label}
        </a>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Export from the barrel**

Modify `packages/ui/src/index.ts`, add:

```ts
export { EmptyState, type EmptyStateProps, type EmptyStateAction } from "./EmptyState.js";
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `cd packages/ui && npx vitest run test/EmptyState.test.tsx`
Expected: PASS (3/3).

- [ ] **Step 6: Typecheck**

Run: `cd packages/ui && npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 7: Commit**

```bash
git add packages/ui/src/EmptyState.tsx packages/ui/src/index.ts packages/ui/test/EmptyState.test.tsx
git commit -m "Add EmptyState primitive to packages/ui"
```

---

### Task 4: `formatCurrency` utility (`packages/ui`)

**Files:**
- Create: `packages/ui/src/formatCurrency.ts`
- Modify: `packages/ui/src/index.ts`
- Test: `packages/ui/test/formatCurrency.test.ts`

**Interfaces:**
- Produces: `formatCurrency(value: string | number): string` — returns `Intl.NumberFormat`-based `"$1,234.57"`-style output (USD, 2 decimals, thousands separators). Consumed by Tasks 9-11.

- [ ] **Step 1: Write the failing test**

```ts
// packages/ui/test/formatCurrency.test.ts
import { describe, expect, it } from "vitest";
import { formatCurrency } from "../src/formatCurrency.js";

describe("formatCurrency", () => {
  it("formats a whole number with thousands separators", () => {
    expect(formatCurrency(1234)).toBe("$1,234.00");
  });

  it("formats a decimal string, rounding to 2 places", () => {
    expect(formatCurrency("1234.567890")).toBe("$1,234.57");
  });

  it("formats zero", () => {
    expect(formatCurrency("0")).toBe("$0.00");
  });

  it("formats a small decimal without losing the leading zero", () => {
    expect(formatCurrency("0.5")).toBe("$0.50");
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd packages/ui && npx vitest run test/formatCurrency.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```ts
// packages/ui/src/formatCurrency.ts
const formatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatCurrency(value: string | number): string {
  const numeric = typeof value === "string" ? Number(value) : value;
  return formatter.format(numeric);
}
```

- [ ] **Step 4: Export from the barrel**

Modify `packages/ui/src/index.ts`, add:

```ts
export { formatCurrency } from "./formatCurrency.js";
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `cd packages/ui && npx vitest run test/formatCurrency.test.ts`
Expected: PASS (4/4).

- [ ] **Step 6: Typecheck**

Run: `cd packages/ui && npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 7: Run the full packages/ui suite to confirm no regression from Tasks 1-4 together**

Run: `cd packages/ui && npx vitest run`
Expected: all files pass (existing `CadencePulse`, `SplitFlow`, `StatusBadge` tests plus the four new ones).

- [ ] **Step 8: Commit**

```bash
git add packages/ui/src/formatCurrency.ts packages/ui/src/index.ts packages/ui/test/formatCurrency.test.ts
git commit -m "Add formatCurrency utility to packages/ui"
```

---

### Task 5: `POST /v1/auth/logout` (`apps/api`)

**Files:**
- Modify: `apps/api/src/auth/auth.controller.ts`
- Modify: `apps/api/test/auth.e2e-spec.ts`

**Interfaces:**
- Produces: `POST /v1/auth/logout` — no auth guard, no body, `204 No Content`, clears the `cadence_session` cookie via `reply.clearCookie(SESSION_COOKIE_NAME, { path: "/" })`. Consumed by Task 6's `DashboardHeader` Disconnect flow and Task 8's settings page.

- [ ] **Step 1: Write the failing test**

Add to `apps/api/test/auth.e2e-spec.ts`, inside the existing `describe("SIWE auth flow", ...)` block, after the last `it(...)`:

```typescript
  it("logs out by clearing the session cookie", async () => {
    const nonceResponse = await request(server).post("/v1/auth/nonce").send();
    const { nonce } = nonceResponse.body;

    const wallet = Wallet.createRandom();
    const siweMessage = new SiweMessage({
      domain: "localhost",
      address: wallet.address,
      uri: "http://localhost:3000",
      version: "1",
      chainId: 1,
      nonce,
    });
    const messageToSign = siweMessage.prepareMessage();
    const signature = await wallet.signMessage(messageToSign);

    const verifyResponse = await request(server).post("/v1/auth/verify").send({ message: messageToSign, signature });
    const sessionCookie = (verifyResponse.headers["set-cookie"][0] as string).split(";")[0];

    const logoutResponse = await request(server).post("/v1/auth/logout").set("Cookie", sessionCookie).send();
    expect(logoutResponse.status).toBe(204);
    const logoutCookieHeader = logoutResponse.headers["set-cookie"][0] as string;
    expect(logoutCookieHeader).toContain("cadence_session=;");

    const meResponse = await request(server).get("/v1/merchants/me").set("Cookie", sessionCookie);
    expect(meResponse.status).toBe(200);

    const meAfterLogout = await request(server).get("/v1/merchants/me").set("Cookie", logoutCookieHeader.split(";")[0]);
    expect(meAfterLogout.status).toBe(401);
  });
```

Note: `GET /v1/merchants/me` has no `SessionGuard` on it directly (it resolves auth via `AuthContextService`, which accepts either a session cookie or an API key) — reusing the pre-existing `verify`/`me` round trip here just proves the cookie sent back by `logout` is empty/expired, not a fresh valid one. If `AuthContextService` treats a missing session as `merchant_not_found` (200 with no merchant) rather than `401` for a no-API-key no-cookie request, adjust the expected status to match — read `apps/api/src/auth/auth-context.service.ts` if the assertion above doesn't match reality once Step 2 runs.

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/api && npx vitest run --config vitest.e2e.config.ts test/auth.e2e-spec.ts`
Expected: FAIL — `POST /v1/auth/logout` returns 404 (route doesn't exist yet). If the `meAfterLogout` assertion's expected status doesn't match this codebase's actual unauthenticated response shape, fix the test's expectation now (before implementing) based on what `auth-context.service.ts` actually does.

- [ ] **Step 3: Implement**

Modify `apps/api/src/auth/auth.controller.ts`, add a `logout` route after `verify`:

```typescript
  @Post("logout")
  logout(@Res({ passthrough: true }) reply: FastifyReply) {
    reply.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
    reply.status(204);
  }
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd apps/api && npx vitest run --config vitest.e2e.config.ts test/auth.e2e-spec.ts`
Expected: PASS (all tests in this file, including the new one).

- [ ] **Step 5: Typecheck**

Run: `cd apps/api && npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 6: Run the full apps/api e2e suite to confirm no cross-suite regression**

Run: `cd apps/api && npx vitest run --config vitest.e2e.config.ts`
Expected: all files pass together.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/auth/auth.controller.ts apps/api/test/auth.e2e-spec.ts
git commit -m "Add POST /v1/auth/logout endpoint"
```

---

### Task 6: `useMerchant` hook + `DashboardHeader` component (`apps/web`)

**Files:**
- Create: `apps/web/lib/hooks/useMerchant.ts`
- Create: `apps/web/components/DashboardHeader.tsx`
- Test: `apps/web/test/useMerchant.test.tsx`
- Test: `apps/web/test/DashboardHeader.test.tsx`

**Interfaces:**
- Consumes: `apiFetch` (`apps/web/lib/apiFetch.ts`), `useDisconnect` from `wagmi` (new to this codebase — real signature is `const { disconnect } = useDisconnect()`, a synchronous fire-and-forget call, no async/await needed).
- Produces: `useMerchant()` — `{ data: Merchant | undefined, isLoading, error }` via `useQuery({ queryKey: ["merchant"], queryFn: () => apiFetch("/v1/merchants/me") as Promise<Merchant> })`, mirroring `usePlans.ts`'s shape exactly. `Merchant = { id: string; name: string; ownerAddress: string; livemode: boolean }` (the four fields this phase's UI needs out of the full row `apps/api/src/merchants/merchants.controller.ts`'s `me` route returns). Consumed by Task 6's own `DashboardHeader` and Task 8's settings page.
- Produces: `DashboardHeader` — `function DashboardHeader()`, no props (fetches its own merchant data via `useMerchant()`). Renders nothing extra while loading (empty header bar) since a missing account label for a moment is a fine tradeoff and avoids a layout-shifting skeleton in the chrome. Consumed by Task 7's `layout.tsx` restructure.

- [ ] **Step 1: Write the failing test for `useMerchant`**

```tsx
// apps/web/test/useMerchant.test.tsx
import { describe, expect, it, vi, afterEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useMerchant } from "../lib/hooks/useMerchant.js";

function wrapper({ children }: { children: React.ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

describe("useMerchant", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("fetches GET /v1/merchants/me and returns the merchant", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "m1", name: "Acme Inc", ownerAddress: "0x1234567890123456789012345678901234567890", livemode: false }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useMerchant(), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.data).toEqual({ id: "m1", name: "Acme Inc", ownerAddress: "0x1234567890123456789012345678901234567890", livemode: false });
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/web && npx vitest run test/useMerchant.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `useMerchant`**

```ts
// apps/web/lib/hooks/useMerchant.ts
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../apiFetch.js";

export interface Merchant {
  id: string;
  name: string;
  ownerAddress: string;
  livemode: boolean;
}

export function useMerchant() {
  return useQuery({
    queryKey: ["merchant"],
    queryFn: () => apiFetch("/v1/merchants/me") as Promise<Merchant>,
  });
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd apps/web && npx vitest run test/useMerchant.test.tsx`
Expected: PASS (1/1).

- [ ] **Step 5: Write the failing test for `DashboardHeader`**

```tsx
// apps/web/test/DashboardHeader.test.tsx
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
```

- [ ] **Step 6: Run it to verify it fails**

Run: `cd apps/web && npx vitest run test/DashboardHeader.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 7: Implement `DashboardHeader`**

```tsx
// apps/web/components/DashboardHeader.tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useDisconnect } from "wagmi";
import Link from "next/link";
import { useMerchant } from "../lib/hooks/useMerchant.js";
import { apiFetch } from "../lib/apiFetch.js";

function truncateAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function DashboardHeader() {
  const { data: merchant } = useMerchant();
  const { disconnect } = useDisconnect();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  async function handleDisconnect() {
    await apiFetch("/v1/auth/logout", { method: "POST" });
    disconnect();
    router.push("/dashboard");
  }

  return (
    <header className="flex items-center justify-end border-b border-slate/15 px-8 py-4">
      {merchant && (
        <div className="relative">
          <button
            type="button"
            aria-label="Account menu"
            onClick={() => setMenuOpen((open) => !open)}
            className="flex flex-col items-end text-right"
          >
            <span className="font-body text-sm font-semibold">{merchant.name}</span>
            <span className="font-data text-xs text-slate">{truncateAddress(merchant.ownerAddress)}</span>
          </button>
          {menuOpen && (
            <div className="absolute right-0 mt-2 w-40 rounded-md border border-slate/15 bg-paper shadow-sm py-1 z-10">
              <Link href="/dashboard/settings" className="block px-3 py-2 text-sm font-body hover:bg-sapphire/10">
                Settings
              </Link>
              <button
                type="button"
                onClick={handleDisconnect}
                className="block w-full text-left px-3 py-2 text-sm font-body hover:bg-sapphire/10"
              >
                Disconnect
              </button>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
```

- [ ] **Step 8: Run the test to verify it passes**

Run: `cd apps/web && npx vitest run test/DashboardHeader.test.tsx`
Expected: PASS (2/2).

- [ ] **Step 9: Typecheck**

Run: `cd apps/web && npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 10: Commit**

```bash
git add apps/web/lib/hooks/useMerchant.ts apps/web/components/DashboardHeader.tsx apps/web/test/useMerchant.test.tsx apps/web/test/DashboardHeader.test.tsx
git commit -m "Add useMerchant hook and DashboardHeader account menu"
```

---

### Task 7: `DashboardNav` active-route highlighting + icons, `layout.tsx` restructure (`apps/web`)

**Files:**
- Modify: `apps/web/components/DashboardNav.tsx`
- Modify: `apps/web/app/(dashboard)/layout.tsx`
- Test: `apps/web/test/DashboardNav.test.tsx`

**Interfaces:**
- Consumes: `DashboardHeader` (Task 6), `usePathname` from `next/navigation`.
- Produces: `DashboardNav` unchanged export signature (`function DashboardNav()`, no props) — internal behavior only changes (active-route styling + icons).

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/test/DashboardNav.test.tsx
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { DashboardNav } from "../components/DashboardNav.js";

const mockUsePathname = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
}));

describe("DashboardNav", () => {
  afterEach(() => {
    cleanup();
  });

  it("highlights the active route's link", () => {
    mockUsePathname.mockReturnValue("/dashboard/plans");
    render(<DashboardNav />);
    const plansLink = screen.getByRole("link", { name: "Plans" });
    expect(plansLink.className).toContain("bg-sapphire/10");
    const overviewLink = screen.getByRole("link", { name: "Overview" });
    expect(overviewLink.className).not.toContain("bg-sapphire/10");
  });

  it("highlights Overview exactly on the /dashboard root, not on nested routes", () => {
    mockUsePathname.mockReturnValue("/dashboard/plans");
    render(<DashboardNav />);
    expect(screen.getByRole("link", { name: "Overview" }).className).not.toContain("bg-sapphire/10");
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/web && npx vitest run test/DashboardNav.test.tsx`
Expected: FAIL — `usePathname` isn't mocked/used yet, so highlighting assertions fail (no `bg-sapphire/10` class exists in current source).

- [ ] **Step 3: Implement**

```tsx
// apps/web/components/DashboardNav.tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV_ITEMS = [
  {
    href: "/dashboard",
    label: "Overview",
    icon: (
      <path d="M3 12h4v8H3v-8Zm7-6h4v14h-4V6Zm7 3h4v11h-4V9Z" strokeLinecap="round" strokeLinejoin="round" />
    ),
  },
  {
    href: "/dashboard/plans",
    label: "Plans",
    icon: <path d="M4 6h16M4 12h16M4 18h10" strokeLinecap="round" strokeLinejoin="round" />,
  },
  {
    href: "/dashboard/payouts",
    label: "Payouts",
    icon: <path d="M12 2v20m-6-6 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />,
  },
  {
    href: "/dashboard/subscriptions",
    label: "Subscriptions",
    icon: <path d="M17 8V6a5 5 0 0 0-10 0v2M5 8h14l-1 12H6L5 8Z" strokeLinecap="round" strokeLinejoin="round" />,
  },
  {
    href: "/dashboard/analytics",
    label: "Analytics",
    icon: <path d="M4 20V10m6 10V4m6 16v-7" strokeLinecap="round" strokeLinejoin="round" />,
  },
  {
    href: "/dashboard/developers",
    label: "Developers",
    icon: <path d="m8 9-4 3 4 3m8-6 4 3-4 3" strokeLinecap="round" strokeLinejoin="round" />,
  },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/dashboard") return pathname === "/dashboard";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function DashboardNav() {
  const pathname = usePathname();

  return (
    <nav className="w-56 shrink-0 border-r border-slate/15 p-4">
      <div className="font-display text-lg mb-6">Cadence</div>
      <ul className="flex flex-col gap-1">
        {NAV_ITEMS.map((item) => {
          const active = isActive(pathname, item.href);
          const classes = active
            ? "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-body bg-sapphire/10 text-sapphire"
            : "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-body hover:bg-sapphire/10";
          return (
            <li key={item.href}>
              <Link href={item.href} className={classes}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                  {item.icon}
                </svg>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd apps/web && npx vitest run test/DashboardNav.test.tsx`
Expected: PASS (2/2).

- [ ] **Step 5: Restructure `layout.tsx`**

Modify `apps/web/app/(dashboard)/layout.tsx` — add the `DashboardHeader` import and change the final `ready` branch's returned JSX:

```tsx
import { DashboardHeader } from "../../components/DashboardHeader.js";
```

Change:

```tsx
    return (
      <div className="flex min-h-screen">
        <DashboardNav />
        <div className="flex-1 p-8">{children}</div>
      </div>
    );
```

to:

```tsx
    return (
      <div className="flex min-h-screen">
        <DashboardNav />
        <div className="flex-1 flex flex-col">
          <DashboardHeader />
          <div className="flex-1 p-8">{children}</div>
        </div>
      </div>
    );
```

No test exists for `layout.tsx` today (confirmed — this task does not introduce one, matching the file's existing untested state; its behavior is exercised indirectly by every page-level test that already renders through the app).

- [ ] **Step 6: Typecheck**

Run: `cd apps/web && npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 7: Run the full apps/web suite to confirm no regression**

Run: `cd apps/web && npx vitest run`
Expected: all files pass.

- [ ] **Step 8: Commit**

```bash
git add apps/web/components/DashboardNav.tsx apps/web/app/\(dashboard\)/layout.tsx apps/web/test/DashboardNav.test.tsx
git commit -m "Add active-route highlighting/icons to DashboardNav, wire DashboardHeader into layout"
```

---

### Task 8: `/dashboard/settings` page (`apps/web`)

**Files:**
- Create: `apps/web/app/(dashboard)/dashboard/settings/page.tsx`
- Test: `apps/web/test/SettingsPage.test.tsx`

**Interfaces:**
- Consumes: `useMerchant` (Task 6), `StatusBadge` from `@cadence/ui` (existing — `active`/`canceled`-style status strings; this page needs a two-state livemode indicator, so it passes `"active"` for live and `"paused"` for test mode, matching `StatusBadge`'s existing color semantics — mint for live/on, signal-amber for test/off), `useDisconnect` from `wagmi`, `apiFetch`.
- Produces: default export `SettingsPage`, a client component rendered at `/dashboard/settings`.

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/test/SettingsPage.test.tsx
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import SettingsPage from "../app/(dashboard)/dashboard/settings/page.js";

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

describe("SettingsPage", () => {
  beforeEach(() => {
    mockDisconnect.mockReset();
    mockPush.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows business name, wallet address, and livemode status", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "m1", name: "Acme Inc", ownerAddress: "0x1234567890123456789012345678901234567890", livemode: false }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<SettingsPage />);

    await waitFor(() => expect(screen.getByText("Acme Inc")).toBeDefined());
    expect(screen.getByText("0x1234567890123456789012345678901234567890")).toBeDefined();
    expect(screen.getByText("paused")).toBeDefined();
  });

  it("disconnects on button click", async () => {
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

    renderWithProviders(<SettingsPage />);

    await waitFor(() => expect(screen.getByText("Acme Inc")).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));

    await waitFor(() => expect(mockDisconnect).toHaveBeenCalledOnce());
    expect(mockPush).toHaveBeenCalledWith("/dashboard");
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/web && npx vitest run test/SettingsPage.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```tsx
// apps/web/app/(dashboard)/dashboard/settings/page.tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useDisconnect } from "wagmi";
import { StatusBadge, Card } from "@cadence/ui";
import { useMerchant } from "../../../../lib/hooks/useMerchant.js";
import { apiFetch } from "../../../../lib/apiFetch.js";

export default function SettingsPage() {
  const { data: merchant } = useMerchant();
  const { disconnect } = useDisconnect();
  const router = useRouter();
  const [copied, setCopied] = useState(false);

  async function handleDisconnect() {
    await apiFetch("/v1/auth/logout", { method: "POST" });
    disconnect();
    router.push("/dashboard");
  }

  function handleCopy() {
    if (!merchant) return;
    navigator.clipboard.writeText(merchant.ownerAddress);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (!merchant) return null;

  return (
    <div>
      <h1 className="font-display text-2xl mb-6">Settings</h1>
      <Card className="max-w-xl flex flex-col gap-4">
        <div>
          <div className="text-xs text-slate font-body">Business name</div>
          <div className="font-body">{merchant.name}</div>
        </div>
        <div>
          <div className="text-xs text-slate font-body">Wallet address</div>
          <div className="flex items-center gap-2">
            <span className="font-data text-sm">{merchant.ownerAddress}</span>
            <button type="button" onClick={handleCopy} className="text-xs text-sapphire font-body">
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
        <div>
          <div className="text-xs text-slate font-body">Mode</div>
          <StatusBadge status={merchant.livemode ? "active" : "paused"} />
        </div>
        <button
          type="button"
          onClick={handleDisconnect}
          className="self-start rounded-md border border-slate/25 px-4 py-2 font-body text-sm"
        >
          Disconnect
        </button>
      </Card>
    </div>
  );
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd apps/web && npx vitest run test/SettingsPage.test.tsx`
Expected: PASS (2/2).

- [ ] **Step 5: Typecheck**

Run: `cd apps/web && npx tsc --noEmit`
Expected: exit 0. If this fails with a `Module '"@cadence/ui"' has no exported member 'Card'`-style error, `packages/ui`'s stale `dist`/type-resolution is the cause — this package resolves via `main`/`types` pointing straight at `src/index.ts` (no build step, per `packages/ui/package.json`), so this shouldn't recur here, but if it does, re-check that Task 1's `Card` export landed in `packages/ui/src/index.ts`.

- [ ] **Step 6: Commit**

```bash
git add "apps/web/app/(dashboard)/dashboard/settings/page.tsx" apps/web/test/SettingsPage.test.tsx
git commit -m "Add /dashboard/settings page"
```

---

### Task 9: Update Overview page (`apps/web`)

**Files:**
- Modify: `apps/web/app/(dashboard)/dashboard/page.tsx`
- Test: `apps/web/test/DashboardOverviewPage.test.tsx` (new — no test exists for this page today)

**Interfaces:**
- Consumes: `Card`, `Skeleton`, `formatCurrency` from `@cadence/ui` (Tasks 1, 2, 4). `useAnalyticsSummary` (existing, unchanged).

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/test/DashboardOverviewPage.test.tsx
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
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/web && npx vitest run test/DashboardOverviewPage.test.tsx`
Expected: FAIL — current page renders raw `$1234.567890` (unformatted), not `$1,234.57`.

- [ ] **Step 3: Implement**

Replace `apps/web/app/(dashboard)/dashboard/page.tsx` in full:

```tsx
"use client";

import { Card, Skeleton, formatCurrency } from "@cadence/ui";
import { useAnalyticsSummary } from "../../../lib/hooks/useAnalyticsSummary.js";

export default function DashboardOverviewPage() {
  const { data, isLoading, error } = useAnalyticsSummary();

  if (error) return <p className="font-body text-signal">Could not load analytics summary.</p>;

  return (
    <div>
      <h1 className="font-display text-2xl mb-6">Overview</h1>
      <div className="grid grid-cols-4 gap-4">
        {isLoading || !data ? (
          <>
            <Card><Skeleton height="h-3" width="w-16" className="mb-2" /><Skeleton height="h-6" /></Card>
            <Card><Skeleton height="h-3" width="w-16" className="mb-2" /><Skeleton height="h-6" /></Card>
            <Card><Skeleton height="h-3" width="w-16" className="mb-2" /><Skeleton height="h-6" /></Card>
            <Card><Skeleton height="h-3" width="w-16" className="mb-2" /><Skeleton height="h-6" /></Card>
          </>
        ) : (
          <>
            <Card>
              <div className="text-xs text-slate font-body">MRR</div>
              <div className="font-data text-xl tabular-nums">{formatCurrency(data.mrr_usd)}</div>
            </Card>
            <Card>
              <div className="text-xs text-slate font-body">ARR</div>
              <div className="font-data text-xl tabular-nums">{formatCurrency(data.arr_usd)}</div>
            </Card>
            <Card>
              <div className="text-xs text-slate font-body">Active subscriptions</div>
              <div className="font-data text-xl tabular-nums">{data.active_subscriptions}</div>
            </Card>
            <Card>
              <div className="text-xs text-slate font-body">ARPU</div>
              <div className="font-data text-xl tabular-nums">{formatCurrency(data.arpu_usd)}</div>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd apps/web && npx vitest run test/DashboardOverviewPage.test.tsx`
Expected: PASS (1/1).

- [ ] **Step 5: Typecheck**

Run: `cd apps/web && npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add "apps/web/app/(dashboard)/dashboard/page.tsx" apps/web/test/DashboardOverviewPage.test.tsx
git commit -m "Use Card/Skeleton/formatCurrency on the Overview page"
```

---

### Task 10: Update Plans page (`apps/web`)

**Files:**
- Modify: `apps/web/app/(dashboard)/dashboard/plans/page.tsx`
- Test: `apps/web/test/PlansPage.test.tsx` (new)

**Interfaces:**
- Consumes: `Skeleton`, `EmptyState`, `formatCurrency` from `@cadence/ui` (Tasks 2-4). `usePlans` (existing, unchanged).

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/test/PlansPage.test.tsx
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
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/web && npx vitest run test/PlansPage.test.tsx`
Expected: FAIL — current page renders bare "Loading…"/no explicit empty-state text, and raw `1234.567890 USDC` (unformatted).

- [ ] **Step 3: Implement**

Replace `apps/web/app/(dashboard)/dashboard/plans/page.tsx` in full:

```tsx
"use client";

import Link from "next/link";
import { usePlans } from "../../../../lib/hooks/usePlans.js";
import { StatusBadge, Skeleton, EmptyState, formatCurrency } from "@cadence/ui";

export default function PlansPage() {
  const { data, isLoading, error } = usePlans();

  if (error) return <p className="font-body text-signal">Could not load plans.</p>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="font-display text-2xl">Plans</h1>
        <Link href="/dashboard/plans/new" className="rounded-md bg-sapphire text-paper px-4 py-2 font-body text-sm font-semibold">
          New Plan
        </Link>
      </div>
      {isLoading ? (
        <div className="flex flex-col gap-2">
          <Skeleton height="h-10" />
          <Skeleton height="h-10" />
          <Skeleton height="h-10" />
        </div>
      ) : data && data.length === 0 ? (
        <EmptyState
          heading="No plans yet"
          description="Create your first subscription plan to start billing customers."
          action={{ label: "New Plan", href: "/dashboard/plans/new" }}
        />
      ) : (
        <table className="w-full text-sm font-body">
          <thead>
            <tr className="text-left text-slate border-b border-slate/15">
              <th className="py-2">Name</th>
              <th className="py-2">Price</th>
              <th className="py-2">Period</th>
              <th className="py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {data?.map((plan) => (
              <tr key={plan.onchain_plan_id} className="border-b border-slate/10">
                <td className="py-2">{plan.name ?? "Untitled plan"}</td>
                <td className="py-2 font-data tabular-nums">{formatCurrency(plan.amount)} {plan.token}</td>
                <td className="py-2 font-data tabular-nums">{Math.round(plan.period_seconds / 86400)}d</td>
                <td className="py-2"><StatusBadge status={plan.active ? "active" : "canceled"} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd apps/web && npx vitest run test/PlansPage.test.tsx`
Expected: PASS (2/2).

- [ ] **Step 5: Typecheck**

Run: `cd apps/web && npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add "apps/web/app/(dashboard)/dashboard/plans/page.tsx" apps/web/test/PlansPage.test.tsx
git commit -m "Use Skeleton/EmptyState/formatCurrency on the Plans page"
```

---

### Task 11: Update Payouts page (`apps/web`)

**Files:**
- Modify: `apps/web/app/(dashboard)/dashboard/payouts/page.tsx`
- Test: `apps/web/test/PayoutsPage.test.tsx` (new)

**Interfaces:**
- Consumes: `Skeleton`, `EmptyState`, `formatCurrency` from `@cadence/ui`. `usePayouts` (existing, unchanged).

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/test/PayoutsPage.test.tsx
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
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<PayoutsPage />);

    await waitFor(() => expect(screen.getByText(/no payouts/i)).toBeDefined());
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("renders formatted currency amounts for existing payouts", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify([{ id: "p1", recipient: "0xabc", token: "USDC", amount: "500.123456", distributed_at: "2026-07-01T00:00:00Z", tx_hash: null }]),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<PayoutsPage />);

    await waitFor(() => expect(screen.getByText("$500.12")).toBeDefined());
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/web && npx vitest run test/PayoutsPage.test.tsx`
Expected: FAIL — current page's empty text is a bare "No payouts yet." paragraph in the same tree as a (still-rendered, empty) table, and amounts are unformatted raw strings.

- [ ] **Step 3: Implement**

Replace `apps/web/app/(dashboard)/dashboard/payouts/page.tsx` in full:

```tsx
"use client";

import { usePayouts } from "../../../../lib/hooks/usePayouts.js";
import { Skeleton, EmptyState, formatCurrency } from "@cadence/ui";

export default function PayoutsPage() {
  const { data, isLoading, error } = usePayouts();

  if (error) return <p className="font-body text-signal">Could not load payouts.</p>;

  return (
    <div>
      <h1 className="font-display text-2xl mb-6">Payouts</h1>
      {isLoading ? (
        <div className="flex flex-col gap-2">
          <Skeleton height="h-10" />
          <Skeleton height="h-10" />
          <Skeleton height="h-10" />
        </div>
      ) : data && data.length === 0 ? (
        <EmptyState heading="No payouts yet" description="Payouts appear here once your recipients receive their first distribution." />
      ) : (
        <table className="w-full text-sm font-body">
          <thead>
            <tr className="text-left text-slate border-b border-slate/15">
              <th className="py-2">Recipient</th>
              <th className="py-2">Token</th>
              <th className="py-2">Amount</th>
              <th className="py-2">Distributed</th>
              <th className="py-2">Tx</th>
            </tr>
          </thead>
          <tbody>
            {data?.map((payout) => (
              <tr key={payout.id} className="border-b border-slate/10">
                <td className="py-2 font-data">{payout.recipient}</td>
                <td className="py-2 font-data">{payout.token}</td>
                <td className="py-2 font-data tabular-nums">{formatCurrency(payout.amount)}</td>
                <td className="py-2 font-data tabular-nums">{new Date(payout.distributed_at).toLocaleDateString()}</td>
                <td className="py-2 font-data">
                  {payout.tx_hash ? (
                    <a href={`https://sepolia.basescan.org/tx/${payout.tx_hash}`} target="_blank" rel="noreferrer" className="text-sapphire hover:underline">
                      View
                    </a>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd apps/web && npx vitest run test/PayoutsPage.test.tsx`
Expected: PASS (2/2).

- [ ] **Step 5: Typecheck**

Run: `cd apps/web && npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add "apps/web/app/(dashboard)/dashboard/payouts/page.tsx" apps/web/test/PayoutsPage.test.tsx
git commit -m "Use Skeleton/EmptyState/formatCurrency on the Payouts page"
```

---

### Task 12: Update Subscriptions page (`apps/web`)

**Files:**
- Modify: `apps/web/app/(dashboard)/dashboard/subscriptions/page.tsx`
- Test: `apps/web/test/SubscriptionsPage.test.tsx` (new)

**Interfaces:**
- Consumes: `Skeleton`, `EmptyState` from `@cadence/ui`. `useSubscriptions`, `StatusBadge`, `CadencePulse` (existing, unchanged). No `formatCurrency` here — this page has no dollar-amount column (per the current source: subscriber, status, cadence only).

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/test/SubscriptionsPage.test.tsx
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import SubscriptionsPage from "../app/(dashboard)/dashboard/subscriptions/page.js";

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe("SubscriptionsPage", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows an EmptyState when there are no subscriptions", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<SubscriptionsPage />);

    await waitFor(() => expect(screen.getByText(/no subscriptions/i)).toBeDefined());
  });

  it("renders a skeleton row while loading", () => {
    const fetchMock = vi.fn().mockReturnValue(new Promise(() => {}));
    vi.stubGlobal("fetch", fetchMock);

    const { container } = renderWithProviders(<SubscriptionsPage />);

    expect(container.querySelector(".animate-pulse")).not.toBeNull();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd apps/web && npx vitest run test/SubscriptionsPage.test.tsx`
Expected: FAIL — current page has no empty-state text and no `.animate-pulse` skeleton (bare "Loading…" text instead).

- [ ] **Step 3: Implement**

Replace `apps/web/app/(dashboard)/dashboard/subscriptions/page.tsx` in full:

```tsx
"use client";

import Link from "next/link";
import { useSubscriptions } from "../../../../lib/hooks/useSubscriptions.js";
import { StatusBadge, CadencePulse, Skeleton, EmptyState } from "@cadence/ui";

export default function SubscriptionsPage() {
  const { data, isLoading, error } = useSubscriptions();

  if (error) return <p className="font-body text-signal">Could not load subscriptions.</p>;

  return (
    <div>
      <h1 className="font-display text-2xl mb-6">Subscriptions</h1>
      {isLoading ? (
        <div className="flex flex-col gap-2">
          <Skeleton height="h-10" />
          <Skeleton height="h-10" />
          <Skeleton height="h-10" />
        </div>
      ) : data && data.length === 0 ? (
        <EmptyState heading="No subscriptions yet" description="Subscriptions appear here once a customer subscribes to one of your plans." />
      ) : (
        <table className="w-full text-sm font-body">
          <thead>
            <tr className="text-left text-slate border-b border-slate/15">
              <th className="py-2">Subscriber</th>
              <th className="py-2">Status</th>
              <th className="py-2">Cadence</th>
            </tr>
          </thead>
          <tbody>
            {data?.map((sub) => (
              <tr key={sub.onchain_sub_id} className="border-b border-slate/10">
                <td className="py-2">
                  <Link href={`/dashboard/subscriptions/${sub.onchain_sub_id}`} className="text-sapphire hover:underline font-data">
                    {sub.subscriber}
                  </Link>
                </td>
                <td className="py-2"><StatusBadge status={sub.status} /></td>
                <td className="py-2 w-40">
                  {/* GET /v1/subscriptions has no per-plan period_seconds (only the detail
                      endpoint does), so this hardcodes a 30-day period rather than fetching
                      each row's plan separately (would be N+1). The detail page uses the
                      real plan.period_seconds value. */}
                  <CadencePulse periodSeconds={30 * 86400} currentPeriodEnd={sub.current_period_end} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd apps/web && npx vitest run test/SubscriptionsPage.test.tsx`
Expected: PASS (2/2).

- [ ] **Step 5: Typecheck**

Run: `cd apps/web && npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add "apps/web/app/(dashboard)/dashboard/subscriptions/page.tsx" apps/web/test/SubscriptionsPage.test.tsx
git commit -m "Use Skeleton/EmptyState on the Subscriptions page"
```

---

### Task 13: Card-wrap the New Plan form (`apps/web`)

**Files:**
- Modify: `apps/web/components/plans/PlanDetailsForm.tsx`
- Test: `apps/web/test/PlanDetailsForm.test.tsx`

**Interfaces:**
- Consumes: `Card` from `@cadence/ui`. No change to `PlanDetailsFormValues`, `PlanRecipientInput`, `PlanDetailsFormProps`, `isValid`/`isValidAmount`, or any handler — this task only wraps existing field groups in `Card` sections for visual separation.

Check whether a test file for this component already exists before writing a new one — if `apps/web/test/PlanDetailsForm.test.tsx` exists, add to it instead of creating a new file (read it first).

- [ ] **Step 1: Check for an existing test file**

Run: `test -f apps/web/test/PlanDetailsForm.test.tsx && echo EXISTS || echo MISSING`

If `EXISTS`, read the file in full before proceeding — add the new test below into its existing `describe` block using its established render/query conventions, rather than creating a duplicate file. If `MISSING`, create it as below.

- [ ] **Step 2: Write the failing test**

```tsx
// apps/web/test/PlanDetailsForm.test.tsx
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { PlanDetailsForm } from "../components/plans/PlanDetailsForm.js";

describe("PlanDetailsForm", () => {
  afterEach(() => {
    cleanup();
  });

  it("groups the amount/period/trial fields and the recipients section into separate Card surfaces", () => {
    const { container } = render(<PlanDetailsForm onContinue={vi.fn()} />);
    // Card renders a div with a shadow-sm class (packages/ui/src/Card.tsx) — at least
    // two Card surfaces should wrap this form's two logical field groups.
    const cards = container.querySelectorAll(".shadow-sm");
    expect(cards.length).toBeGreaterThanOrEqual(2);
    expect(screen.getByLabelText(/amount/i)).toBeDefined();
    expect(screen.getByText("Recipients")).toBeDefined();
  });

  it("still enables Continue only once amount and recipients are valid, unchanged from before this visual pass", () => {
    render(<PlanDetailsForm onContinue={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  });
});
```

- [ ] **Step 3: Run it to verify it fails**

Run: `cd apps/web && npx vitest run test/PlanDetailsForm.test.tsx`
Expected: FAIL — the current form has zero `.shadow-sm` elements (no `Card` used yet).

- [ ] **Step 4: Implement**

Modify `apps/web/components/plans/PlanDetailsForm.tsx` — add the import and wrap the two logical groups (amount/period/trial fields, and the recipients section) in `Card`, leaving every input, handler, and the `Continue` button's logic completely untouched:

Add the import at the top:

```tsx
import { Card } from "@cadence/ui";
```

Change the returned JSX's outer structure from:

```tsx
  return (
    <div className="flex flex-col gap-6 max-w-xl">
      <div>
        <label htmlFor="plan-amount" className="block font-body text-sm mb-1">
          Amount (USDC)
        </label>
        ...
      </div>

      <div>
        <label htmlFor="plan-period" ...
      </div>

      <div>
        <label htmlFor="plan-trial" ...
      </div>

      <div className="flex flex-col gap-3">
        <span className="font-body text-sm">Recipients</span>
        ...
      </div>

      <button ... >
        Continue
      </button>
    </div>
  );
```

to (wrap the first three field-groups in one `Card`, the recipients section in a second `Card`, leaving the `Continue` button outside both, at the bottom of the same outer `flex flex-col gap-6 max-w-xl` container — every inner `<div>`, `<label>`, `<input>`, `<select>`, and their existing `onChange`/`value` props stay byte-for-byte identical, only the two new `<Card>` wrapper elements and their closing tags are added):

```tsx
  return (
    <div className="flex flex-col gap-6 max-w-xl">
      <Card className="flex flex-col gap-6">
        <div>
          <label htmlFor="plan-amount" className="block font-body text-sm mb-1">
            Amount (USDC)
          </label>
          <input
            id="plan-amount"
            type="text"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full rounded-md border border-slate/25 px-3 py-2 font-data"
          />
        </div>

        <div>
          <label htmlFor="plan-period" className="block font-body text-sm mb-1">
            Billing period
          </label>
          <select
            id="plan-period"
            value={periodSeconds}
            onChange={(e) => setPeriodSeconds(Number(e.target.value))}
            className="w-full rounded-md border border-slate/25 px-3 py-2"
          >
            {PERIOD_OPTIONS.map((opt) => (
              <option key={opt.seconds} value={opt.seconds}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="plan-trial" className="block font-body text-sm mb-1">
            Trial period
          </label>
          <select
            id="plan-trial"
            value={trialSeconds}
            onChange={(e) => setTrialSeconds(Number(e.target.value))}
            className="w-full rounded-md border border-slate/25 px-3 py-2"
          >
            {TRIAL_OPTIONS.map((opt) => (
              <option key={opt.seconds} value={opt.seconds}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </Card>

      <Card className="flex flex-col gap-3">
        <span className="font-body text-sm">Recipients</span>
        {recipients.map((recipient, index) => (
          <div key={index} className="flex gap-3">
            <div className="flex-1">
              <label htmlFor={`recipient-address-${index}`} className="sr-only">
                Address {index + 1}
              </label>
              <input
                id={`recipient-address-${index}`}
                type="text"
                placeholder="0x..."
                value={recipient.address}
                onChange={(e) => updateRecipient(index, "address", e.target.value)}
                className="w-full rounded-md border border-slate/25 px-3 py-2 font-data"
              />
            </div>
            <div className="w-28">
              <label htmlFor={`recipient-percentage-${index}`} className="sr-only">
                Percentage {index + 1}
              </label>
              <input
                id={`recipient-percentage-${index}`}
                type="text"
                value={recipient.percentage}
                onChange={(e) => updateRecipient(index, "percentage", e.target.value)}
                className="w-full rounded-md border border-slate/25 px-3 py-2 font-data"
              />
            </div>
          </div>
        ))}
        <button type="button" onClick={addRecipient} className="self-start rounded-md border border-slate/25 px-3 py-1.5 text-sm font-body">
          Add recipient
        </button>
      </Card>

      <button
        type="button"
        disabled={!valid}
        onClick={() => onContinue({ amount, periodSeconds, trialSeconds, recipients })}
        className="self-start rounded-md bg-sapphire text-paper px-5 py-2.5 font-body font-semibold disabled:opacity-40"
      >
        Continue
      </button>
    </div>
  );
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `cd apps/web && npx vitest run test/PlanDetailsForm.test.tsx`
Expected: PASS (2/2).

- [ ] **Step 6: Typecheck**

Run: `cd apps/web && npx tsc --noEmit`
Expected: exit 0.

- [ ] **Step 7: Run the full apps/web suite to confirm no regression across the whole phase**

Run: `cd apps/web && npx vitest run`
Expected: all files pass, including every test added in Tasks 6-13.

- [ ] **Step 8: Commit**

```bash
git add apps/web/components/plans/PlanDetailsForm.tsx apps/web/test/PlanDetailsForm.test.tsx
git commit -m "Wrap New Plan form field groups in Card for visual separation"
```
