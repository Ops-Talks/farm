import {
  Module,
  NestModule,
  MiddlewareConsumer,
  OnApplicationBootstrap,
} from "@nestjs/common";
import {
  register as promRegister,
  openMetricsContentType,
} from "@prometheus-io/client";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { APP_GUARD, APP_INTERCEPTOR, ModuleRef } from "@nestjs/core";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { ScheduleModule } from "@nestjs/schedule";
import { ObservabilityInfraModule } from "./infra/observability/observability-infra.module.ts";
import { DataInfraModule } from "./infra/data/data-infra.module.ts";
import { SecurityInfraModule } from "./infra/security/security-infra.module.ts";
import { AppController } from "./app.controller.ts";
import { AppService } from "./app.service.ts";
import { PluginManagerModule } from "./modules/plugin-manager/plugin-manager.module.ts";
import { PluginManagerService } from "./modules/plugin-manager/plugin-manager.service.ts";
import { HealthModule } from "./common/health/health.module.ts";
import { EventsModule } from "./common/events/events.module.ts";
import { EmailModule } from "./common/email/email.module.ts";
import { configuration, validationSchema } from "./config/configuration.ts";
import { RequestLoggerMiddleware } from "./common/middleware/request-logger.middleware.ts";
import { RequestIdMiddleware } from "./common/middleware/request-id.middleware.ts";
import { CORE_FEATURE_MODULES } from "./feature-modules.ts";
import { OrganizationModule } from "./modules/organization/organization.module.ts";

import { JwtAuthGuard } from "./common/guards/jwt-auth.guard.ts";
import { OrgContextInterceptor } from "./common/interceptors/org-context.interceptor.ts";

// Switch the default Prometheus registry to OpenMetrics content type so that
// histograms with enableExemplars=true can attach OpenTelemetry exemplars.
// Guarded against @prometheus-io/client versions that may not expose setContentType.
const _promSetContentType = (
  promRegister as unknown as { setContentType?: (ct: string) => void }
).setContentType;
if (typeof _promSetContentType === "function") {
  _promSetContentType.call(promRegister, openMetricsContentType);
}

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
    // Direct import needed for OrgRequiredGuard + OrgContextInterceptor at app level.
    // Also registered via PluginManagerModule.forRoot() below for metadata discovery.
    OrganizationModule,
    SecurityInfraModule.forRoot(),
    HealthModule,
    EventsModule,
    EmailModule,
    PluginManagerModule.forRootModules(CORE_FEATURE_MODULES),
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: OrgContextInterceptor,
    },
  ],
})
export class AppModule implements NestModule, OnApplicationBootstrap {
  constructor(
    private readonly moduleRef: ModuleRef,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Scans the plugins directory on application startup and registers
   * any valid external plugin manifests found.
   */
  onApplicationBootstrap(): void {
    try {
      const pluginManagerService = this.moduleRef.get(PluginManagerService, {
        strict: false,
      });
      const pluginsDir =
        this.configService.get<string>("plugins.dir") || "./plugins";
      pluginManagerService.scanDirectory(pluginsDir);
    } catch {
      // PluginManagerService may not be available in minimal test setups
    }
  }

  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(RequestIdMiddleware, RequestLoggerMiddleware)
      .exclude("api/health{*path}")
      .forRoutes("{*path}");
  }
}
