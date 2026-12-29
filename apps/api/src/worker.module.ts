import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { ScheduleModule } from "@nestjs/schedule";
import { configuration, validationSchema } from "./config/configuration.ts";
import { ObservabilityInfraModule } from "./infra/observability/observability-infra.module.ts";
import { DataInfraModule } from "./infra/data/data-infra.module.ts";
import { CircuitBreakerModule } from "./common/circuit-breaker/circuit-breaker.module.ts";
import { HttpModule } from "./common/http/http.module.ts";
import { EventsModule } from "./common/events/events.module.ts";
import { EmailModule } from "./common/email/email.module.ts";
import { OrganizationModule } from "./modules/organization/organization.module.ts";
import { PluginManagerModule } from "./modules/plugin-manager/plugin-manager.module.ts";
import { WORKER_FEATURE_MODULES } from "./feature-modules.ts";

/**
 * Standalone Nest application context for background jobs.
 *
 * Registers the same configuration, data infrastructure and domain modules as
 * the API, but runs without an HTTP listener. Processors and cron schedulers
 * are included only when background jobs are enabled (default true for the
 * worker process).
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validationSchema,
    }),
    EventEmitterModule.forRoot({
      wildcard: false,
      delimiter: ".",
      newListener: false,
      removeListener: false,
      maxListeners: 20,
      verboseMemoryLeak: false,
      ignoreErrors: false,
    }),
    ScheduleModule.forRoot(),
    ObservabilityInfraModule,
    DataInfraModule.forRoot(),
    CircuitBreakerModule,
    HttpModule,
    OrganizationModule,
    EventsModule,
    EmailModule,
    PluginManagerModule.forRootModules(WORKER_FEATURE_MODULES),
  ],
})
export class WorkerModule {}
