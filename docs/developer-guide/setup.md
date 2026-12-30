# Development Setup

This guide walks you through setting up a development environment for Farm. For operator installation on Kubernetes, Docker Compose, or a workstation, see the [Installation guide](../user-guide/installation.md).

## Prerequisites

### Required Software

| Software | Version | Purpose |
|----------|---------|---------|
| Node.js | 26.x (recommended, matches CI/Docker) | JavaScript runtime |
| npm | 11+ (bundled with Node.js 26) | Package manager |
| Docker | 24+ | Containerization and environment isolation |
| Docker Compose | 2.20+ | Multi-container orchestration |
| Make | 4+ | Task automation and simplified commands |
| Git | Latest | Version control |

### Optional Kubernetes Tooling

| Software | Version | Purpose |
|----------|---------|---------|
| Kubernetes | 1.26+ | Local or remote cluster for chart testing |
| Helm | 3.10+ | Deploy the Farm Helm chart |
| kubectl | Current stable | Inspect workloads, Jobs, and services |
| KinD | Current stable | Local Kubernetes cluster used by the chart workflow |

### Recommended Tools

- **Visual Studio Code** with the following extensions:
  - ESLint
  - Prettier
  - TypeScript and JavaScript Language Features
  - Tailwind CSS IntelliSense

## Getting Started

### 1. Clone the Repository

```bash
git clone https://github.com/Ops-Talks/farm.git
cd farm
```

### 2. Install Dependencies

```bash
# Install all workspace dependencies (API + Web)
npm install
```

Copy the example environment file and set the required secrets:

```bash
cp .env.example .env
```

Generate strong values and place them in `.env`:

```bash
openssl rand -hex 24   # POSTGRES_PASSWORD and DATABASE_PASSWORD (must match)
openssl rand -hex 32   # JWT_SECRET (minimum 32 characters)
openssl rand -hex 32   # CREDENTIAL_ENCRYPTION_KEY (32-byte credential encryption key)
openssl rand -hex 24   # GRAFANA_ADMIN_PASSWORD (when using observability stack)
```

Docker Compose refuses to start while required secrets are empty. It requires `POSTGRES_PASSWORD`, `DATABASE_PASSWORD`, `JWT_SECRET`, and `CREDENTIAL_ENCRYPTION_KEY`; `POSTGRES_PASSWORD` must match `DATABASE_PASSWORD`.

### 3. Start the Development Server

#### Option A: Full Stack with Docker (Recommended)

Start the entire stack (API, database, Redis, observability, docs, and web) with a single command:

```bash
make up-all
```

This builds all images and starts all containers. Access points:

