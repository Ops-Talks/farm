# Installation

This guide describes the supported ways to install and run Farm. Choose the path that matches your environment:

| Path | Best for | What runs |
|------|----------|-----------|
| [Kubernetes with Helm](#kubernetes-with-helm) | Production and staging | API, Web, dedicated background worker, migration/bootstrap/seed hooks, and external PostgreSQL/Redis (bundled subcharts for development) |
| [Docker Compose](#docker-compose) | Local evaluation and demos | PostgreSQL, Redis, API, and Web; observability and documentation services are optional |
| [Local source](#local-development-from-source) | Development and contribution | API and Web processes on the host, with PostgreSQL and Redis in Docker |

For application configuration after installation, see the [Production Deployment Guide](production.md). For contributing to Farm, see [Development Setup](../developer-guide/setup.md) and the [Helm Chart guide](../developer-guide/helm-chart.md).

---

## Kubernetes with Helm

Farm publishes an OCI Helm chart that deploys the API, Web frontend, and a dedicated background-jobs worker. The chart also provides migration hooks, optional bootstrap/seed Jobs, Ingress, autoscaling, PodDisruptionBudgets, NetworkPolicies, and observability integration.

### Prerequisites

- Kubernetes 1.26 or newer
- Helm 3.10 or newer
- `kubectl` configured for the target cluster
- PostgreSQL 16 reachable from the cluster for production deployments
- Redis 7 reachable from the cluster for queues and real-time notifications
- A decision on secrets management (for example External Secrets Operator, Sealed Secrets, or a manually created Kubernetes Secret)

### Install the production chart

Create an operator-managed Kubernetes Secret in the target namespace. The secret must contain `JWT_SECRET` (minimum 32 characters), `CREDENTIAL_ENCRYPTION_KEY` (32 bytes encoded as 64-character hex or base64), `DATABASE_PASSWORD`, and `REDIS_PASSWORD` when Redis authentication is enabled:

```bash
kubectl create namespace farm

kubectl create secret generic farm-api -n farm \
  --from-literal=JWT_SECRET="$(openssl rand -hex 32)" \
  --from-literal=CREDENTIAL_ENCRYPTION_KEY="$(openssl rand -hex 32)" \
  --from-literal=DATABASE_PASSWORD="<postgres-password>" \
  --from-literal=REDIS_PASSWORD="<redis-password>"
```

Create an operator-maintained values file such as `farm-values.yaml` in a local directory (do not commit secrets or environment-specific overrides):

```yaml
global:
  imageRegistry: ghcr.io

api:
  existingSecret: farm-api
  env:
    NODE_ENV: production
    ALLOWED_ORIGINS: https://farm.example.com
    SWAGGER_ENABLED: "false"

web:
  env:
    NEXT_PUBLIC_API_URL: https://api.example.com/api
    NEXT_PUBLIC_WS_URL: https://api.example.com

ingress:
  enabled: true
  className: nginx
  api:
    hostname: api.example.com
  web:
    hostname: farm.example.com

prometheusRule:
  # Receiver defined in your Alertmanager configuration.
  # Use "null" only in non-production for the built-in no-op receiver.
  alertmanagerReceiverName: farm-alerts

postgresql:
  enabled: false

externalDatabase:
  host: postgres.example.internal
  port: 5432
  user: farm
  name: farm

redis:
  enabled: false

externalRedis:
  host: redis.example.internal
  port: 6379
```

The chart enables `prometheusRule` and `serviceMonitor` by default. `prometheusRule.alertmanagerReceiverName` is required while `prometheusRule.enabled=true` (validation rule `FARM-S587`). Set it to a receiver defined in your Alertmanager configuration, or set `prometheusRule.enabled: false` and `serviceMonitor.enabled: false` when Prometheus Operator CRDs are not installed.

Install the chart from the published OCI registry:

```bash
helm install farm oci://ghcr.io/ops-talks/helm-charts/farm \
  --version <VERSION> \
  --namespace farm \
  --create-namespace \
  -f farm-values.yaml
```

Replace `<VERSION>` with the desired chart version. Chart versions are published independently from application versions; see the [releases page](https://github.com/Ops-Talks/farm/releases) and [Chart.yaml](https://github.com/Ops-Talks/farm/blob/main/deploy/helm/farm/Chart.yaml).

Upgrade an existing release with the same OCI chart and values file:

```bash
helm upgrade farm oci://ghcr.io/ops-talks/helm-charts/farm \
  --version <VERSION> \
  --namespace farm \
  -f farm-values.yaml
```

### Worker and database behavior

The chart deploys a dedicated worker by default:

- `worker.enabled=true` runs BullMQ processors and cron jobs in the worker Deployment with `RUN_BACKGROUND_JOBS=true`.
- The API runs with `api.env.RUN_BACKGROUND_JOBS=false` so background jobs are not processed twice.
- To run background jobs inside the API process instead, set `worker.enabled=false` and `api.env.RUN_BACKGROUND_JOBS="true"`. The chart rejects invalid combinations during Helm rendering.
- Database migrations run automatically as a pre-install/pre-upgrade Helm hook. Bootstrap and seed Jobs run as post-install hooks according to their values (`bootstrap.*`, `seed.*`).
- Bundled PostgreSQL and Redis subcharts are disabled by default in `values.yaml`; production installations must configure external services. Set `postgresql.enabled=true` and/or `redis.enabled=true` only for development or staging environments.

### Verify the Kubernetes installation

```bash
kubectl get pods,jobs -n farm
helm test farm -n farm
curl -fsS https://api.example.com/api/health
```

All health indicators should report `up`. Swagger UI is disabled by default; if enabled in production, set `SWAGGER_ENABLED=true`, `SWAGGER_USER`, and a strong `SWAGGER_PASSWORD` (minimum 16 characters).

### Local Kubernetes development

For a local KinD cluster, build the images, load them into KinD, and install the local chart using the bundled PostgreSQL/Redis development values:

```bash
make docker-build
kind create cluster
make kind-load
make helm-install
```

To install the local chart manually with the development values:

```bash
cd deploy/helm/farm
helm dependency update
helm install farm . -f values-dev.yaml --namespace farm --create-namespace
```

Access the services with port forwarding:

```bash
kubectl port-forward -n farm svc/farm-api 3000:3000 &
kubectl port-forward -n farm svc/farm-web 3001:3001 &
```

Then open `http://localhost:3001` for the Web UI and `http://localhost:3000/api/docs` for Swagger UI. The development values enable bundled PostgreSQL/Redis and are not production-safe.

---

## Docker Compose

Docker Compose is the fastest path for local evaluation and demos. It starts PostgreSQL, Redis, the API, and the Web frontend. The observability and documentation services are optional profiles.

### Prerequisites

- Docker 24 or newer
- Docker Compose 2.20 or newer
- Make 4 or newer
- Git

### Start the Compose stack

Clone the repository and create the local environment file:

```bash
git clone https://github.com/Ops-Talks/farm.git
cd farm
cp .env.example .env
```

Generate and set the required values in `.env`:

```bash
openssl rand -hex 24   # POSTGRES_PASSWORD and DATABASE_PASSWORD (must match)
openssl rand -hex 32   # JWT_SECRET (minimum 32 characters)
openssl rand -hex 32   # CREDENTIAL_ENCRYPTION_KEY (32-byte key, 64-char hex or base64)
openssl rand -hex 24   # GRAFANA_ADMIN_PASSWORD (only when using observability)
```

Docker Compose refuses to start while `POSTGRES_PASSWORD`, `DATABASE_PASSWORD`, `JWT_SECRET`, or `CREDENTIAL_ENCRYPTION_KEY` is empty, and `POSTGRES_PASSWORD` must match `DATABASE_PASSWORD`.

Start the core stack:

```bash
make up-docker
```

This starts PostgreSQL on port `5432`, Redis on port `6379`, the API on port `3000`, and the Web UI on port `3001`.

For the complete local stack with observability and MkDocs:

```bash
make up-all
```

The full stack adds Grafana on port `3002`, Prometheus on port `9090`, Tempo on ports `3200` and `4318`, and MkDocs on port `8000`.

### Access points and cleanup

| Service | URL or port |
|---------|-------------|
| Web UI | `http://localhost:3001` |
| API | `http://localhost:3000/api` |
| Health check | `http://localhost:3000/api/health` |
| Swagger UI | `http://localhost:3000/api/docs` (disabled by default; enable `SWAGGER_ENABLED=true` with `SWAGGER_USER` and `SWAGGER_PASSWORD`) |
| PostgreSQL | `localhost:5432` |
| Redis | `localhost:6379` |
| Grafana (full stack) | `http://localhost:3002` |
| Prometheus (full stack) | `http://localhost:9090` |
| MkDocs (full stack) | `http://localhost:8000` |

Stop the stack with `make down-docker` (keeps database volumes). Use `make down-docker-clean` to also remove database volumes, or `make down-all` to stop the full stack and remove locally built images.

Sample data seeding is intended for development only. See [Development Setup](../developer-guide/setup.md#seeding-sample-data) for the seed command and sample users.

---

## Local development from source

Use this path when developing or contributing to Farm. It runs Node.js processes on the host with PostgreSQL and Redis in Docker.

### Prerequisites

- Node.js 26 or newer
- npm 11 or newer
- Docker and Docker Compose
- Git

### Setup and run

```bash
git clone https://github.com/Ops-Talks/farm.git
cd farm
npm install
cp .env.example .env
```

Set the required secrets in `.env` as described in the [Docker Compose](#docker-compose) section. For host-run processes, also set `DATABASE_HOST=localhost` and `REDIS_HOST=localhost` in `.env`: the `.env.example` defaults use the Compose service hostname `postgres` and leave `REDIS_HOST` empty. Set `POSTGRES_PASSWORD` to the same value as `DATABASE_PASSWORD` so the Compose PostgreSQL service starts.

Start the dependencies:

```bash
docker compose up -d postgres redis
```

The TypeORM CLI reads `apps/api/.env` (or variables exported in the shell), not the repository-root `.env`. Copy the root file for migration commands, then apply the schema (keep the copy in sync if you change database values):

```bash
cp .env apps/api/.env
npm run migration:run -w apps/api
```

Start the API and Web processes in separate terminals from the repository root:

```bash
npm run api:dev
npm run web:dev -- --port 3001
```

The API is available at `http://localhost:3000/api` and the Web UI at `http://localhost:3001`. For the full local check suite, run `make check` from the repository root.

---

## Verify and continue

After installing with any path, verify the deployment:

- API health: `GET /api/health`
- Web UI: the configured Web URL
- Swagger UI: `/api/docs`, disabled by default in production and protected by `SWAGGER_USER`/`SWAGGER_PASSWORD` when enabled
- Kubernetes: `helm test farm -n farm` and `kubectl get pods,jobs -n farm`

On Kubernetes, the optional bootstrap Job (`bootstrap.admin.enabled=true`) can create the first admin user; seed Jobs are for development only. See [Managing users](user-management.md) for user administration, the [Production Deployment Guide](production.md) for production hardening and manual admin promotion, and [Development Setup](../developer-guide/setup.md) for environment variables and OAuth/LDAP configuration.
