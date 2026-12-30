# Production Deployment Guide

This guide covers everything required to run Farm in a production environment. All default values in the codebase are designed for local development and must be overridden before going live.

---

## Pre-deployment Checklist

- [ ] Generate a strong `JWT_SECRET` (minimum 32 characters)
- [ ] Generate a dedicated `CREDENTIAL_ENCRYPTION_KEY` (32-byte key, 64-char hex or base64)
- [ ] Point `DATABASE_*` variables to a managed PostgreSQL instance
- [ ] Set `DATABASE_SYNC=false` and run migrations manually
- [ ] Set `NODE_ENV=production`
- [ ] Restrict `ALLOWED_ORIGINS` to explicit http(s) origins (empty disables CORS; wildcard rejected)
- [ ] Leave Swagger disabled, or if needed set `SWAGGER_ENABLED=true` with `SWAGGER_USER` and a `SWAGGER_PASSWORD` of at least 16 characters
- [ ] Configure Redis (`REDIS_HOST`) for queues and real-time notifications
- [ ] Set `NEXT_PUBLIC_API_URL` on the frontend to the public API URL
- [ ] Run `GET /api/health` after deploy and confirm all indicators are `up`

### Reference Architecture

```mermaid
graph TB
    subgraph "Kubernetes Cluster"
        subgraph "farm Namespace"
            API_POD["farm-api<br/>NestJS · :3000"]
            WEB_POD["farm-web<br/>Next.js · :3001"]
            WORKER_POD["farm-worker<br/>BullMQ · crons"]
            MIGRATION["migration-job<br/>pre-install/pre-upgrade hook"]
            BOOTSTRAP["bootstrap/seed jobs<br/>post-install hooks"]
        end

        subgraph "monitoring Namespace (optional)"
            PROM["Prometheus"]
            GRAFANA["Grafana"]
            LOKI["Loki"]
        end
    end

    LB["Load Balancer"] --> WEB_POD
    LB --> API_POD

    API_POD --> PG[("Managed PostgreSQL<br/>RDS, Cloud SQL, etc.")]
    API_POD --> REDIS[("Managed Redis<br/>ElastiCache, Memorystore, etc.")]
    WORKER_POD --> PG
    WORKER_POD --> REDIS
    MIGRATION --> PG
    BOOTSTRAP --> PG

    PROM -.->|scrape| API_POD
```

---

## Environment Variables

### API (`apps/api/.env` or container environment)

#### Required

| Variable | Example | Description |
|----------|---------|-------------|
| `NODE_ENV` | `production` | Enables strict validation (`JWT_SECRET`, `CREDENTIAL_ENCRYPTION_KEY`, and `DATABASE_PASSWORD` become required) |
| `JWT_SECRET` | *(see below)* | JWT signing secret -- minimum 32 characters |
| `CREDENTIAL_ENCRYPTION_KEY` | *(see below)* | Dedicated 32-byte key for integration credential encryption -- 64-char hex or base64; independent from `JWT_SECRET` |
| `DATABASE_HOST` | `db.internal` | PostgreSQL host |
| `DATABASE_PORT` | `5432` | PostgreSQL port |
| `DATABASE_USER` | `farm` | PostgreSQL user |
| `DATABASE_PASSWORD` | *(strong password)* | PostgreSQL password |
| `DATABASE_NAME` | `farm` | PostgreSQL database name |
| `DATABASE_SYNC` | `false` | **Never set to `true` in production** -- use migrations |

Generate secure JWT and credential encryption secrets:

```bash
openssl rand -hex 32   # JWT_SECRET
openssl rand -hex 32   # CREDENTIAL_ENCRYPTION_KEY
```

Optional credential key rotation/migration variables:

| Variable | Example | Description |
|----------|---------|-------------|
| `CREDENTIAL_ENCRYPTION_KEYS` | `1:<old-hex>,2:<new-hex>` | Comma-separated `version:key` map for previous/rotating keys; each key must be 32 bytes |
| `CREDENTIAL_ENCRYPTION_ACTIVE_VERSION` | `2` | Positive integer active key version (default `1`) |
| `CREDENTIAL_LEGACY_JWT_SECRET` | *(old JWT secret)* | Optional; used only to decrypt old unprefixed JWT-derived payloads during migration. No hardcoded fallback |

#### Recommended

