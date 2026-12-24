import { Module } from "@nestjs/common";
import { KubernetesModule } from "../kubernetes/kubernetes.module.ts";
import { LinkerdController } from "./linkerd.controller.ts";
import { LinkerdService } from "./linkerd.service.ts";
import { LinkerdMetricsService } from "./linkerd-metrics.service.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";

/**
 * Feature module for Linkerd 2.x service mesh integration.
 *
 * Provides:
 * - LinkerdService: CRD-backed access to ServerAuthorization,
 *   AuthorizationPolicy, and ServiceProfile resources.
 * - LinkerdMetricsService: Prometheus query facade for Linkerd traffic metrics
 *   (RPS, failure rate, latency percentiles, topology).
 * - LinkerdController: REST endpoints under /api/v1/linkerd.
 *
 * All functionality degrades gracefully when Linkerd is not installed
 * (isLinkerdEnabled returns false; list methods return empty arrays).
 */
@Module({
  imports: [KubernetesModule],
  controllers: [LinkerdController],
  providers: [LinkerdService, LinkerdMetricsService],
  exports: [LinkerdService, LinkerdMetricsService],
})
export class LinkerdModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-linkerd",
    version: "1.0.0",
    description:
      "Linkerd 2.x service mesh integration: traffic metrics, topology, mTLS posture, and ServiceProfile route management",
  };
}
