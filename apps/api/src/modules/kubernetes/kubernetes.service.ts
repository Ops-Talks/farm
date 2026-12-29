import { Injectable, Logger, Optional } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as k8s from "@kubernetes/client-node";
import { CatalogService } from "../catalog/catalog.service.ts";
import { EventsGateway } from "../../common/events/events.gateway.ts";
import { FarmEvent } from "../../common/events/events.interfaces.ts";
import { BackgroundCron } from "../../common/background-jobs/background-cron.decorator.ts";
import { getKubernetesCronExpressions } from "../../common/background-jobs/kubernetes-cron.config.ts";
import { KubernetesClient } from "./kubernetes-client.ts";
import { KubernetesWorkloadService } from "./kubernetes-workload.service.ts";
import { KubernetesRolloutService } from "./kubernetes-rollout.service.ts";
import { KubernetesOperatorService } from "./kubernetes-operator.service.ts";
import { KubernetesDragonflyService } from "./kubernetes-dragonfly.service.ts";
import { KubernetesFluxService } from "./kubernetes-flux.service.ts";
import { KubernetesKedaService } from "./kubernetes-keda.service.ts";
import type {
  ArgoRolloutStatus,
  CrdResource,
  CrioStorageMetrics,
  CustomResourceInstance,
  DragonflyInstallStatus,
  DragonflyPeer,
  DragonflyTask,
  DragonflyTaskMetrics,
  FluxHelmRelease,
  FluxInstallStatus,
  FluxKustomization,
  FluxSource,
  KedaInstallStatus,
  KedaScaledJob,
  KedaScaledObject,
  KedaScaledObjectTrigger,
  KubernetesWorkload,
  NodeRuntimeInfo,
  OperatorInfo,
} from "./kubernetes.types.ts";

export * from "./kubernetes.types.ts";

const KUBERNETES_CRON = getKubernetesCronExpressions();

/**
 * Facade for Kubernetes cluster discovery. Delegates to focused helper
 * services for client access, workloads, rollouts, operators, Dragonfly,
 * Flux and KEDA while preserving the public API used by controllers and
 * other modules.
 */
@Injectable()
export class KubernetesService {
  private readonly logger = new Logger(KubernetesService.name);
  private readonly client: KubernetesClient;
  private readonly workloads: KubernetesWorkloadService;
  private readonly rollouts: KubernetesRolloutService;
  private readonly operators: KubernetesOperatorService;
  private readonly dragonfly: KubernetesDragonflyService;
  private readonly flux: KubernetesFluxService;
  private readonly keda: KubernetesKedaService;
  private readonly eventsGateway?: EventsGateway;

  constructor(
    configService: ConfigService,
    @Optional() catalogService?: CatalogService,
    @Optional() eventsGateway?: EventsGateway,
  ) {
    this.client = new KubernetesClient(configService);
    this.eventsGateway = eventsGateway;
    this.workloads = new KubernetesWorkloadService(this.client, catalogService);
    this.rollouts = new KubernetesRolloutService(this.client, eventsGateway);
    this.operators = new KubernetesOperatorService(this.client);
    this.dragonfly = new KubernetesDragonflyService(this.client);
    this.flux = new KubernetesFluxService(this.client);
    this.keda = new KubernetesKedaService(this.client);
  }

  isEnabled(): boolean {
    return this.client.isEnabled();
  }

  getCoreV1Api(): k8s.CoreV1Api | null {
    return this.client.getCoreV1Api();
  }

  getCustomObjectsApi(): k8s.CustomObjectsApi | null {
    return this.client.getCustomObjectsApi();
  }

  getAppsV1Api(): k8s.AppsV1Api | null {
    return this.client.getAppsV1Api();
  }

  discoverWorkloads(): Promise<KubernetesWorkload[]> {
    return this.workloads.discoverWorkloads();
  }

  matchComponent(componentName: string): Promise<KubernetesWorkload[]> {
    return this.workloads.matchComponent(componentName);
  }

  listCRDs(): Promise<CrdResource[]> {
    return this.workloads.listCRDs();
  }

