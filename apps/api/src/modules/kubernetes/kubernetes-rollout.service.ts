import { Logger, Optional } from "@nestjs/common";
import { EventsGateway } from "../../common/events/events.gateway.ts";
import { FarmEvent } from "../../common/events/events.interfaces.ts";
import { KubernetesClient } from "./kubernetes-client.ts";
import type {
  ArgoRolloutStatus,
  RawArgoRollout,
  RawRolloutList,
} from "./kubernetes.types.ts";

/**
 * Argo Rollouts discovery and status-change polling.
 */
export class KubernetesRolloutService {
  private readonly logger = new Logger(KubernetesRolloutService.name);
  private rolloutCache = new Map<string, ArgoRolloutStatus>();

  constructor(
    private readonly client: KubernetesClient,
    @Optional() private readonly eventsGateway?: EventsGateway,
  ) {}

  private get appsV1Api() {
    return this.client.getAppsV1Api();
  }

  private get coreV1Api() {
    return this.client.getCoreV1Api();
  }

  private get customObjectsApi() {
    return this.client.getCustomObjectsApi();
  }

  private isEnabled(): boolean {
    return this.client.isEnabled();
  }

  // ---------------------------------------------------------------------------
  // Argo Rollouts (FARM-S141)
  // ---------------------------------------------------------------------------

  /**
   * Lists all Argo Rollout custom resources, optionally filtered by namespace.
   * Returns an empty array gracefully when the Rollout CRD is not installed
   * (HTTP 404 from the API server).
   *
   * @param namespace - Kubernetes namespace to query; omit for all namespaces
   * @returns Array of ArgoRolloutStatus objects
   */
  async listRollouts(namespace?: string): Promise<ArgoRolloutStatus[]> {
    if (!this.isEnabled() || !this.customObjectsApi) {
      this.logger.warn("Kubernetes not enabled; returning empty rollout list");
      return [];
    }

    try {
      const group = "argoproj.io";
      const version = "v1alpha1";
      const plural = "rollouts";

      let response: RawRolloutList;

      if (namespace) {
        response = (await this.customObjectsApi.listNamespacedCustomObject({
          group,
          version,
          namespace,
          plural,
        })) as RawRolloutList;
      } else {
        response = (await this.customObjectsApi.listClusterCustomObject({
          group,
          version,
          plural,
        })) as RawRolloutList;
      }

      const items: RawArgoRollout[] = response.items ?? [];
      return items.map((item) => this.parseRollout(item));
    } catch (error) {
      // 404 means the Argo Rollouts CRD is not installed — degrade gracefully.
      const status = (error as { response?: { statusCode?: number } })?.response
        ?.statusCode;
      if (status === 404) {
        this.logger.debug(
          "Argo Rollouts CRD not installed in this cluster; returning empty list",
        );
        return [];
      }
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Failed to list Argo Rollouts: ${message}`);
      return [];
    }
  }

  /**
   * Polls Argo Rollout statuses every 30 seconds, caches the results, and
   * emits a ROLLOUT_UPDATED event via the WebSocket gateway whenever the
   * phase of a rollout changes compared to the cached value.
   */
  async pollRollouts(): Promise<void> {
    if (!this.isEnabled()) {
      return;
    }

    const rollouts = await this.listRollouts();

    for (const rollout of rollouts) {
      const cacheKey = `${rollout.namespace}/${rollout.name}`;
      const cached = this.rolloutCache.get(cacheKey);

      if (cached?.phase !== rollout.phase) {
        this.rolloutCache.set(cacheKey, rollout);

        this.eventsGateway?.server?.emit(FarmEvent.ROLLOUT_UPDATED, rollout);
        this.logger.log(
          `Rollout status changed: ${cacheKey} ${cached?.phase ?? "none"} → ${rollout.phase}`,
        );
      } else {
        // Update cache entry even when phase is unchanged to keep updatedAt fresh.
        this.rolloutCache.set(cacheKey, rollout);
      }
    }
  }

  /**
   * Parses a raw Argo Rollout custom object into an ArgoRolloutStatus.
   *
   * @param raw - Raw API object from CustomObjectsApi
   * @returns Typed ArgoRolloutStatus
   */
  private parseRollout(raw: RawArgoRollout): ArgoRolloutStatus {
    const status = raw.status ?? {};
    const canaryStatus = status.canary ?? {};
    const blueGreenStatus = status.blueGreen ?? {};

    const analysisRunResult = status.canaryStatus?.currentStepAnalysisRunStatus;
    const analysisRuns: Array<{
      name: string;
      phase: string;
      message?: string;
    }> = analysisRunResult ? [analysisRunResult] : [];

    return {
      name: raw.metadata?.name ?? "unknown",
      namespace: raw.metadata?.namespace ?? "default",
      phase: status.phase ?? "Unknown",
      message: status.message,
      canaryWeight: canaryStatus.weights?.canary?.weight,
      blueGreenActive: blueGreenStatus.activeSelector,
      blueGreenPreview: blueGreenStatus.previewSelector,
      analysisRunResults: analysisRuns.length ? analysisRuns : undefined,
      updatedAt: new Date().toISOString(),
    };
  }
}
