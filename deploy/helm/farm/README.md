# Farm Helm Chart

Deploy Farm (API, Web, and dedicated background worker) on Kubernetes using Helm. See the [Installation guide](../../../docs/user-guide/installation.md) for the canonical installation paths and production values example.

## OCI Chart Distribution

Farm publishes its Helm chart as an OCI artifact to GitHub Container Registry
on every merge to `main` that bumps the chart `version:` field.

### Quick Start

Create an operator-maintained values file (for example `farm-values.yaml`) with your secrets reference, ingress, and external database/Redis settings. For production, complete the secret and values setup in [Quick Start - Production](#quick-start--production) first. Then install:

```bash
helm install farm oci://ghcr.io/ops-talks/helm-charts/farm \
  --version <VERSION> \
  --namespace farm \
  --create-namespace \
  -f farm-values.yaml
```

To upgrade an existing release, use `helm upgrade` with the same arguments. The values file is operator-maintained and must not be committed to the repository.

Replace `<VERSION>` with the desired chart version (e.g. `0.28.0`). Chart
`version` follows SemVer independently from the application `appVersion`; see
the [releases page](https://github.com/Ops-Talks/farm/releases) for the
application release history and `Chart.yaml` for the current chart version.

### Chart Signing

Every published chart is signed with
[cosign](https://github.com/sigstore/cosign) using Sigstore keyless signing
(Fulcio short-lived certificates + Rekor transparency log). Verify a chart
before installing:

```bash
cosign verify \
  ghcr.io/ops-talks/helm-charts/farm:<VERSION> \
  --certificate-identity-regexp="https://github.com/Ops-Talks/farm/.github/workflows/helm-publish.yml@refs/heads/main" \
  --certificate-oidc-issuer="https://token.actions.githubusercontent.com"
```

### Package Visibility

After the first OCI push, the GHCR package must be set to **public** in the
[Package Settings](https://github.com/orgs/Ops-Talks/packages) to allow
unauthenticated `helm pull` and `helm install`. This is a one-time manual step
per chart package.

---

## Image Provenance and Signing

Farm publishes signed, multi-arch container images to GitHub Container Registry
on every release:

| Image | Registry reference | Architectures |
|-------|--------------------|---------------|
| API   | `ghcr.io/ops-talks/farm-api` | `linux/amd64`, `linux/arm64` |
| Web   | `ghcr.io/ops-talks/farm-web` | `linux/amd64`, `linux/arm64` |

### Verify Container Image Signatures

Each published manifest is signed with [cosign](https://github.com/sigstore/cosign)
using **Sigstore keyless** signing (Fulcio short-lived certificates + Rekor
transparency log). There is no public key to distribute or rotate — verification
is performed against the Sigstore public good trust root using the GitHub
Actions OIDC identity that produced the signature.

In addition, every release build attaches:

- An **SLSA v1.0 provenance attestation** (`provenance: mode=max`) describing
  the build invocation, source revision, and builder identity, per platform.
- An **SPDX SBOM attestation** (`sbom: true`) listing every package in the
  final image, per platform.
- A stand-alone **SPDX SBOM file** uploaded as an asset on the GitHub Release
  (`farm-api-sbom.spdx.json`, `farm-web-sbom.spdx.json`) for consumers without
  cosign/oras tooling.

To verify a container image signature:

```bash
COSIGN_EXPERIMENTAL=1 cosign verify \
  --certificate-identity-regexp "^https://github.com/Ops-Talks/farm/" \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  ghcr.io/ops-talks/farm-api:<TAG>
```

Replace `<TAG>` with the semver version you are deploying (for example `1.2.3`).
The same command works for `farm-web` — swap the image name. A successful
verification prints the signature certificate subject and Rekor transparency log
index, and exits 0. Any tampering or signature produced by a different identity
exits non-zero.

To verify the SBOM attestation:

```bash
COSIGN_EXPERIMENTAL=1 cosign verify-attestation \
  --type spdxjson \
  --certificate-identity-regexp "^https://github.com/Ops-Talks/farm/" \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  ghcr.io/ops-talks/farm-api:<TAG>
```

To verify the SLSA provenance attestation, swap `--type spdxjson` for
`--type slsaprovenance1`.

### Trust root

Farm relies on the [Sigstore public good](https://docs.sigstore.dev/system_config/public_deployment/)
instance:

- **Certificate authority**: Fulcio (`https://fulcio.sigstore.dev`)
- **Transparency log**: Rekor (`https://rekor.sigstore.dev`)
- **OIDC issuer**: `https://token.actions.githubusercontent.com`

No long-lived signing key is held by the Farm project; signatures are bound to
the immutable GitHub Actions workflow run that produced them. This means
rotating "the key" is a no-op — every signature is already short-lived and
publicly audited via Rekor.

## Prerequisites

- Helm 3.10+
- Kubernetes 1.26+
- (Optional) Bitnami Helm repository for bundled PostgreSQL/Redis
- (Optional) Prometheus Operator for ServiceMonitor/PrometheusRule
- (Optional) Grafana with dashboard sidecar (label `grafana_dashboard: "1"`)

## Quick Start — Development

Install with bundled PostgreSQL and Redis (not production-safe):

```bash
cd deploy/helm/farm
helm dependency update
helm install farm . -f values-dev.yaml --namespace farm --create-namespace
```

Access the services:

```bash
kubectl port-forward svc/farm-api 3000:3000 -n farm &
kubectl port-forward svc/farm-web 3001:3001 -n farm &
```

Then open [http://localhost:3001](http://localhost:3001) for the web UI and
[http://localhost:3000/api/docs](http://localhost:3000/api/docs) for the API docs.

## Quick Start — Production

1. Create the namespace and application secret. The secret must include the
   JWT signing key, the dedicated credential encryption key, and the external
   database/Redis passwords:

```bash
kubectl create namespace farm

kubectl create secret generic farm-api -n farm \
  --from-literal=JWT_SECRET="<min 32 chars>" \
  --from-literal=CREDENTIAL_ENCRYPTION_KEY="<64-char hex or base64 32-byte key>" \
  --from-literal=DATABASE_PASSWORD="<password>" \
  --from-literal=REDIS_PASSWORD="<password>"
```

2. Create an operator-maintained values file, for example `farm-values.yaml`.
   Start from `values.yaml` as a reference and set at least:

```yaml
global:
  imageRegistry: ghcr.io

api:
  existingSecret: farm-api
  env:
    NODE_ENV: production

web:
  env:
    NEXT_PUBLIC_API_URL: https://api.example.com/api
    NEXT_PUBLIC_WS_URL: https://api.example.com

prometheusRule:
  # Receiver defined in your Alertmanager configuration.
  # Use "null" only in non-production for the built-in no-op receiver.
  alertmanagerReceiverName: farm-alerts

postgresql:
  enabled: false
externalDatabase:
  host: postgres.example.internal

redis:
  enabled: false
externalRedis:
  host: redis.example.internal
```

The chart enables `prometheusRule` and `serviceMonitor` by default.
`prometheusRule.alertmanagerReceiverName` is required while
`prometheusRule.enabled=true` (validation rule `FARM-S587`). Set it to a receiver
defined in your Alertmanager configuration, or set `prometheusRule.enabled: false`
and `serviceMonitor.enabled: false` when Prometheus Operator CRDs are not
installed.

3. Install the published chart:

```bash
helm install farm oci://ghcr.io/ops-talks/helm-charts/farm \
  --version <VERSION> \
  --namespace farm \
  --create-namespace \
  -f farm-values.yaml
```

To install from a local checkout instead, run `helm dependency update` from
`deploy/helm/farm` and install `.` with the same values file.

4. Upgrade after a new release:

```bash
helm upgrade farm oci://ghcr.io/ops-talks/helm-charts/farm \
  --version <VERSION> \
  --namespace farm \
  -f farm-values.yaml
```

## Database Migrations

Migrations run automatically as a Kubernetes Job before every install and
upgrade (Helm hook `pre-install,pre-upgrade`). The Job uses the API image and
runs `npm run migration:run -w apps/api`. It is deleted on success.

Disable with:

```yaml
migration:
  enabled: false
```

## Secrets Management

The recommended production pattern uses `existingSecret`:

```yaml
api:
  existingSecret: farm-api
```

When `existingSecret` is set the chart does not create a Secret object. The
named secret is mounted directly in the Deployment and the migration Job via
`envFrom`. Use External Secrets Operator, Sealed Secrets, or Vault Agent to
populate the secret.

Required keys in the external secret:

| Key | Description |
|-----|-------------|
| `JWT_SECRET` | HS256 signing key, min 32 chars |
| `CREDENTIAL_ENCRYPTION_KEY` | 32-byte credential encryption key (64-char hex or base64) |
| `DATABASE_PASSWORD` | PostgreSQL password |
| `REDIS_PASSWORD` | Redis password (if auth enabled) |

Optional keys:

`CREDENTIAL_ENCRYPTION_KEYS`, `CREDENTIAL_ENCRYPTION_ACTIVE_VERSION`,
`CREDENTIAL_LEGACY_JWT_SECRET`, `SMTP_PASS`, `GITHUB_CLIENT_SECRET`,
`GOOGLE_CLIENT_SECRET`, `KEYCLOAK_CLIENT_SECRET`, `LDAP_BIND_PASSWORD`,
`IAC_INGEST_TOKEN`

`SWAGGER_PASSWORD` is required (minimum 16 characters) when
`api.env.SWAGGER_ENABLED` is `"true"` in production; the chart also requires
`api.env.SWAGGER_USER` to be set in that case. Swagger is disabled by default.
`api.secrets.JWT_SECRET` has no default and must be at least 32 characters (or
provided via `api.existingSecret`); Helm rendering fails otherwise.
`api.secrets.CREDENTIAL_ENCRYPTION_KEY` also has no default and must be a
32-byte key encoded as 64-character hex or base64 (or provided via
`api.existingSecret`); Helm rendering fails when it is missing or invalid.
Wildcard `"*"` is rejected in `api.env.ALLOWED_ORIGINS`.

## Background Worker

By default the chart deploys a dedicated worker Deployment (`worker.enabled:
true`) that runs all BullMQ processors and cron schedules, while the API runs
with `RUN_BACKGROUND_JOBS="false"`. Both deployments share the same API
ConfigMap and Secret (`api.existingSecret` or the chart-managed `<release>-api`
Secret), so database, Redis, observability and integration settings apply to
both.

To run background jobs inside the API process instead (for example in a
single-replica development install):

```yaml
worker:
  enabled: false
api:
  env:
    RUN_BACKGROUND_JOBS: "true"
```

The chart validates that exactly one of these modes is active: when
`worker.enabled=true`, `api.env.RUN_BACKGROUND_JOBS` must not be `"true"`; when
`worker.enabled=false`, `api.env.RUN_BACKGROUND_JOBS` must be `"true"`.

Multiple worker or API replicas coordinate cron executions with a Redis
distributed lock (`SET NX PX` key per cron job, renewed while the job runs), so
a scheduled job runs on only one replica per tick even for long-running jobs.
Both single-host Redis and Redis Sentinel (`REDIS_SENTINEL_HOSTS`) are
supported. When Redis is not configured (local development or tests) the lock
is a no-op.

Kubernetes periodic job intervals are configurable through `api.env` (shared
with the worker):

| Variable | Default | Description |
|----------|---------|-------------|
| `KUBERNETES_ANNOTATION_SYNC_CRON` | `*/5 * * * *` | Annotation-based catalog sync |
| `KUBERNETES_ROLLOUT_POLL_CRON` | `*/60 * * * * *` | Argo Rollouts status polling |
| `KUBERNETES_FLUX_POLL_CRON` | `*/5 * * * *` | Flux reconciliation failure polling |

## Observability Integration

Farm exposes Prometheus metrics at `/api/metrics`. The chart ships optional
Kubernetes-native resources for observability integration. Each integration is
an independent feature flag (disabled by default). Activate only the components
present in your cluster.

### ServiceMonitor (Prometheus Operator)

```yaml
serviceMonitor:
  enabled: true
  additionalLabels:
    release: kube-prometheus-stack   # must match your Prometheus selector
```

### PrometheusRule

Alert rules and recording rules for Farm API:

```yaml
prometheusRule:
  enabled: true
  additionalLabels:
    release: kube-prometheus-stack
```

### Grafana Dashboards

Six dashboard ConfigMaps with the `grafana_dashboard: "1"` label for
automatic sidecar import. Available dashboards: `farm-api`, `farm-infra`,
`farm-logs`, `farm-rum`, `farm-slo`, `farm-traces`.

```yaml
grafanaDashboards:
  enabled: true
  folder: Farm   # Grafana folder name
```

### OpenTelemetry Tracing

Requires Grafana Alloy or any OTLP collector:

```yaml
tracing:
  enabled: true
  endpoint: http://alloy.monitoring.svc.cluster.local:4318/v1/traces
  serviceName: farm-api
```

### Pyroscope Continuous Profiling

Requires Grafana Pyroscope or Grafana Cloud Profiles:

```yaml
pyroscope:
  enabled: true
  url: http://pyroscope.monitoring.svc.cluster.local:4040
```

When enabled, the chart automatically adds Pyroscope auto-discovery annotations
to the API pod for CPU and memory profiling.

### Grafana Faro Real User Monitoring

Requires Grafana Alloy with `faro.receiver` or Grafana Cloud Frontend Observability:

```yaml
faro:
  enabled: true
  url: http://alloy.monitoring.svc.cluster.local:12347/collect
```

`NEXT_PUBLIC_FARO_URL` is injected into the web pod ConfigMap and picked up by
the `@grafana/faro-web-sdk` integration in the Next.js frontend.

### Observability Parameters

| Parameter | Description | Default |
|-----------|-------------|---------|
| `tracing.enabled` | Enable OTLP trace export from the API | `false` |
| `tracing.endpoint` | OTLP HTTP collector endpoint | `""` |
| `tracing.serviceName` | Service name reported in traces | `farm-api` |
| `pyroscope.enabled` | Enable continuous profiling; also adds pod auto-discovery annotations | `false` |
| `pyroscope.url` | Pyroscope server address | `""` |
| `faro.enabled` | Enable Faro RUM; injects `NEXT_PUBLIC_FARO_URL` into the web pod | `false` |
| `faro.url` | Faro collector URL | `""` |
| `serviceMonitor.enabled` | Create ServiceMonitor for Prometheus Operator | `true` |
| `prometheusRule.enabled` | Create PrometheusRule | `true` |
| `grafanaDashboards.enabled` | Create Grafana dashboards | `false` |

## Parameters

### Global

| Parameter | Description | Default |
|-----------|-------------|---------|
| `global.imageRegistry` | Global image registry prefix | `""` |
| `global.imagePullSecrets` | Global pull secret names | `[]` |
| `nameOverride` | Override chart name | `""` |
| `fullnameOverride` | Override release-scoped name | `""` |

### API

| Parameter | Description | Default |
|-----------|-------------|---------|
| `api.replicaCount` | Desired pod replicas | `2` |
| `api.image.repository` | Image repository | `ops-talks/farm-api` |
| `api.image.tag` | Image tag (defaults to Chart.AppVersion) | `""` |
| `api.image.pullPolicy` | Image pull policy | `IfNotPresent` |
| `api.existingSecret` | External secret name (skips Secret creation) | `""` |
| `api.env.*` | Non-sensitive environment variables | see values.yaml |
| `api.env.THROTTLE_TTL` | Throttle window in milliseconds | `"60000"` |
| `api.env.THROTTLE_LIMIT` | Maximum requests per throttle window | `"10"` |
| `api.env.LOG_LEVEL` | Application log level | `"info"` |
| `api.env.DATABASE_POOL_SIZE` | TypeORM connection pool size | `"10"` |
| `api.env.ALLOWED_ORIGINS` | Comma-separated explicit http(s) origins; empty disables CORS, wildcard rejected in production | `""` |
| `api.env.SWAGGER_ENABLED` | Mount Swagger UI at `/api/docs` | `"false"` |
| `api.env.SWAGGER_USER` | HTTP Basic Auth user for `/api/docs` (required when Swagger enabled in production) | `""` |
| `api.env.RUN_BACKGROUND_JOBS` | Run BullMQ processors and cron jobs in the API process; must be `"false"` when the worker is enabled | `"false"` |
| `api.env.KUBERNETES_ANNOTATION_SYNC_CRON` | Kubernetes annotation sync cron expression | `"*/5 * * * *"` |
| `api.env.KUBERNETES_ROLLOUT_POLL_CRON` | Argo Rollouts polling cron expression | `"*/60 * * * * *"` |
| `api.env.KUBERNETES_FLUX_POLL_CRON` | Flux reconciliation polling cron expression | `"*/5 * * * *"` |
| `api.secrets.*` | Sensitive env vars (only used if no existingSecret) | `""` |
| `api.secrets.JWT_SECRET` | JWT signing secret; required, minimum 32 characters | *(none)* |
| `api.secrets.CREDENTIAL_ENCRYPTION_KEY` | 32-byte credential encryption key (64-char hex or base64); required when `api.existingSecret` is unset | *(none)* |
| `api.secrets.CREDENTIAL_ENCRYPTION_KEYS` | Optional comma-separated `version:key` map for previous/rotating keys | *(none)* |
| `api.secrets.CREDENTIAL_ENCRYPTION_ACTIVE_VERSION` | Optional active key version (positive integer) | `"1"` |
| `api.secrets.CREDENTIAL_LEGACY_JWT_SECRET` | Optional legacy JWT secret for decrypting old unprefixed payloads during migration | *(none)* |
| `api.secrets.SWAGGER_PASSWORD` | Swagger Basic Auth password; required (>=16 chars) when Swagger enabled in production | *(none)* |
| `api.resources` | CPU/memory requests and limits | see values.yaml |
| `api.startupProbe` | Startup probe (httpGet /api/health, failureThreshold 20, periodSeconds 5) | see values.yaml |
| `api.autoscaling.enabled` | Enable HPA | `false` |
| `api.autoscaling.behavior` | HPA scale behavior (scale-down 300s / scale-up 60s) | see values.yaml |
| `api.podDisruptionBudget.enabled` | Enable PDB (only meaningful with replicaCount >= 2) | `true` |
| `api.topologySpreadConstraints` | Pod topology spread constraints (e.g. zone distribution) | `[]` |
| `api.networkPolicy.enabled` | Enable NetworkPolicy for the API pod | `false` |

### Worker

| Parameter | Description | Default |
|-----------|-------------|---------|
| `worker.enabled` | Deploy the dedicated background-jobs worker | `true` |
| `worker.replicaCount` | Desired worker pod replicas | `1` |
| `worker.image.registry` | Worker image registry (empty inherits `api.image.registry` / `global.imageRegistry`) | `""` |
| `worker.image.repository` | Worker image repository (empty inherits `api.image.repository`) | `""` |
| `worker.image.tag` | Worker image tag (empty inherits `api.image.tag` / Chart.AppVersion) | `""` |
| `worker.image.pullPolicy` | Worker image pull policy | `IfNotPresent` |
| `worker.imagePullSecrets` | Worker-specific image pull secrets (merged with global) | `[]` |
| `worker.serviceAccount.create` | Create a dedicated worker ServiceAccount | `true` |
| `worker.serviceAccount.annotations` | Worker ServiceAccount annotations | `{}` |
| `worker.serviceAccount.name` | Override the generated worker ServiceAccount name | `""` |
| `worker.podAnnotations` | Annotations on the worker pod template | `{}` |
| `worker.podLabels` | Labels on the worker pod template | `{}` |
| `worker.podSecurityContext` | Pod-level security context for the worker | `{fsGroup: 1001}` |
| `worker.containerSecurityContext` | Container-level security context for the worker | see values.yaml |
| `worker.resources` | Worker CPU/memory requests and limits | see values.yaml |
| `worker.extraEnv` | Extra environment variables for the worker container | `[]` |
| `worker.extraVolumes` | Extra volumes for the worker pod | see values.yaml |
| `worker.extraVolumeMounts` | Extra volume mounts for the worker container | see values.yaml |
| `worker.autoscaling.enabled` | Enable HPA for the worker | `false` |
| `worker.autoscaling.minReplicas` | Worker HPA minimum replicas | `1` |
| `worker.autoscaling.maxReplicas` | Worker HPA maximum replicas | `3` |
| `worker.autoscaling.targetCPUUtilizationPercentage` | Worker HPA CPU target utilization | `70` |
| `worker.autoscaling.behavior` | Worker HPA scale behavior (scale-down 300s / scale-up 60s) | see values.yaml |
| `worker.podDisruptionBudget.enabled` | Enable PDB (only meaningful with replicaCount >= 2) | `true` |
| `worker.podDisruptionBudget.minAvailable` | Minimum available worker pods | `1` |
| `worker.nodeSelector` | Node selector for the worker pod | `{}` |
| `worker.affinity` | Affinity rules for the worker pod | `{}` |
| `worker.tolerations` | Tolerations for the worker pod | `[]` |
| `worker.topologySpreadConstraints` | Topology spread constraints for the worker pod | `[]` |
| `worker.networkPolicy.enabled` | Enable egress-only NetworkPolicy for the worker pod | `false` |
| `worker.networkPolicy.externalDatabaseEgress` | Worker DB egress peers when using external DB without `egressIpBlock` | `[]` |
| `worker.networkPolicy.externalRedisEgress` | Worker Redis egress peers when using external Redis without `egressIpBlock` | `[]` |
| `worker.networkPolicy.additionalEgressRules` | Additional worker NetworkPolicy egress rules | `[]` |

### Web

| Parameter | Description | Default |
|-----------|-------------|---------|
| `web.replicaCount` | Desired pod replicas | `2` |
| `web.image.repository` | Image repository | `ops-talks/farm-web` |
| `web.env.NEXT_PUBLIC_API_URL` | Public API base URL | `""` |
| `web.env.NEXT_PUBLIC_WS_URL` | WebSocket URL for the browser | `""` |
| `web.env.API_INTERNAL_URL` | Internal API URL (auto-resolved if empty) | `""` |
| `web.startupProbe` | Startup probe (httpGet /api/health port 3001, failureThreshold 20, periodSeconds 5) | see values.yaml |
| `web.autoscaling.behavior` | HPA scale behavior (scale-down 300s / scale-up 60s) | see values.yaml |
| `web.topologySpreadConstraints` | Pod topology spread constraints (e.g. zone distribution) | `[]` |
| `web.networkPolicy.enabled` | Enable NetworkPolicy for the web pod | `false` |

### Migration Job

| Parameter | Description | Default |
|-----------|-------------|---------|
| `migration.enabled` | Run migration Job as pre-install/pre-upgrade hook | `true` |
| `migration.activeDeadlineSeconds` | Maximum Job duration before termination | `480` |
| `migration.backoffLimit` | Job retry limit before failure | `3` |

### PrometheusRule

| Parameter | Description | Default |
|-----------|-------------|---------|
| `prometheusRule.enabled` | Create PrometheusRule | `true` |
| `prometheusRule.runbookBaseUrl` | Base URL for alert runbooks (appended with #alert-name-slug) | GitHub README anchor |

### External Database

| Parameter | Description | Default |
|-----------|-------------|---------|
| `externalDatabase.host` | PostgreSQL host | `""` |
| `externalDatabase.port` | PostgreSQL port | `5432` |
| `externalDatabase.user` | PostgreSQL user | `postgres` |
| `externalDatabase.name` | PostgreSQL database name | `farm` |
| `externalDatabase.password` | Password (prefer existingSecret) | `""` |

### Redis

| Parameter | Description | Default |
|-----------|-------------|---------|
| `externalRedis.host` | Redis host | `""` |
| `externalRedis.port` | Redis port | `6379` |
| `externalRedis.password` | Redis password | `""` |

### Bundled PostgreSQL (Bitnami)

| Parameter | Description | Default |
|-----------|-------------|---------|
| `postgresql.enabled` | Deploy bundled PostgreSQL | `false` |
| `postgresql.auth.username` | Database user | `postgres` |
| `postgresql.auth.password` | Database password | `""` |
| `postgresql.auth.database` | Database name | `farm` |

### Bundled Redis (Bitnami)

| Parameter | Description | Default |
|-----------|-------------|---------|
| `redis.enabled` | Deploy bundled Redis | `false` |
| `redis.auth.enabled` | Enable Redis auth | `false` |

## Upgrade Notes

### Upgrading from < 0.26.0 - production values reference removed

The previously bundled production values reference file has been removed.
Create your own operator-maintained production override file using the
following recommended settings as a starting point:

```yaml
api:
  replicaCount: 2
  existingSecret: farm-api   # K8s secret with JWT_SECRET, DATABASE_PASSWORD, etc.
  env:
    NODE_ENV: production
    DATABASE_SYNC: "false"
    THROTTLE_TTL: "60000"
    THROTTLE_LIMIT: "100"
    DATABASE_POOL_SIZE: "10"
    LOG_LEVEL: "info"
  autoscaling:
    enabled: true
    minReplicas: 2
    maxReplicas: 10
    targetCPUUtilizationPercentage: 70
  podDisruptionBudget:
    enabled: true
    minAvailable: 1
  topologySpreadConstraints:
    - maxSkew: 1
      topologyKey: topology.kubernetes.io/zone
      whenUnsatisfiable: DoNotSchedule
      labelSelector:
        matchLabels:
          app.kubernetes.io/component: api

web:
  replicaCount: 2
  autoscaling:
    enabled: true
    minReplicas: 2
    maxReplicas: 6
    targetCPUUtilizationPercentage: 70
  podDisruptionBudget:
    enabled: true
    minAvailable: 1

ingress:
  enabled: true
  className: nginx
  annotations:
    cert-manager.io/cluster-issuer: letsencrypt-prod
    nginx.ingress.kubernetes.io/proxy-read-timeout: "3600"
    nginx.ingress.kubernetes.io/proxy-send-timeout: "3600"
  api:
    hostname: api.example.com
  web:
    hostname: app.example.com

externalDatabase:
  host: "<postgres-host>"
  existingSecret: farm-api

externalRedis:
  host: "<redis-host>"
  existingSecret: farm-api
```

### Upgrading from < 0.26.0 — Observability keys moved

The flat `api.observability.*` keys have been lifted into independent top-level
feature-flag blocks. Update your override values as follows:

| Old key (< 0.26.0) | New key (≥ 0.26.0) |
|--------------------------------------------|------------------------------------------|
| `api.observability.otelEnabled: true` | `tracing.enabled: true` |
| `api.observability.otelExporterEndpoint` | `tracing.endpoint` |
| `api.observability.otelServiceName` | `tracing.serviceName` |
| `api.observability.pyroscopeEnabled: true` | `pyroscope.enabled: true` |
| `api.observability.pyroscopeServerAddress` | `pyroscope.url` |

The schema's `additionalProperties: false` constraint will reject override
files that still set the legacy keys, so update them before running
`helm upgrade`.

### Upgrading from < 0.26.0 — Ingress templates split

`templates/ingress.yaml` has been replaced by two independent templates:
`templates/ingress-api.yaml` and `templates/ingress-web.yaml`. The values
structure is unchanged (`ingress.api.*` / `ingress.web.*` / `ingress.annotations`),
so existing override files require no modification. Operators who were using the
`ingress.annotations` block for WebSocket support should ensure they have the
following annotations set (nginx example):

```yaml
ingress:
  annotations:
    nginx.ingress.kubernetes.io/proxy-read-timeout: "3600"
    nginx.ingress.kubernetes.io/proxy-send-timeout: "3600"
```

- Migrations run automatically on every `helm upgrade`. If you want to skip
  migrations for a specific upgrade, set `--set migration.enabled=false`.
- The `checksum/config` and `checksum/secret` pod annotations force a rolling
  restart whenever ConfigMap or Secret content changes.
- PDB `minAvailable: 1` is only meaningful with 2+ replicas. Enable PDB only
  when `replicaCount >= 2`.