  @BackgroundCron(
    "kubernetes.sync-annotated-workloads",
    KUBERNETES_CRON.annotationSync,
  )
  syncAnnotatedWorkloads(): Promise<{ created: number; updated: number }> {
    return this.workloads.syncAnnotatedWorkloads();
  }

  listRollouts(namespace?: string): Promise<ArgoRolloutStatus[]> {
    return this.rollouts.listRollouts(namespace);
  }

  @BackgroundCron("kubernetes.poll-rollouts", KUBERNETES_CRON.rolloutPoll)
  pollRollouts(): Promise<void> {
    return this.rollouts.pollRollouts();
  }

  listOperators(): Promise<OperatorInfo[]> {
    return this.operators.listOperators();
  }

  listOperatorCustomResources(
    operatorName: string,
  ): Promise<CustomResourceInstance[]> {
    return this.operators.listOperatorCustomResources(operatorName);
  }

  listNodeRuntimes(): Promise<NodeRuntimeInfo[]> {
    return this.workloads.listNodeRuntimes();
  }

  getCrioMetrics(nodeName: string): Promise<CrioStorageMetrics> {
    return this.workloads.getCrioMetrics(nodeName);
  }

  getDragonflyStatus(): Promise<DragonflyInstallStatus> {
    return this.dragonfly.getDragonflyStatus();
  }

  getDragonflyMetrics(): Promise<DragonflyTaskMetrics> {
    return this.dragonfly.getDragonflyMetrics();
  }

  getDragonflyTasks(): Promise<DragonflyTask[]> {
    return this.dragonfly.getDragonflyTasks();
  }

  getDragonflyPeers(): Promise<DragonflyPeer[]> {
    return this.dragonfly.getDragonflyPeers();
  }

  getFluxStatus(): Promise<FluxInstallStatus> {
    return this.flux.getFluxStatus();
  }

  listFluxKustomizations(): Promise<FluxKustomization[]> {
    return this.flux.listFluxKustomizations();
  }

  listFluxHelmReleases(): Promise<FluxHelmRelease[]> {
    return this.flux.listFluxHelmReleases();
  }

  listFluxSources(): Promise<FluxSource[]> {
    return this.flux.listFluxSources();
  }

  @BackgroundCron(
    "kubernetes.poll-flux-reconciliation",
    KUBERNETES_CRON.fluxReconciliationPoll,
  )
  async pollFluxReconciliation(): Promise<void> {
    if (!this.isEnabled() || !this.getCustomObjectsApi()) {
      return;
    }

    try {
      const [kustomizations, helmReleases] = await Promise.all([
        this.listFluxKustomizations(),
        this.listFluxHelmReleases(),
      ]);

      for (const k of kustomizations) {
        if (!k.ready && !k.suspended && k.readyConditionMessage) {
          this.eventsGateway?.server?.emit(
            FarmEvent.FLUX_RECONCILIATION_FAILED,
            {
              resourceKind: "Kustomization",
              name: k.name,
              namespace: k.namespace,
              reason: k.readyConditionMessage,
              timestamp: new Date().toISOString(),
            },
          );
        }
      }

      for (const hr of helmReleases) {
        if (!hr.ready && !hr.suspended && hr.readyConditionMessage) {
          this.eventsGateway?.server?.emit(
            FarmEvent.FLUX_RECONCILIATION_FAILED,
            {
              resourceKind: "HelmRelease",
              name: hr.name,
              namespace: hr.namespace,
              reason: hr.readyConditionMessage,
              timestamp: new Date().toISOString(),
            },
          );
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to poll Flux reconciliation: ${message}`);
    }
  }

  getKedaStatus(): Promise<KedaInstallStatus> {
    return this.keda.getKedaStatus();
  }

  listKedaScaledObjects(): Promise<KedaScaledObject[]> {
    return this.keda.listKedaScaledObjects();
  }

  listKedaScaledJobs(): Promise<KedaScaledJob[]> {
    return this.keda.listKedaScaledJobs();
  }

  getKedaScaledObjectTriggers(
    name: string,
    namespace: string,
  ): Promise<KedaScaledObjectTrigger[]> {
    return this.keda.getKedaScaledObjectTriggers(name, namespace);
  }
}
