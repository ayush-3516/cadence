# Cadence

**Recurring USDC payments, shared revenue, and a clear view of every membership.**

[![CI](https://github.com/ayush-3516/cadence/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ayush-3516/cadence/actions/workflows/ci.yml)

Cadence is a subscription billing platform built for businesses, creators, and communities on Base. A business sets a price and revenue-sharing rules; customers approve payments from their own wallets; background services coordinate renewals, receipts, and payment recovery.

Customers retain control of their wallets. Payments move through on-chain subscription rules to the business's chosen payout destination, with revenue sharing through 0xSplits.

[Try the guided demo](#try-the-guided-demo) · [How it works](#how-it-works) · [Development](#development) · [Project status](#project-status)

## Try the guided demo

Get a five-minute introduction without setting up a wallet, database, or blockchain connection. You only need **Node.js 20 or newer** and Git.

```sh
git clone https://github.com/ayush-3516/cadence.git
cd cadence
node scripts/demo.mjs --open
```

The walkthrough opens at **http://127.0.0.1:3020**. If a browser does not open automatically, use the address printed in your terminal. Press **Ctrl+C** to stop it.

Already have the repository and pnpm? Run:

```sh
pnpm demo --open
```

Follow Maya's $40 membership through eight chapters: the overview, plan creation, signup, automatic renewal, revenue sharing, a failed payment, recovery, and cancellation. Turn on **Show presenter notes** for a ready-to-read explanation.

**This is an illustrated demo with sample data.** It does not collect real payments or send emails. The full application and its integration tests are separate.

![Cadence guided walkthrough showing the customer story and membership overview with sample data](docs/images/guided-walkthrough.png)

[Read the presenter guide](docs/demo-guide.md) for a complete script and a suggested live-product walkthrough.

## What you can do

| Area | Capabilities |
| --- | --- |
| **Business dashboard** | Create subscription plans, set trials and revenue splits, view subscriptions, inspect payouts, and track recurring revenue and retention. |
| **Customer portal** | Review plans, subscribe with wallet approval, manage memberships, cancel, revoke spending permission, and access invoices. |
| **Recurring billing** | Find payments that are due, submit charges, track failures, and apply configurable retry schedules. |
| **Revenue sharing** | Choose collaborators and allocation percentages; route net payments to a split and index recipient payouts. |
| **Invoices and reminders** | Generate invoice PDFs with transaction references; notify opted-in customers about failed payments, upcoming trial endings, and cancellation. |
| **Developer tools** | Integrate through a REST API and TypeScript SDK; create API keys, configure signed webhooks, inspect deliveries, and replay failures. |

## How it works

1. **Create an offer.** A business chooses the price, billing period, optional trial, and payout destination.
2. **Get customer permission.** The customer subscribes using an ERC-20 allowance or a permit-based authorization. The spending limit remains under the customer's control.
3. **Collect payments when due.** A worker submits a charge when the subscription is eligible. The contract checks the subscription and transfers funds according to its rules.
4. **Record what happened.** An indexer projects on-chain activity into the database so dashboards, payment history, and payout views can update.
5. **Handle the rest of the billing cycle.** Supporting services generate invoices, deliver webhooks, and track payment retries and customer reminders.

A charge routes net proceeds to the payout destination. **Collecting a payment and distributing a split are separate operations.** Canceling a membership stops future subscription charges; revoking token allowance is a separate wallet action.

```mermaid
flowchart LR
    Web["Business dashboard / customer portal"] --> Wallet["Customer or merchant wallet"]
    Wallet --> Contracts["Subscription contracts"]
    Worker["Billing worker"] -->|Submit due charges| Contracts
    Contracts -->|Net payment| Split["Business payout split"]
    Split -->|Distribution| Recipients["Recipient wallets"]
    Contracts -->|Events| Indexer["Chain indexer"]
    Split -->|Payout events| Indexer
    Indexer --> DB[(PostgreSQL)]
    DB --> API["REST API"]
    API --> Web
    Worker --> Services["Invoices, webhooks, email reminders"]
```

## Architecture

| Component | Location | Technology / responsibility |
| --- | --- | --- |
| Web application | [`apps/web`](apps/web) | Next.js, React, Tailwind CSS, wagmi, and viem; dashboard, portal, and marketing pages. |
| API | [`apps/api`](apps/api) | NestJS with Fastify; wallet sign-in, merchant data, plans, subscriptions, analytics, and integrations. |
| Indexer | [`apps/indexer`](apps/indexer) | Ponder; projects subscription, charge, and split payout events into queryable data. |
| Worker | [`apps/worker`](apps/worker) | BullMQ and Redis; scheduled billing, retries, invoices, notifications, and delivery jobs. |
| Contracts | [`packages/contracts`](packages/contracts) | Solidity and Foundry; subscription lifecycle, fee configuration, and contract tests. |
| Database | [`packages/db`](packages/db) | PostgreSQL and Drizzle ORM; application schemas, migrations, and on-chain projections. |
| SDK | [`packages/sdk`](packages/sdk) | TypeScript client for the API, used within this workspace. |
| Shared code | [`packages/shared`](packages/shared) | Contract ABIs and common utilities. |
| UI components | [`packages/ui`](packages/ui) | Shared components, loading states, and display utilities. |
| Guided demo | [`demo`](demo) | Standalone browser walkthrough served by [`scripts/demo.mjs`](scripts/demo.mjs). |

The contract core includes `SubscriptionManager` and `FeeRegistry`. The custom `RevenueSplitter` is a showcase implementation; the application's multi-recipient plan flow uses the 0xSplits SDK. See the [contracts documentation](packages/contracts/README.md) for implementation details.

## Development

The standalone demo above is the quickest way to explore the project. Running the full application also requires its databases, chain configuration, deployment addresses, and service credentials.

### Prerequisites

- **Node.js 20+**; CI uses Node.js 22.
- **pnpm 10.0.0**, matching the repository's `packageManager` setting.
- **Foundry** (`forge`, `anvil`, and `cast`) for contract work and local billing integration tests.
- **Docker** for PostgreSQL, Redis, and test containers.
- An **S3-compatible storage service** for invoice PDFs when running the full worker.

Initialize the contract dependencies and install the workspace:

```sh
git submodule update --init --recursive
pnpm install --frozen-lockfile
```

### Configure the application

Copy the checked-in templates:

```sh
cp apps/api/.env.local.example apps/api/.env.local
cp apps/indexer/.env.local.example apps/indexer/.env.local
cp apps/web/.env.local.example apps/web/.env.local
cp apps/worker/.env.local.example apps/worker/.env.local
```

The templates are starting points. Complete the configuration for your selected deployment:

| Application | Configuration to review |
| --- | --- |
| API | Database URL, authentication secrets and domain, CORS origins, `CHAIN_ID`, and `RPC_URL_HTTP`. |
| Indexer | RPC URL, database/schema, contract addresses from `deployments/84532.json`, and deployment start blocks in `ponder.config.ts`. |
| Web | API URL, WalletConnect project ID, portal publishable key, chain ID, subscription-manager address, and `NEXT_PUBLIC_USDC_ADDRESS`. |
| Worker | Database/Redis URLs, chain/RPC and relayer configuration, webhook signing key, S3 storage settings, `RESEND_API_KEY`, `EMAIL_FROM_ADDRESS`, and `PORTAL_BASE_URL`. |

The API and worker load contract addresses from **`deployments/<chainId>.json`**. The current indexer targets **84532 / Base Sepolia**. Deployment JSON files are local artifacts and are not included in a fresh clone; generate the matching record as part of your [contract deployment setup](packages/contracts/README.md#deployment). A full multi-recipient local demo needs the configured 0xSplits contracts, such as on a Base Sepolia fork.

Use local/test credentials for development and keep secrets out of Git. Values prefixed `NEXT_PUBLIC_` are exposed to the browser; use a **publishable** key for the portal, never a secret API key.

### Start the services

Start the database and queue infrastructure:

```sh
docker compose up -d postgres redis
```

With the chain deployment, environment files, and S3-compatible storage configured, build the packages and apply application migrations:

```sh
pnpm build
export DATABASE_URL="postgres://cadence:cadence@localhost:5432/cadence"
pnpm --filter @cadence/db migrate
```

The database URL above matches the local Docker Compose defaults; change it if your database configuration differs. Start each application in its own terminal:

```sh
# Indexer
pnpm --filter @cadence/indexer dev

# API
pnpm --filter @cadence/api start:dev

# Web
pnpm --filter @cadence/web dev

# Worker: load its environment file explicitly
pnpm --filter @cadence/worker exec node --env-file=.env.local dist/index.js
```

Rebuild or restart the web application after changing `NEXT_PUBLIC_` deployment settings.

| Local surface | Default address |
| --- | --- |
| Marketing page | http://localhost:3001 |
| Business dashboard | http://localhost:3001/dashboard |
| Customer portal | http://localhost:3001/portal |
| API documentation | http://localhost:3000/docs |
| API health | http://localhost:3000/v1/health |
| Guided walkthrough | http://127.0.0.1:3020 |

The guided walkthrough is started separately with `pnpm demo`.

## Validation

```sh
pnpm build         # Production builds in dependency order
pnpm typecheck     # Workspace TypeScript checks
pnpm test          # Workspace unit, component, and service tests
pnpm test:demo     # Standalone walkthrough and accounting tests
pnpm test:e2e      # API integration + local Anvil billing flow
```

Docker is required for the database, queue, and storage integration tests. The local billing flow also requires Foundry. The guided demo tests use Node.js and a temporary local HTTP server.

Run contract unit, fuzz, and invariant tests without a network fork:

```sh
cd packages/contracts
forge test --no-match-path 'test/fork/*' --summary
```

The fork tests require an accessible Base Sepolia RPC. The [CI workflow](.github/workflows/ci.yml) runs builds, typechecks, workspace and demo tests, API/local-chain integration tests, and local contract tests.

## Project status

**Current scope: a local/testnet subscription billing MVP targeting Base Sepolia.** The code includes the dashboard, portal, contract lifecycle, worker, indexing, invoices, analytics, SDK, and guided demo.

The [implementation audit](docs/implementation-status.md) records tested behavior and outstanding acceptance work. Remaining release work includes a complete wallet-to-indexer browser test, real Split accounting verification on a fork, and additional coverage, accessibility, gas, and storage-layout gates. Mainnet release, smart-account gasless flows, and multi-chain support are later milestones.

## Documentation

- [Nontechnical demo and presenter script](docs/demo-guide.md)
- [Implementation status and remaining release work](docs/implementation-status.md)
- [Contract architecture, development, and deployment](packages/contracts/README.md)
- [Design specifications](docs/superpowers/specs)
- [Implementation plans](docs/superpowers/plans)