| Service | URL |
|---------|-----|
| Web UI | [http://localhost:3001](http://localhost:3001) |
| API | [http://localhost:3000/api](http://localhost:3000/api) |
| Swagger UI | [http://localhost:3000/api/docs](http://localhost:3000/api/docs) (disabled by default; set `SWAGGER_ENABLED=true`, `SWAGGER_USER`, and `SWAGGER_PASSWORD`) |
| Grafana | [http://localhost:3002](http://localhost:3002) |
| Prometheus | [http://localhost:9090](http://localhost:9090) |
| MkDocs | [http://localhost:8000](http://localhost:8000) |

To stop and clean up:

```bash
make down-all
# Or to wipe database data as well:
make down-docker-clean
```

#### Seeding Sample Data

After starting the application, populate the database with sample data:

```bash
DATABASE_PASSWORD=password DATABASE_SYNC=true make seed
```

This creates default users and sample catalog entries. The seeder is idempotent and only runs in development/test environments.

| User | Password | Role |
|------|----------|------|
| admin | Admin1234 | admin |
| org-owner | OrgOwner1 | user |
| org-admin | OrgAdmin1 | user |
| org-member | OrgMember1 | user |
| cross-org-member | CrossOrg1 | user |
| team-lead | TeamLead1 | user |
| viewer | Viewer1234 | user |

#### Option B: Core Stack without Observability (Docker)

```bash
make up-docker
```

This starts PostgreSQL, Redis, the API, and the Web UI without the observability stack or MkDocs profile. Use it when working on application features without the full observability stack.

#### Option C: Local Development (Node.js)

For local development with hot-reload, start PostgreSQL and Redis with Docker and run the backend and frontend locally. For host-run processes, set `DATABASE_HOST=localhost` and `REDIS_HOST=localhost` in `.env` (the example file uses the Compose service hostname `postgres` and leaves `REDIS_HOST` empty). The TypeORM CLI reads `apps/api/.env` rather than the repository-root `.env`, so copy the file before running migrations:

```bash
# Start PostgreSQL and Redis
docker compose up -d postgres redis

# Apply migrations (TypeORM CLI reads apps/api/.env)
cp .env apps/api/.env
npm run migration:run -w apps/api

# Start backend (port 3000)
npm run api:dev

# Start frontend (port 3001, separate terminal)
npm run web:dev -- --port 3001
```

#### Running Documentation Server

The documentation server is part of the main `docker-compose.yml` under the `docs` profile:

```bash
make docs-up        # Start MkDocs at http://localhost:8000
make docs-down      # Stop
make docs-build     # Build static site into ./site
make docs-logs      # Follow container logs
```

## Project Structure

```text
farm/
  apps/
    api/                   # NestJS backend
      src/
        app.module.ts      # Root application module
        main.ts            # Application entry point
        common/            # Shared utilities (filters, guards, health, logger)
        config/            # Environment configuration with Joi validation
        database/          # Seeds and database utilities
        migrations/        # TypeORM migrations
        modules/           # Feature modules
          auth/            # Authentication, JWT, OAuth (GitHub, Google), Keycloak OIDC
          catalog/         # Software component catalog with YAML discovery
          documentation/   # Markdown documentation with tree navigation
          environments/    # Environments and deployment tracking
          teams/           # Teams and ownership management
          organization/    # Multi-tenant org isolation and RBAC
          audit-log/       # Immutable audit trail
          plugin-manager/  # Plugin registry and discovery
          analytics/       # Catalog health, DORA metrics, usage reports
          alerting/        # PromQL-based alerting rules
          dashboard/       # Custom dashboard builder with widgets
          slo/             # Service Level Objectives and error budgets
          incident/        # Incident lifecycle and post-mortem
          pipelines/       # Multi-stage pipeline execution with WebSocket streaming
          service-template/ # Golden path templates and service scaffolding
          environment-request/ # Environment provisioning approval workflow
          helm/            # Helm release discovery and sync
          kubernetes/      # Kubernetes workload, CRD, Rollout, Kyverno, Gatekeeper, Dragonfly, Flux, KEDA discovery
          istio/           # Istio service mesh traffic and security
          linkerd/         # Linkerd service mesh metrics and control plane status
          opa/             # OPA policy evaluation and policy management
          registry/        # Container registry integration (DockerHub, ECR, GCR, Harbor)
          finops/          # OpenCost cost data sync and budget tracking
          search/          # Cross-entity quick search (components, teams, environments)
          integrations/    # CI/CD integrations (ArgoCD, CircleCI, Jenkins, TravisCI)
          cloud/           # AWS, GCP, Azure resource discovery and cost
          tag-policy/      # Tag governance and compliance
          gateway/         # API gateway (Kong, AWS API Gateway) integration
          api-specs/       # API specification lifecycle and consumer tracking
          features/        # Feature availability aggregator and status flags
          setup/           # Admin onboarding checklist and setup state
      test/                # End-to-end tests (supertest + PostgreSQL via testcontainers)
    apps/web/              # Next.js frontend
      src/
        app/               # App Router pages
        components/        # React components
        contexts/          # Context providers
        lib/               # API client, WebSocket, utilities
        types/             # TypeScript types
      e2e/                 # Playwright browser-level E2E tests
  docs/                    # MkDocs documentation source
```

## Available Scripts

### Backend

Run these from the monorepo root, or from within `apps/api/` directly.

| Script | Description |
|--------|-------------|
| `npm run api:dev` | Start API with hot-reload (root workspace command) |
| `npm run api:build` | Build the API |
| `npm run api:test` | Run API unit tests |
| `npm run api:test:e2e` | Run API E2E tests |
| `npm run start:dev` (in apps/api) | Start with hot-reload (run from within apps/api/) |
| `npm run lint` (in apps/api) | Run ESLint |
| `npm run format` (in apps/api) | Format code with Prettier |

### Frontend

| Script | Description |
|--------|-------------|
| `make web-dev` | Start dev server with hot-reload |
| `make web-build` | Build for production |
| `make web-lint` | Run ESLint |
| `make web-test` | Run Vitest tests |
| `npm run web:dev` | Start dev server (direct npm workspace command) |
| `npm run web:build` | Build for production (direct) |
| `npm run web:test` | Run Vitest tests (direct) |

## Makefile Targets

| Target | Description |
|--------|-------------|
| `make up-docker` | Build and start the core stack (PostgreSQL, Redis, API, Web) |
| `make down-docker` | Stop Docker containers |
| `make down-docker-clean` | Stop containers and remove database volumes |
| `make up-observability` | Start API + DB + Redis + Grafana + Prometheus + Tempo |
| `make up-all` | Start the full stack (API + DB + Redis + Observability + Docs + Web) |
| `make down-all` | Stop the full stack |
| `make healthcheck` | Query the local API advanced health endpoint |
| `make seed` | Seed the database with sample data |
| `make check` | Run all checks (backend + frontend) |
| `make check-back` | Run backend checks (fmt, lint, test, e2e) |
| `make check-front` | Run frontend checks (lint, build, test) |
| `make web-dev` | Start the frontend dev server |
| `make web-build` | Build the frontend for production |
| `make web-lint` | Lint the frontend code |
| `make web-test` | Run frontend tests |
| `make docs-up` | Start the documentation server (MkDocs) |
| `make docs-down` | Stop documentation container |
| `make test-docker` | Execute backend tests in a clean container |
| `make release` | Create a new release using release-it |

## Development Workflow

### Making Changes

1. Create a new branch from `main`:
   ```bash
   git checkout -b feature/your-feature-name
   ```

2. Make your changes

3. Run checks:
   ```bash
   make check          # Full check (backend + frontend)
   make check-back     # Backend only
   make check-front    # Frontend only
   ```

4. Commit your changes:
   ```bash
   git add .
   git commit -m "feat: add your feature description"
   ```

### Code Style

Farm uses ESLint and Prettier to maintain consistent code style:

- Run `npm run lint` to check for linting issues
- Run `npm run format` to automatically format code
- Most editors can be configured to format on save

### Debugging

#### Backend (VS Code)

Create a `.vscode/launch.json` file:

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "node",
      "request": "launch",
      "name": "Debug Farm API",
      "runtimeExecutable": "npm",
      "runtimeArgs": ["run", "start:debug"],
      "console": "integratedTerminal"
    }
  ]
}
```

#### Backend (Command Line)

```bash
npm run start:debug
# Attach debugger to port 9229
```

## Environment Variables

### Backend

| Variable | Default | Description |
|----------|---------|-------------|
| `NODE_ENV` | `development` | Runtime environment |
| `PORT` | `3000` | HTTP server port |
| `LOG_LEVEL` | `info` | Minimum log level for Winston |
| `DATABASE_TYPE` | `postgres` | Database engine (`postgres`, `sqlite`) |
| `DATABASE_HOST` | `localhost` | Database hostname |
| `DATABASE_PORT` | `5432` | Database port |
| `DATABASE_USER` | `postgres` | Database username |
| `DATABASE_PASSWORD` | `postgres` (development/test only) | Database password; required in production/provision |
| `DATABASE_NAME` | `farm` | Database name |
| `DATABASE_SYNC` | `false` | Enable TypeORM auto-sync |
| `DATABASE_POOL_SIZE` | `10` | Database connection pool size |
| `JWT_SECRET` | development/test-only default | Secret key for JWT signing; required with min 32 chars in production/provision |
| `CREDENTIAL_ENCRYPTION_KEY` | development/test-only default | Dedicated 32-byte key (64-char hex or base64) for integration credential encryption; required in production/provision |
| `CREDENTIAL_ENCRYPTION_KEYS` | *(empty)* | Optional comma-separated `version:key` map for previous/rotating credential keys |
| `CREDENTIAL_ENCRYPTION_ACTIVE_VERSION` | `1` | Active credential encryption key version |
| `CREDENTIAL_LEGACY_JWT_SECRET` | *(empty)* | Optional legacy JWT secret for decrypting old unprefixed credential payloads during migration |
| `JWT_EXPIRATION` | `3600s` | JWT token expiration time |
| `ALLOWED_ORIGINS` | *(empty)* | Comma-separated explicit http(s) origins; empty disables CORS, wildcard rejected in production |
| `SWAGGER_ENABLED` | `false` | Mount Swagger UI at `/api/docs` |
| `SWAGGER_USER` | *(empty)* | HTTP Basic Auth username for `/api/docs`; required when Swagger enabled in production |
| `SWAGGER_PASSWORD` | *(empty)* | HTTP Basic Auth password for `/api/docs`; required (min 16 chars in production) when Swagger enabled |
| `THROTTLE_TTL` | `60000` | Rate limit time window (ms) |
| `THROTTLE_LIMIT` | `10` | Maximum requests per TTL window |
| `REDIS_HOST` | *(empty)* | Redis hostname (empty for in-memory cache) |
| `REDIS_PORT` | `6379` | Redis port |
| `CACHE_TTL` | `30` | Cache time-to-live (seconds) |
| `SMTP_HOST` | *(empty)* | SMTP server hostname (empty to disable email) |
| `SMTP_PORT` | `587` | SMTP server port |
| `SMTP_SECURE` | `false` | Use TLS (`true` for port 465) |
| `SMTP_USER` | *(empty)* | SMTP authentication username |
| `SMTP_PASS` | *(empty)* | SMTP authentication password |
| `SMTP_FROM` | `Farm <noreply@farm.local>` | Default sender address |
| `OTEL_ENABLED` | `false` | Enable OpenTelemetry trace export |
| `OTEL_EXPORTER_ENDPOINT` | `http://localhost:4318/v1/traces` | OTLP HTTP endpoint |
| `OTEL_SERVICE_NAME` | `farm-api` | Service name in trace metadata |
| `GRAFANA_URL` | *(empty)* | Grafana base URL (leave empty to disable Grafana links) |
| `PROMETHEUS_URL` | `http://localhost:9090` | Prometheus endpoint for metrics proxy |
| `JAEGER_URL` | `http://localhost:16686` | Jaeger UI endpoint for traces proxy |
| `LOKI_URL` | `http://localhost:3100` | Loki endpoint for log aggregation proxy |
| `GITHUB_CLIENT_ID` | *(empty)* | GitHub OAuth application client ID |
| `GITHUB_CLIENT_SECRET` | *(empty)* | GitHub OAuth application client secret |
| `GITHUB_CALLBACK_URL` | `http://localhost:3000/api/v1/auth/github/callback` | GitHub OAuth redirect URI |
| `GOOGLE_CLIENT_ID` | *(empty)* | Google OAuth application client ID |
| `GOOGLE_CLIENT_SECRET` | *(empty)* | Google OAuth application client secret |
| `GOOGLE_CALLBACK_URL` | `http://localhost:3000/api/v1/auth/google/callback` | Google OAuth redirect URI |
| `SLACK_WEBHOOK_URL` | *(empty)* | Slack incoming webhook URL for notifications (leave empty to disable) |
| `TEAMS_WEBHOOK_URL` | *(empty)* | Microsoft Teams webhook URL for notifications (leave empty to disable) |
| `PLUGINS_DIR` | `./plugins` | Directory scanned for external `plugin.json` metadata manifests (code is not loaded) |
| `KUBECONFIG_PATH` | *(empty)* | Path to a kubeconfig file; leave empty to use in-cluster config (Kubernetes, Helm, and CRD features) |
| `OPA_URL` | `http://localhost:8181` | OPA server base URL for policy evaluation (Policy Engine module) |
| `OPENCOST_URL` | _(unset)_ | OpenCost base URL for cost data retrieval (FinOps module); feature unavailable when unset |
| `COST_SYNC_CRON` | `0 3 * * *` | Cron expression for the background cost sync schedule (FinOps module) |
| `RUN_BACKGROUND_JOBS` | `true` | Run BullMQ processors and cron jobs in the current process; set `false` on API pods when a dedicated worker runs |
| `KUBERNETES_ANNOTATION_SYNC_CRON` | `*/5 * * * *` | Kubernetes annotation-based catalog sync schedule |
| `KUBERNETES_ROLLOUT_POLL_CRON` | `*/60 * * * * *` | Argo Rollouts status polling schedule |
| `KUBERNETES_FLUX_POLL_CRON` | `*/5 * * * *` | Flux reconciliation failure polling schedule |
| `REGISTRY_TYPE` | *(empty)* | Registry adapter selector: `dockerhub`, `ecr`, `gcr`, or `harbor` |
| `REGISTRY_URL` | *(empty)* | Registry base URL, AWS account ID (ECR), or GCP region (GCR) |
| `REGISTRY_CREDENTIALS` | *(empty)* | JSON credentials string for the selected registry adapter |
| `HEALTH_HEAP_THRESHOLD_MB` | `512` | Heap memory threshold in MB for the health check endpoint |
| `HEALTH_RSS_THRESHOLD_MB` | `1024` | RSS memory threshold in MB for the health check endpoint |
| `GATEWAY_KONG_ENABLED` | `false` | Enable Kong gateway adapter |
| `GATEWAY_KONG_URL` | *(empty)* | Kong Admin API base URL |
| `GATEWAY_KONG_API_KEY` | *(empty)* | API key for Kong Admin API authentication |
| `GATEWAY_AWS_ENABLED` | `false` | Enable AWS API Gateway adapter |
| `GATEWAY_AWS_REGION` | *(empty)* | AWS region for the API Gateway adapter |
| `GATEWAY_AWS_ACCESS_KEY_ID` | *(empty)* | AWS access key ID for the API Gateway adapter |
| `GATEWAY_AWS_SECRET_ACCESS_KEY` | *(empty)* | AWS secret access key for the API Gateway adapter |
| `LDAP_URL` | *(empty)* | LDAP server URL (e.g. `ldap://ldap.example.com:389`). Leave empty to disable LDAP authentication. |
| `LDAP_BIND_DN` | *(empty)* | Distinguished name used for the service-account bind (e.g. `cn=service,dc=example,dc=com`) |
| `LDAP_BIND_PASSWORD` | *(empty)* | Password for the service-account bind DN |
| `LDAP_SEARCH_BASE` | *(empty)* | Base DN for user search (e.g. `ou=users,dc=example,dc=com`) |
| `LDAP_SEARCH_FILTER` | `(uid={{username}})` | LDAP search filter. `{{username}}` is replaced with the login value at runtime. |
| `LDAP_ADMIN_GROUP` | *(empty)* | Partial DN string that identifies the admin group (e.g. `cn=farm-admins`). Users whose `memberOf` attribute contains this string receive the `admin` role. Leave empty to assign `user` role to all LDAP logins. |

### Frontend

| Variable | Default | Description |
|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | *(none)* | Public API URL (fallback for rewrites) |
| `API_INTERNAL_URL` | `http://api:3000/api` | Internal Docker API URL (build-time) |
| `NEXT_PUBLIC_WS_URL` | `http://localhost:3000` | WebSocket server URL |
| `NEXT_PUBLIC_KIBANA_URL` | *(empty)* | Kibana base URL for Elasticsearch deep-link generation. When set, component Elasticsearch index entries render a "Open in Kibana" link pointing to the Discover view. Leave empty to disable Kibana links. |
| `NEXT_TELEMETRY_DISABLED` | `1` | Disable Next.js anonymous telemetry (set in `apps/web/.env.local`) |

## OAuth Social Login

Farm supports login via GitHub and Google using OAuth 2.0. Both providers are optional — if the credentials are not configured, the buttons are still rendered in the UI but will fail at the GitHub/Google authorization page. Leave all six variables empty to disable social login entirely.

### GitHub OAuth

1. Go to **github.com → Settings → Developer settings → OAuth Apps → New OAuth App**.
2. Fill in the fields:

   | Field | Value |
   |-------|-------|
   | Application name | Farm |
   | Homepage URL | `http://localhost:3000` (or your production domain) |
   | Authorization callback URL | `http://localhost:3000/api/v1/auth/github/callback` |

3. After creating the app, copy the **Client ID** and generate a **Client Secret**.
4. Add to `apps/api/.env`:

```env
GITHUB_CLIENT_ID=your_client_id
GITHUB_CLIENT_SECRET=your_client_secret
GITHUB_CALLBACK_URL=http://localhost:3000/api/v1/auth/github/callback
```

### Google OAuth

1. Go to **console.cloud.google.com → APIs & Services → Credentials → Create Credentials → OAuth 2.0 Client ID**.
2. Set application type to **Web application**.
3. Add an authorized redirect URI: `http://localhost:3000/api/v1/auth/google/callback`
4. Copy the **Client ID** and **Client Secret**.
5. Add to `apps/api/.env`:

```env
GOOGLE_CLIENT_ID=your_client_id
GOOGLE_CLIENT_SECRET=your_client_secret
GOOGLE_CALLBACK_URL=http://localhost:3000/api/v1/auth/google/callback
```

### Production

Replace `http://localhost:3000` with your public domain in all callback URLs. Update the registered callback URL in the GitHub/Google developer console to match.

When running via Docker Compose, add the variables to the `api` service environment in `docker-compose.yml` or pass them via a `.env` file at the repository root.

### How it works

1. User clicks "Continue with GitHub" or "Continue with Google" on the login page.
2. The browser navigates to `GET /api/v1/auth/github` (or `/google`), which redirects to the provider's authorization page.
3. After the user authorizes, the provider redirects back to the callback URL.
4. The API finds or creates the user account, then returns a JWT access token and refresh token.
5. The browser is redirected to the Farm dashboard with the session established.

## LDAP / Active Directory

Farm supports authentication against an LDAP directory or Active Directory server. LDAP login is optional — leave `LDAP_URL` empty to disable it entirely.

### How it works

1. The client sends `POST /api/v1/auth/login/ldap` with `username` and `password`.
2. The API performs a service-account bind using `LDAP_BIND_DN` / `LDAP_BIND_PASSWORD`, then searches for the user entry matching `LDAP_SEARCH_FILTER` within `LDAP_SEARCH_BASE`.
3. The API binds again using the found user's DN and the supplied password to verify the credentials.
4. On a successful user bind, the API resolves or creates a Farm user account mapped to the LDAP entry.
4. If `LDAP_ADMIN_GROUP` is set and the user's `memberOf` attribute contains that string, the user receives the `admin` role; otherwise the `user` role is assigned.
5. The endpoint returns the same `{ user, token, refreshToken }` payload as the standard login.

### Configuration

Set the following variables in `apps/api/.env`:

```env
LDAP_URL=ldap://ldap.example.com:389
LDAP_BIND_DN=cn=service,dc=example,dc=com
LDAP_BIND_PASSWORD=service_password
LDAP_SEARCH_BASE=ou=users,dc=example,dc=com
LDAP_SEARCH_FILTER=(uid={{username}})
LDAP_ADMIN_GROUP=cn=farm-admins
```

For Active Directory, the search filter is typically `(sAMAccountName={{username}})` and the bind DN uses the UPN format: `serviceaccount@example.com`.

### Attribute mapping

| LDAP attribute | Farm field | Fallback |
|---|---|---|
| `mail` | `email` | `uid@ldap.local` or `<first-rdn-value>@ldap.local` |
| `displayName` / `cn` | `displayName` | email value |
| `givenName` | `firstName` | *(none)* |
| `sn` | `lastName` | *(none)* |
| `memberOf` | `roles` | `["user"]` |

## Troubleshooting

### Port Already in Use

If port 3000 is already in use:

```bash
PORT=3001 npm run api:dev
```

### Dependency Issues

```bash
rm -rf node_modules package-lock.json
npm install
```

### Frontend Build Errors

```bash
cd apps/web
rm -rf node_modules .next
cd ../..
npm install
npm run web:build
```

### Docker Port Conflicts

The default port mapping is:

| Container | Port |
|-----------|------|
| farm-api | 3000 |
| farm-web | 3001 |
| farm-grafana | 3002 |
| farm-prometheus | 9090 |
| farm-tempo | 3200, 4318 |
| farm-docs | 8000 |
| farm-db | 5432 |
| farm-redis | 6379 |

If a port is already in use, stop the conflicting process or adjust the port mapping in `docker-compose.yml` or `docker-compose.observability.yml`.