| Variable | Recommended value | Description |
|----------|-------------------|-------------|
| `ALLOWED_ORIGINS` | `https://yourdomain.com` | Comma-separated explicit http(s) origins -- empty disables CORS, wildcard `*` is rejected |
| `JWT_EXPIRATION` | `900s` | Access token lifetime (15 min is more secure than the default 1 hour) |
| `THROTTLE_TTL` | `60000` | Rate limit window in milliseconds |
| `THROTTLE_LIMIT` | `30` | Max requests per window per IP |
| `SWAGGER_ENABLED` | `false` | Mount Swagger UI at `/api/docs` (disabled by default) |
| `SWAGGER_USER` | *(custom user)* | HTTP Basic Auth user for `/api/docs`; required when Swagger enabled in production |
| `SWAGGER_PASSWORD` | *(strong password)* | HTTP Basic Auth password for `/api/docs`; required (>=16 chars) when Swagger enabled in production |
| `LOG_LEVEL` | `warn` | Reduces log volume in production (`error`, `warn`, `info`) |
| `DATABASE_POOL_SIZE` | `20` | Connection pool size -- tune based on load |

#### Redis (required for pipelines and real-time notifications)

| Variable | Example | Description |
|----------|---------|-------------|
| `REDIS_HOST` | `redis.internal` | Redis hostname -- leave empty to disable queues |
| `REDIS_PORT` | `6379` | Redis port |
| `CACHE_TTL` | `60` | In-memory cache TTL in seconds |

Without Redis, pipeline execution queues and WebSocket notifications are disabled.

#### Email (optional)

| Variable | Example | Description |
|----------|---------|-------------|
| `SMTP_HOST` | `smtp.sendgrid.net` | SMTP server hostname |
| `SMTP_PORT` | `587` | SMTP port |
| `SMTP_SECURE` | `false` | Use TLS (`true` for port 465) |
| `SMTP_USER` | `apikey` | SMTP username |
| `SMTP_PASS` | *(API key)* | SMTP password or API key |
| `SMTP_FROM` | `Farm <noreply@empresa.com>` | Sender address shown in emails |

#### Observability (optional but recommended)

| Variable | Example | Description |
|----------|---------|-------------|
| `OTEL_ENABLED` | `true` | Enable OpenTelemetry tracing |
| `OTEL_EXPORTER_ENDPOINT` | `http://tempo:4318/v1/traces` | OTLP HTTP trace exporter endpoint |
| `OTEL_SERVICE_NAME` | `farm-api` | Service name in trace metadata |
| `PROMETHEUS_URL` | `http://prometheus:9090` | Prometheus endpoint for PromQL proxy |
| `GRAFANA_URL` | `https://grafana.yourdomain.com` | Grafana base URL shown in the observability dashboard |
| `JAEGER_URL` | `http://jaeger:16686` | Jaeger/Tempo UI URL for trace links |
| `LOKI_URL` | `http://loki:3100` | Loki endpoint for log aggregation proxy |

#### OAuth Social Login (optional)

| Variable | Example | Description |
|----------|---------|-------------|
| `GITHUB_CLIENT_ID` | `Ov23li...` | GitHub OAuth App client ID |
| `GITHUB_CLIENT_SECRET` | *(secret)* | GitHub OAuth App client secret |
| `GITHUB_CALLBACK_URL` | `https://api.yourdomain.com/api/v1/auth/github/callback` | GitHub redirect URI (must match OAuth App settings) |
| `GOOGLE_CLIENT_ID` | `123456-abc.apps.googleusercontent.com` | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | *(secret)* | Google OAuth client secret |
| `GOOGLE_CALLBACK_URL` | `https://api.yourdomain.com/api/v1/auth/google/callback` | Google redirect URI (must match GCP credentials) |

