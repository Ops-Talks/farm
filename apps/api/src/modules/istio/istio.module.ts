import { Module } from "@nestjs/common";
import { KubernetesModule } from "../kubernetes/kubernetes.module.ts";
import { IstioController } from "./istio.controller.ts";
import { IstioService } from "./istio.service.ts";
import { IstioMetricsService } from "./istio-metrics.service.ts";
import { PluginMetadata } from "../plugin-manager/interfaces/plugin.interface.ts";

/**
 * Feature module for Istio service mesh integration.
 *
 * Provides:
 * - IstioService: CRD-backed access to VirtualService, PeerAuthentication,
 *   and AuthorizationPolicy resources via the Kubernetes CustomObjectsApi.
 * - IstioMetricsService: Prometheus query facade for Istio traffic metrics
 *   (RPS, error rate, latency percentiles).
 * - IstioController: REST endpoints under /api/v1/istio.
 *
 * All functionality degrades gracefully when Istio is not installed on the
 * target cluster (isIstioEnabled returns false; list methods return empty arrays).
 */
@Module({
  imports: [KubernetesModule],
  controllers: [IstioController],
  providers: [IstioService, IstioMetricsService],
  exports: [IstioService, IstioMetricsService],
})
export class IstioModule {
  static readonly PLUGIN_METADATA: PluginMetadata = {
    name: "core-istio",
    version: "1.0.0",
    description:
      "Istio service mesh integration: traffic metrics, topology, security posture, and canary traffic control",
  };
}
