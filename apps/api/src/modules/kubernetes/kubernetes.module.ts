import { Module } from "@nestjs/common";
import { ScheduleModule } from "@nestjs/schedule";
import { TypeOrmModule } from "@nestjs/typeorm";
import { KubernetesService } from "./kubernetes.service.ts";
import { KubernetesController } from "./kubernetes.controller.ts";
import { KyvernoPolicyReportService } from "./kyverno-policy-report.service.ts";
import { GatekeeperService } from "./gatekeeper.service.ts";
import { OperatorBindingService } from "./operator-binding.service.ts";
import { OperatorBinding } from "./entities/operator-binding.entity.ts";
import { FluxBindingService } from "./flux-binding.service.ts";
import { FluxBinding } from "./entities/flux-binding.entity.ts";
import { KedaBindingService } from "./keda-binding.service.ts";
import { KedaBinding } from "./entities/keda-binding.entity.ts";
import { ElasticStackService } from "./elastic-stack.service.ts";
import { ThanosService } from "./thanos.service.ts";
import { CatalogModule } from "../catalog/catalog.module.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";

/**
 * Module for Kubernetes cluster discovery.
 * Provides workload listing, CRD discovery, annotation-based catalog auto-registration,
 * Argo Rollouts status polling, Kyverno PolicyReport integration,
 * operator-to-component binding management, Flux GitOps integration,
 * and KEDA autoscaling visibility.
 */
@Module({
  imports: [
    ScheduleModule.forRoot(),
    TypeOrmModule.forFeature([OperatorBinding, FluxBinding, KedaBinding]),
    CatalogModule,
  ],
  controllers: [KubernetesController],
  providers: [
    KubernetesService,
    KyvernoPolicyReportService,
    GatekeeperService,
    OperatorBindingService,
    FluxBindingService,
    KedaBindingService,
    ElasticStackService,
    ThanosService,
  ],
  exports: [
    KubernetesService,
    KyvernoPolicyReportService,
    GatekeeperService,
    OperatorBindingService,
    FluxBindingService,
    KedaBindingService,
    ElasticStackService,
    ThanosService,
  ],
})
export class KubernetesModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-kubernetes",
    version: "1.0.0",
    description: "Kubernetes cluster discovery",
  };
}
