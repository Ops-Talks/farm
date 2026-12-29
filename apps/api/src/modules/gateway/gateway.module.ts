import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { ConfigService } from "@nestjs/config";
import { HttpService } from "@nestjs/axios";
import { GatewayRoute } from "./entities/gateway-route.entity.ts";
import { ApiHealthCheck } from "./entities/api-health-check.entity.ts";
import { GatewayService } from "./gateway.service.ts";
import { GatewayScheduler } from "./gateway.scheduler.ts";
import { GatewayController } from "./gateway.controller.ts";
import { KongAdapter } from "./adapters/kong.adapter.ts";
import { AwsApiGatewayAdapter } from "./adapters/aws-api-gateway.adapter.ts";
import { IGatewayAdapter } from "./interfaces/gateway-adapter.interface.ts";
import { GATEWAY_ADAPTERS } from "./gateway.constants.ts";
import { CircuitBreakerService } from "../../common/circuit-breaker/circuit-breaker.service.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";
import { backgroundJobProviders } from "../../common/background-jobs/background-jobs.config.ts";

export { GATEWAY_ADAPTERS } from "./gateway.constants.ts";

/**
 * Factory that builds the list of enabled gateway adapters based on
 * environment configuration. Exported for direct unit testing.
 */
export function gatewayAdaptersFactory(
  config: ConfigService,
  httpService: HttpService,
  cb: CircuitBreakerService,
): IGatewayAdapter[] {
  const adapters: IGatewayAdapter[] = [];
  if (config.get<boolean>("gateway.kong.enabled")) {
    adapters.push(new KongAdapter(httpService, config, cb));
  }
  if (config.get<boolean>("gateway.aws.enabled")) {
    adapters.push(new AwsApiGatewayAdapter(config));
  }
  return adapters;
}

/**
 * Feature module for API Gateway integration.
 *
 * Provides:
 * - Route synchronization from Kong and AWS API Gateway
 * - Periodic health checks via the GatewayScheduler
 * - REST endpoints for querying routes and health results
 */
@Module({
  imports: [TypeOrmModule.forFeature([GatewayRoute, ApiHealthCheck])],
  controllers: [GatewayController],
  providers: [
    GatewayService,
    ...backgroundJobProviders([GatewayScheduler]),
    {
      provide: GATEWAY_ADAPTERS,
      inject: [ConfigService, HttpService, CircuitBreakerService],
      useFactory: gatewayAdaptersFactory,
    },
  ],
  exports: [GatewayService],
})
export class GatewayModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-gateway",
    version: "1.0.0",
    description: "API Gateway integration (Kong, AWS)",
  };
}
