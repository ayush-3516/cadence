# Implementation status — 2026-12-23

The historical plans in `docs/superpowers/plans/` have unchecked boxes even where the work is implemented. This audit compares their file references with the code and runs the relevant checks. File presence alone is not evidence that a release acceptance criterion is met.

## Existing plans

| Plan | Current evidence | Remaining acceptance work |
| --- | --- | --- |
| Phase 0 — contracts | Local unit, fuzz, and invariant implementation and tests; deployment scripts, gas snapshot, storage layouts | Live deployment verification and a fork test using a real 0xSplits contract. The existing fork test uses an EOA payout destination. Coverage and gas/storage CI gates still need verification. |
| Phase 1a — indexer / DB | Schemas, migrations, handlers, warehouse tests | The projection smoke script requires a configured local deployment; it does not assert the entire indexer flow automatically. |
| Phases 1b–1d — API foundation, plans, subscriptions, customers | API unit and integration tests | No missing implementation file identified. |
| Phases 1e–1i — scheduler, dunning, webhooks, invoices, analytics | Worker integration tests and local Anvil charge / invoice test | Complete browser-to-chain-to-indexer acceptance remains separate from these tests. |
| Phase 1j — SDK | SDK tests and build | Public package publishing is not performed. |
| Phases 1k–1m — dashboard, portal, marketing | Component tests and web production build | Full wallet-driven browser acceptance and automated axe checks remain. |
| Phases 1n–1r — prepare endpoints, creation / subscribe wizards, payouts, allowance revocation | API and component tests; local worker billing flow | Multi-recipient split creation and the wallet subscription / revoke flow still need full live or fork integration. |
| Phase 1s — dashboard design system | Shared UI and dashboard tests; desktop / mobile browser smoke | Browser smoke uses API fixtures, not real wallet transactions. |
| Phase 1t — dunning notifications | DB, event, reconciliation, template, provider, and queue wiring tests | Real email provider delivery requires deployment credentials and an opted-in recipient. |

The apparent missing hook tests are `.tsx` files rather than `.ts`. The invoice migration has a generated name. The dashboard and portal share `apps/web`. The notification queue test was optional in the original plan and now has explicit coverage.

## Improvements implemented in this audit

- Correct USDC base-unit amounts on plans, payouts, checkout, invoices, and charge history. Currency formatting uses integer arithmetic rather than floating point. Existing display tests now use the API's actual integer-unit contract.
- Use actual billing periods in portal and merchant cadence visuals. Merchant subscription responses expose the existing joined plan's `period_seconds`; the SDK adds it as an optional field for compatibility.
- Show webhook signing secrets once, with copy and dismiss controls. Preserve failed form input, report copy failures, and prevent a second creation from overwriting an unrecovered secret.
- Handle API key creation / revocation and webhook replay failures with visible feedback and pending states. Show actual webhook delivery status and HTTP response code.
- Add cursor pagination to plans, subscriptions, payouts, webhook endpoints / deliveries, portal subscriptions, and portal invoices. Share the merchant list implementation and cancel requests through query signals.
- Make dashboard navigation and tables usable on small screens; add current-page semantics, focus outlines, and accessible form labels. Close the account popup on Escape and outside clicks.
- Distinguish unavailable account APIs from expired sessions. Share merchant auth state across the layout and header. Clear previous account query data when signing out, and surface logout failures.
- Add analytics empty states and retries; align cohort month columns even when rows have different offsets.
- Load the split SDK on demand when submitting a multi-recipient plan. The production build reports the new-plan route's first-load JavaScript dropping from 786 kB to 218 kB.
- Log rejected notification sends without adding retries or blocking billing. Release unused provider response bodies.
- Close API database pools on shutdown and close worker queues / pool after draining workers. Close fixture pools before stopping integration-test databases.
- Replace deployment-dependent config / calldata test expectations with controlled fixtures. These tests no longer depend on ignored local deployment files.
- Add the previously missing Turbo dependency, root typecheck / integration-test commands, Next build cache outputs and public environment inputs, and GitHub Actions for builds, typechecks, workspace tests, local API / worker integration tests, and local contract tests.

## Validation

- Workspace suite: 304 tests across DB, SDK, shared code, UI, indexer, API, web, and worker.
- API integration: 89 tests, including a weekly subscription's real billing interval.
- Worker local Anvil integration: 3 tests covering a real charge, duplicate lock protection, and invoice upload.
- Contracts without network forks: 95 unit, fuzz, and invariant tests.
- Workspace typechecks, production builds, frozen offline dependency installation, and whitespace checks.
- Headless Chrome at 1440px and 390px: developers, analytics, and plans render without page-level horizontal overflow; prices use dollars; webhook creation reveals the signing secret. Screenshots were inspected. API responses are fixtures.

CI configuration is added but a hosted GitHub run has not occurred. Contract formatting currently fails on pre-existing source formatting; the CI workflow does not claim a formatting, 95% coverage, gas regression, or storage-layout gate. No live funds, production deployment, email, or package publishing action was taken.

## Next release work, in order

1. Add a repeatable full-stack browser test that deploys locally, signs in, creates a multi-recipient split, subscribes, advances time, and checks indexed revenue, payouts, and invoice results. Include allowance revocation and dunning.
2. Replace the EOA payout fork stand-in with real SplitFactory / Split accounting integration and verify the chosen testnet deployment.
3. Establish the remaining formatting, lint, coverage, gas, storage-layout, and axe CI gates from the PRD with reviewed baselines.
4. Configure deployed service health checks, monitoring, email credentials, and release environments; verify the production-like demo before publishing.

The PRD's later smart-account / gasless, multi-chain, audit, and mainnet milestones are future phases, not implemented by the existing Phase 0–1t plans.