Leave all six empty to disable social login. See the [OAuth Social Login](../developer-guide/setup.md#oauth-social-login) section for instructions on creating the OAuth Apps.

#### CI/CD Integrations (optional)

| Variable | Example | Description |
|----------|---------|-------------|
| `SLACK_WEBHOOK_URL` | `https://hooks.slack.com/...` | Slack incoming webhook for pipeline notifications |
| `TEAMS_WEBHOOK_URL` | `https://outlook.office.com/...` | Microsoft Teams webhook for pipeline notifications |

Credentials for ArgoCD, CircleCI, Jenkins, and Travis CI are stored per-organization in the database (encrypted with AES-256-GCM) and managed through the Integration Settings page -- no env vars required.

#### Kubernetes and Helm (optional)

| Variable | Example | Description |
|----------|---------|-------------|
| `KUBECONFIG_PATH` | `/etc/farm/kubeconfig` | Path to a kubeconfig file. Leave empty to use in-cluster service account |

#### Plugin System (optional)

| Variable | Default | Description |
|----------|---------|-------------|
| `PLUGINS_DIR` | `./plugins` | Directory scanned at startup and on admin reload for external `plugin.json` metadata manifests (code is not loaded) |

---

### Frontend (`apps/web/.env.local` or container environment)

| Variable | Example | Description |
|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `https://api.yourdomain.com/api` | Public API base URL used by the browser |
| `API_INTERNAL_URL` | `http://api:3000/api` | Internal API URL used by Next.js SSR (Docker networking) |
| `NEXT_PUBLIC_WS_URL` | `https://api.yourdomain.com` | WebSocket server base URL |
| `NEXT_PUBLIC_APP_VERSION` | `1.0.0` | Version string displayed in the UI |
| `NEXT_TELEMETRY_DISABLED` | `1` | Disables Next.js anonymous telemetry |

---

## Database Migrations

Never use `DATABASE_SYNC=true` in production. Schema changes must be applied through migrations:

```bash
# Apply all pending migrations
cd apps/api
npm run migration:run

# Revert the last migration if something goes wrong
npm run migration:revert

# Generate a new migration after entity changes (development only)
npm run migration:generate
```

Migration files live in `apps/api/src/migrations/`. Always commit migrations alongside the entity changes that require them.

---

## Credential Encryption & Key Rotation

Integration credentials are encrypted with AES-256-GCM using dedicated keys,
never with `JWT_SECRET` for new writes. Each stored payload is prefixed with its
key version (`v<version>:<base64(iv || tag || ciphertext)>`) and the
`integration_credentials.encryption_key_version` column records that version.
Rotating `JWT_SECRET` does not affect stored credentials.

### Migrating from legacy JWT-derived payloads

Existing rows created before the dedicated-key change have no version prefix
and `encryption_key_version = 0`.

1. Deploy with the new `CREDENTIAL_ENCRYPTION_KEY` (version 1) and temporarily
   set `CREDENTIAL_LEGACY_JWT_SECRET` to the old `JWT_SECRET` value used to
   encrypt legacy rows.
2. Run the rotation tool in dry-run mode to confirm all rows are decryptable:
   `npm run credentials:rotate-key -w apps/api -- --dry-run`
3. Run the rotation for real: `npm run credentials:rotate-key -w apps/api`
4. Verify the summary reports `failed=0`, then remove `CREDENTIAL_LEGACY_JWT_SECRET`.

### Rotating to a new key version

1. Generate a new key (`openssl rand -hex 32`).
2. Add the previous key and the new key to `CREDENTIAL_ENCRYPTION_KEYS`, e.g.
   `CREDENTIAL_ENCRYPTION_KEYS=1:<old-key>,2:<new-key>`, update
   `CREDENTIAL_ENCRYPTION_KEY` to the new key, and set
   `CREDENTIAL_ENCRYPTION_ACTIVE_VERSION=2`. Keep the old key available until
   rotation completes.
3. Deploy the updated configuration and run the rotation dry-run:
   `npm run credentials:rotate-key -w apps/api -- --dry-run`
4. Run the rotation: `npm run credentials:rotate-key -w apps/api`
5. After a successful rotation (`failed=0`), remove the old key from
   `CREDENTIAL_ENCRYPTION_KEYS` and remove `CREDENTIAL_LEGACY_JWT_SECRET` if it
   is still set.

The rotation tool processes rows in batches, is idempotent (already-active rows
are verified and skipped), supports `--dry-run`, and never logs plaintext.

---

## Docker Compose

Docker Compose is intended for local evaluation, demos, and development, not as the production deployment path. The [Installation guide](installation.md#docker-compose) documents the supported setup and cleanup commands. For production, deploy on Kubernetes with the Helm chart described in [Kubernetes](#kubernetes).

The core Compose stack starts PostgreSQL, Redis, the API, and the Web UI:

```bash
# Start PostgreSQL, Redis, API, and Web
make up-docker

# Start the full local stack including observability services and MkDocs
make up-all
```

Provide the required values in a `.env` file at the repository root or pass them directly to the container runtime. Docker Compose refuses to start when `POSTGRES_PASSWORD`, `DATABASE_PASSWORD`, `JWT_SECRET`, or `CREDENTIAL_ENCRYPTION_KEY` is empty; `POSTGRES_PASSWORD` must match `DATABASE_PASSWORD`.

### Example `.env` for Docker Compose

```env
NODE_ENV=production
JWT_SECRET=<openssl rand -hex 32 output>
CREDENTIAL_ENCRYPTION_KEY=<openssl rand -hex 32 output>
POSTGRES_PASSWORD=strong_db_password
DATABASE_PASSWORD=strong_db_password
DATABASE_POOL_SIZE=20
ALLOWED_ORIGINS=https://yourdomain.com
SWAGGER_ENABLED=false
# If enabling Swagger UI in production, also set:
# SWAGGER_USER=ops
# SWAGGER_PASSWORD=strong_swagger_password
REDIS_HOST=redis
NEXT_PUBLIC_API_URL=https://api.yourdomain.com/api
API_INTERNAL_URL=http://api:3000/api
NEXT_PUBLIC_WS_URL=https://api.yourdomain.com
```

---

## Kubernetes

Farm ships a production Helm chart under `deploy/helm/farm/` and publishes it as an OCI artifact. See the [Installation guide](installation.md#kubernetes-with-helm) for the complete production values example and verification steps, and the [Helm Chart guide](../developer-guide/helm-chart.md) for chart development details.

The chart deploys the API, Web frontend, and a dedicated worker Deployment by default (`worker.enabled=true`) with `RUN_BACKGROUND_JOBS=true`. The API Deployment runs with `api.env.RUN_BACKGROUND_JOBS=false`. To run background jobs inside the API instead, set `worker.enabled=false` and `api.env.RUN_BACKGROUND_JOBS="true"` (the chart validates this mutual exclusion).

Production defaults disable the bundled PostgreSQL and Redis subcharts. Configure an external PostgreSQL 16 database and Redis 7 instance, and store `JWT_SECRET`, `CREDENTIAL_ENCRYPTION_KEY`, `DATABASE_PASSWORD`, and `REDIS_PASSWORD` in an operator-managed Kubernetes Secret referenced by `api.existingSecret`.

```bash
kubectl create namespace farm

kubectl create secret generic farm-api -n farm \
  --from-literal=JWT_SECRET="$(openssl rand -hex 32)" \
  --from-literal=CREDENTIAL_ENCRYPTION_KEY="$(openssl rand -hex 32)" \
  --from-literal=DATABASE_PASSWORD="<postgres-password>" \
  --from-literal=REDIS_PASSWORD="<redis-password>"

helm upgrade --install farm oci://ghcr.io/ops-talks/helm-charts/farm \
  --version <VERSION> \
  --namespace farm \
  --create-namespace \
  -f farm-values.yaml
```

The operator-created values file must configure `api.existingSecret: farm-api`, `global.imageRegistry: ghcr.io`, `postgresql.enabled: false`, `externalDatabase.host`, `redis.enabled: false`, and `externalRedis.host`. The chart enables `prometheusRule` and `serviceMonitor` by default, so also set `prometheusRule.alertmanagerReceiverName` to a receiver defined in your Alertmanager configuration, or disable `prometheusRule.enabled` and `serviceMonitor.enabled` when Prometheus Operator CRDs are not installed. See the [Installation guide](installation.md#kubernetes-with-helm) for a complete example.

Database migrations run automatically as pre-install/pre-upgrade Helm hooks. Bootstrap and seed Jobs run as post-install hooks according to their values; review `bootstrap.*` and `seed.*` before installing in production. Verify the release with `kubectl get pods,jobs -n farm`, `helm test farm -n farm`, and `GET /api/health`.

---

## Health Check

Verify the deployment is healthy after every release:

```bash
curl -fsS https://api.yourdomain.com/api/health
```

Expected response:

```json
{
  "status": "ok",
  "info": {
    "database": { "status": "up" },
    "memory_heap": { "status": "up" },
    "memory_rss": { "status": "up" },
    "storage": { "status": "up" }
  }
}
```

Any indicator with `"status": "down"` means a dependency is unreachable. Check database connectivity and Redis availability first.

---

## First Admin User

On Kubernetes, the chart can create the first admin user through the optional post-install bootstrap Job (`bootstrap.admin.enabled=true`); see the [Helm Chart guide](../developer-guide/helm-chart.md#admin-bootstrap). Otherwise, after the first deployment there are no admin users. The first user to register gets the `user` role. Promote them to admin directly in the database:

```sql
UPDATE users
SET roles = '["admin","user"]'
WHERE username = 'your_username';
```

All subsequent role management can be done through the API or UI as described in [Managing users](user-management.md).

---

## Security Hardening

- **TLS**: Terminate TLS at your load balancer or reverse proxy (nginx, Traefik, AWS ALB). The API itself does not handle TLS directly.
- **Swagger UI**: Disabled by default in production. If you enable it (`SWAGGER_ENABLED=true`), set `SWAGGER_USER` and a strong `SWAGGER_PASSWORD` (>=16 chars) and restrict `/api/docs` at the network level if possible.
- **Secrets management**: Use your platform's secret store (AWS Secrets Manager, HashiCorp Vault, Kubernetes Secrets) instead of plain `.env` files.
- **Database**: Use a dedicated PostgreSQL user with only the permissions required (`SELECT`, `INSERT`, `UPDATE`, `DELETE` on the `farm` database -- no superuser).
- **Redis**: Enable authentication (`requirepass`) and restrict network access to the API container only.



