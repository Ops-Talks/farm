# Background Job Processing

Farm uses [BullMQ](https://docs.bullmq.io/) with Redis for asynchronous background job processing. The API process enqueues jobs, while a dedicated worker process consumes them and runs scheduled jobs by default.

## Available Queues

| Queue Name | Registered In | Processor | Purpose |
|---|---|---|---|
| `catalog-discovery` | `QueuesModule` | `CatalogDiscoveryProcessor` | Async YAML catalog ingestion from git repositories |
| `notifications` | `QueuesModule` | `NotificationProcessor` | Email and webhook notification delivery |
| `pipeline-execution` | `QueuesModule` | `PipelineProcessor` | Multi-stage pipeline job execution with WebSocket streaming |
| `compliance-audit` | `QueuesModule` | `ComplianceAuditProcessor` | Tag policy compliance scan for catalog components |
| `keycloak-sync` | `QueuesModule` | `KeycloakSyncProcessor` | Keycloak group-to-team membership synchronization |
| `docs-build` | `QueuesModule` | `DocsBuildProcessor` | Asynchronous documentation build jobs |
| `container-image-sync` | `CatalogModule` | `ContainerImageSyncProcessor` | Container image metadata synchronization |
| `cost-sync` | `FinopsModule` | `ActualCostSyncProcessor` | OpenCost cost data sync, triggered by `COST_SYNC_CRON` schedule |
| `vulnerability-sync` | `RegistryModule` | `VulnerabilitySyncProcessor` | Container image vulnerability scan (runs every 15 minutes) |

## Worker Process

Background processing is split from the HTTP API:

- `apps/api/src/worker.ts` bootstraps a NestJS application context (`NestFactory.createApplicationContext`) with no HTTP listener.
- `apps/api/src/worker.module.ts` loads configuration, data infrastructure, and the domain modules that own processors and cron schedulers.
- `apps/api/src/feature-modules.ts` defines the shared feature-module lists used by the API and worker modules.
- `RUN_BACKGROUND_JOBS` controls background processing: `true` registers BullMQ processors and cron schedules; `false` omits them. The default is `true` for local development, tests, and the worker.
- The Helm chart deploys a dedicated `worker` Deployment with `RUN_BACKGROUND_JOBS=true` and sets `api.env.RUN_BACKGROUND_JOBS=false` on the API by default. Set `worker.enabled=false` and `api.env.RUN_BACKGROUND_JOBS=true` to run background jobs inside the API process instead.

## How It Works

When a user calls `POST /api/v1/catalog/locations` to discover components from a git repository, the request is enqueued as a BullMQ job rather than processed synchronously. The `CatalogDiscoveryProcessor` picks up the job in the worker process, clones the repository, finds `catalog-info.yaml` files, and registers them.

```mermaid
flowchart LR
    Client["HTTP Client"] -->|"POST /api/v1/catalog/locations"| API

    subgraph Farm API
        API["CatalogController"] -->|enqueue| Redis{Redis Available?}
        Redis -->|Yes| Queue["BullMQ Queue<br/>(catalog-discovery)"]
        Redis -->|No| Sync["Synchronous Processing<br/>(fallback)"]
    end

    subgraph Worker Process
        Queue --> Processor["CatalogDiscoveryProcessor"]
    end

    Processor --> Result["Return Result"]
    Sync --> Result
    Result --> Client

    style Queue fill:#fff3e0
    style Sync fill:#e8f5e9
```

If Redis is unavailable, the system falls back to synchronous processing automatically.

```mermaid
flowchart TD
    subgraph "QueuesModule"
        Q1["catalog-discovery"] --> P1["CatalogDiscoveryProcessor"]
        Q2["notifications"] --> P2["NotificationProcessor"]
        Q3["pipeline-execution"] --> P3["PipelineProcessor"]
        Q4["compliance-audit"] --> P4["ComplianceAuditProcessor"]
        Q5["keycloak-sync"] --> P5["KeycloakSyncProcessor"]
        Q6["docs-build"] --> P6["DocsBuildProcessor"]
    end

    subgraph "CatalogModule"
        Q7["container-image-sync"] --> P7["ContainerImageSyncProcessor"]
    end

    subgraph "FinopsModule"
        Q8["cost-sync"] --> P8["ActualCostSyncProcessor"]
    end

    subgraph "RegistryModule"
        Q9["vulnerability-sync"] --> P9["VulnerabilitySyncProcessor"]
    end
```

## Scheduled Jobs and Distributed Lock

Cron methods use the `@BackgroundCron` decorator from `apps/api/src/common/background-jobs/background-cron.decorator.ts`. It:

1. No-ops when `RUN_BACKGROUND_JOBS=false`.
2. Runs directly when Redis is not configured or `NODE_ENV=test`.
3. Acquires a Redis lock (`SET key token PX ttl NX`) per job name when Redis is configured; only one replica runs each tick.
4. Renews the lock while the task runs and releases it with a compare-and-delete Lua script.

Both standalone Redis (`REDIS_HOST`/`REDIS_PORT`) and Sentinel (`REDIS_SENTINEL_HOSTS`/`REDIS_SENTINEL_NAME`) are supported. If Redis is configured but unavailable, the tick is skipped (fail closed) to avoid duplicate execution.

## Configuration

BullMQ connects to the same Redis instance used for caching. Configuration is via environment variables:

| Variable | Default | Description |
|---|---|---|
| `REDIS_HOST` | `localhost` | Redis server hostname |
| `REDIS_PORT` | `6379` | Redis server port |
| `REDIS_SENTINEL_HOSTS` | *(empty)* | Comma-separated Sentinel hosts (`host:port`) |
| `REDIS_SENTINEL_NAME` | `mymaster` | Redis Sentinel master name |
| `RUN_BACKGROUND_JOBS` | `true` | Register BullMQ processors and cron schedules in the current process |

In **test mode** (`NODE_ENV=test`), BullMQ queue and processor registration is skipped to avoid Redis connections during tests. `QueuesModule.register()` still provides the queue controller and helper services, but no BullMQ queues or workers are attached.

## Bull Board Dashboard

Farm includes [Bull Board](https://github.com/felixmosh/bull-board), a web-based UI for monitoring and managing BullMQ queues.

**URL:** `http://localhost:3000/api/admin/queues`

The dashboard allows you to:

- View pending, active, completed, and failed jobs
- Inspect job data and error stack traces
- Retry or remove failed jobs
- Monitor queue throughput in real time

## Adding a New Queue

1. Add the queue name to `QUEUE_NAMES` in `apps/api/src/common/queues/queue-names.ts`:

```typescript
export const QUEUE_NAMES = {
  // ... existing queues
  MY_QUEUE: "my-queue",
} as const;
```

2. Define the job data interface and processor in your feature module:

```typescript
import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Job } from "bullmq";
import { QUEUE_NAMES } from "../../common/queues/queue-names";

export interface MyJobData {
  someField: string;
}

@Processor(QUEUE_NAMES.MY_QUEUE)
export class MyProcessor extends WorkerHost {
  async process(job: Job<MyJobData>): Promise<void> {
    // Process the job
  }
}
```

3. Register the queue in the owning module with `BullModule.registerQueue({ name: QUEUE_NAMES.MY_QUEUE })` (or in `QueuesModule` if the queue is shared across modules).
4. Register the processor with `backgroundJobProviders([MyProcessor])` in the module's providers so API pods with `RUN_BACKGROUND_JOBS=false` omit it and worker pods register it. Add the module to `WORKER_FEATURE_MODULES` in `apps/api/src/feature-modules.ts` if it is not already there, and add the queue to Bull Board if it should appear in the dashboard.
5. Inject the queue in your service:

```typescript
constructor(
  @Optional() @InjectQueue(QUEUE_NAMES.MY_QUEUE) private readonly myQueue?: Queue,
) {}

async enqueueWork(data: MyJobData): Promise<void> {
  await this.myQueue?.add("job-name", data);
}
```

## Architecture

```mermaid
flowchart LR
    HTTP["HTTP Request"] --> Controller["Controller"]
    Controller -->|Queue.add| Q[("Redis<br/>(BullMQ broker)")]
    Q --> P["Processor.process(job)"]
    P --> S["Service Logic"]
```

The queue acts as a buffer between the HTTP layer and the processing logic. This provides:

- **Non-blocking responses**: The API returns immediately with a job ID
- **Retry logic**: Failed jobs can be retried automatically
- **Concurrency control**: Limit how many jobs run in parallel
- **Visibility**: Bull Board shows job status and errors
