# Phase 1s: Dashboard Design System + Account Surface — Design Spec

## Background

The dashboard is structurally correct — it already imports the right design
tokens (`font-display`/`font-body`/`font-data`, the `ink`/`paper`/`sapphire`/
`signal`/`mint`/`slate` color palette from `apps/web/app/globals.css`'s
`@theme` block, validated during Phase 1m's marketing-site work) — but
applies almost none of them with any visual intent. Every page is flat
black-on-white text with thin 1px-bordered boxes; there is no elevation, no
empty/loading state design, no currency formatting (`$0.000000` leaks raw
`toFixed(6)` output into the UI), and — critically — no account identity or
sign-out affordance anywhere in the chrome, despite the dashboard being a
wallet-authenticated (SIWE session) product.

The user's stated goal: this needs to read as a credible, polished product —
both as a portfolio piece and as something that could plausibly onboard a
real paying client — not a scaffolded tutorial project. Confirmed during
brainstorming: this is a two-phase split. This phase (1s) covers the visual
design system and the currently-entirely-missing account surface
(disconnect, settings/profile). A later phase covers onboarding, a plan
detail page, and post-action confirmation states — explicitly out of scope
here.

## Scope: dashboard route group only

This phase touches only `apps/web/app/(dashboard)/**` and the components it
exclusively uses (`DashboardNav`, the dashboard's `layout.tsx`). The
marketing page (`/`) and portal (`(portal)` route group) already went
through their own validated design passes in earlier phases and are not
touched here. Both already use the same underlying token set this phase
extends with new component-level treatment — no token changes, only new
components and better application of existing tokens.

## New `packages/ui` primitives

This phase introduces `packages/ui`'s first generic, non-domain-specific
components — everything that exists there today (`CadencePulse`,
`StatusBadge`, `SplitFlow`) is billing/split-specific. These four are
reusable across any future page, not just this phase's dashboard work:

- **`Card`** — an elevated container (subtle shadow + border + consistent
  padding), replacing every ad-hoc `<div className="border border-slate/15 p-4">`
  currently scattered across dashboard pages with one real, reusable
  surface treatment.
- **`Skeleton`** — a pulsing placeholder block (width/height configurable
  via props), composed per-page into loading states shaped like the real
  content — e.g., Overview's loading state becomes 4 skeleton stat cards
  in the exact grid the real cards will occupy, not a generic "Loading…"
  line.
- **`EmptyState`** — icon slot + heading + description + optional CTA
  button/link, replacing bare "No data" text on Plans/Payouts/
  Subscriptions when their list is empty.
- **`formatCurrency(value: string | number): string`** — a plain utility
  function (not a component), producing locale-formatted `$1,234.56`-style
  output with thousands separators, replacing every raw
  `` `$${data.mrr_usd}` `` interpolation currently leaking 6-decimal-place
  API values straight into the UI.

## Backend: `POST /v1/auth/logout`

Does not exist today — confirmed via direct inspection of
`apps/api/src/auth/auth.controller.ts`, which only has `nonce` and `verify`
routes. New route, no auth guard required (clearing an absent/already-
invalid cookie is a harmless no-op either way): calls
`reply.clearCookie("cadence_session", { path: "/" })` — matching the exact
cookie name and path option `POST /v1/auth/verify` already uses when
*setting* the cookie — and returns `204`.

## Dashboard chrome redesign

- **New `DashboardHeader` component**, rendered above the page content
  (inside the content column, not the sidebar). Right-aligned account
  menu: `merchant.name` (from the already-fetched `GET /v1/merchants/me`
  response the layout already calls) as the primary label, the merchant's
  `ownerAddress` truncated (`0x1234…5678` style) as secondary text beneath
  it. Clicking opens a dropdown with two items:
  - **Settings** — links to the new `/dashboard/settings` page.
  - **Disconnect** — confirmed with the user to be a full logout: calls
    the new `POST /v1/auth/logout`, then wagmi's `useDisconnect()` to drop
    the wallet connection itself (confirmed these are independent pieces
    of state — the session cookie and the wagmi/ConnectKit wallet
    connection don't clear each other), then redirects to `/dashboard`,
    which re-triggers the layout's existing `checkMerchant()` flow and
    naturally lands on the existing `signed-out` state (no new redirect
    logic needed — this state already exists and already renders
    `SignInButton`).
- **`DashboardNav` gets active-route highlighting** — the current page's
  link gets a filled background (using the existing `sapphire` token at
  low opacity, matching the hover treatment's existing color but making it
  persistent for the active route), not just a hover-only treatment. Icons
  added per nav item (inline SVG, no new icon library dependency).
- **Layout restructure**: `apps/web/app/(dashboard)/layout.tsx`'s current
  `flex` (bare sidebar + `flex-1 p-8` content) becomes sidebar + a content
  column that itself contains `DashboardHeader` above `{children}`, both
  inside the same `flex-1` column so the header spans exactly the content
  width, not the full viewport width.

## New page: `/dashboard/settings`

Business name, wallet address (with a copy-to-clipboard button), a
network/livemode indicator (reusing the existing `StatusBadge` pattern from
`packages/ui`), and a Disconnect button performing the identical action as
the header dropdown's Disconnect item — present here too for discoverability
by a user who hasn't found the header dropdown yet.

## Existing pages updated to use the new primitives

- **Overview** (`/dashboard`): 4 stat cards move from raw bordered divs to
  `Card`, values go through `formatCurrency`, loading state becomes 4
  `Skeleton` cards in the same grid instead of a bare "Loading…" line.
- **Plans / Payouts / Subscriptions list pages**: loading states become
  `Skeleton` rows/cards matching each page's real layout; empty states
  become `EmptyState` with a page-appropriate CTA (e.g., Plans' empty
  state links to `/dashboard/plans/new`); any dollar amounts rendered
  through these pages go through `formatCurrency`.
- **New Plan form** (`/dashboard/plans/new`): visual grouping only — wrap
  the existing field groups (amount/period/trial, recipients) in `Card`
  sections for clearer separation. No validation-logic changes; the
  percentage-sum-to-100 validation and add-recipient behavior already
  built in Phase 1o are untouched.

## Testing

- `formatCurrency`: unit tests covering whole numbers, decimals, and the
  existing 6-decimal-place API value shape (e.g. `"1234.567890"` →
  `"$1,234.57"`), matching this codebase's established utility-function
  test convention (plain Vitest, no component rendering).
- `Card`/`Skeleton`/`EmptyState`: component tests in `packages/ui`
  matching `StatusBadge.tsx`'s existing test precedent (render + assert on
  content/class output, not visual/screenshot testing — this codebase has
  no visual regression tooling and this phase doesn't introduce any).
- `POST /v1/auth/logout`: e2e test (testcontainers, matching every prior
  `apps/api` phase's convention) asserting the response clears the session
  cookie (i.e., a subsequent authenticated request with the old cookie
  fails) and returns `204`.
- `DashboardHeader`'s Disconnect flow: component test with mocked
  `apiFetch` and mocked `useDisconnect`, asserting both are called in the
  correct order and the redirect fires — matching this codebase's
  established wagmi-mocking pattern from prior on-chain-write phases (even
  though this specific flow has no chain interaction, the mocking
  mechanics for wagmi hooks are identical).
- No visual/screenshot regression testing — matches this codebase's
  existing practice throughout every prior design-touching phase (Phase
  1m's marketing site, Phase 1o/1p's wizards) of validating visual
  correctness via manual smoke check, not automated pixel comparison.

## Out of scope (explicit)

- Onboarding flow for first-time/empty-account visitors — later phase.
- A plan detail page — later phase (already deferred once, in Phase 1o).
- Post-action confirmation/success states after create plan, revoke,
  cancel — later phase.
- The marketing page and portal route groups — already validated, not
  touched.
- Any change to the New Plan form's validation logic, the plan-creation
  wizard's on-chain submission flow, or any other business logic anywhere
  in this phase — this is a visual/chrome/account-surface pass only.
- A generic icon library dependency — inline SVGs only, to avoid adding a
  new npm dependency for this phase.
