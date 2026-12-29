import { Logger } from "@nestjs/common";
import { KubernetesService } from "./kubernetes.service.ts";
import type {
  EckBeat,
  EckElasticsearch,
  EckKibana,
  EckLogstash,
  FluentBitDaemonSet,
  FluentdDaemonSet,
  LogstashDeployment,
  RawEckList,
} from "./elastic-stack.types.ts";

/**
 * ECK and in-cluster Elastic Stack discovery via Kubernetes APIs.
 */
export class ElasticStackKubernetesService {
  private readonly logger = new Logger("ElasticStackService");

  private readonly ECK_ES_GROUP = "elasticsearch.k8s.elastic.co";
  private readonly ECK_ES_VERSION = "v1";
  private readonly ECK_ES_PLURAL = "elasticsearches";

  private readonly ECK_KIBANA_GROUP = "kibana.k8s.elastic.co";
  private readonly ECK_KIBANA_VERSION = "v1";
  private readonly ECK_KIBANA_PLURAL = "kibanas";

  private readonly ECK_BEAT_GROUP = "beat.k8s.elastic.co";
  private readonly ECK_BEAT_VERSION = "v1beta1";
  private readonly ECK_BEAT_PLURAL = "beats";

  private readonly ECK_LOGSTASH_GROUP = "logstash.k8s.elastic.co";
  private readonly ECK_LOGSTASH_VERSION = "v1alpha1";
  private readonly ECK_LOGSTASH_PLURAL = "logstashes";

  constructor(private readonly kubernetesService: KubernetesService) {}

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  /**
   * Returns true when an error represents a "not found" response from the
   * Kubernetes API (HTTP 404), which means the CRD is not installed.
   */
  private isNotFound(error: unknown): boolean {
    const status = (error as { response?: { statusCode?: number } })?.response
      ?.statusCode;
    return status === 404;
  }

  // ---------------------------------------------------------------------------
  // ECK discovery
  // ---------------------------------------------------------------------------

  /**
   * Lists ECK-managed Elasticsearch clusters from the Kubernetes API.
   * Performs a namespaced list when a namespace is provided; otherwise a
   * cluster-wide list.  Returns an empty array when the ECK CRD is absent
   * or the client is not initialised.
   *
   * @param namespace - Optional Kubernetes namespace to scope the query
   * @returns Array of discovered Elasticsearch descriptors
   */
  async getEckElasticsearch(namespace?: string): Promise<EckElasticsearch[]> {
    const api = this.kubernetesService.getCustomObjectsApi();
    if (!api) {
      this.logger.warn(
        "Kubernetes client not available; returning empty ECK Elasticsearch list",
      );
      return [];
    }

    try {
      const response = namespace
        ? ((await api.listNamespacedCustomObject({
            group: this.ECK_ES_GROUP,
            version: this.ECK_ES_VERSION,
            namespace,
            plural: this.ECK_ES_PLURAL,
          })) as RawEckList)
        : ((await api.listClusterCustomObject({
            group: this.ECK_ES_GROUP,
            version: this.ECK_ES_VERSION,
            plural: this.ECK_ES_PLURAL,
          })) as RawEckList);

      return (response.items ?? []).map((item) => {
        const status = (item.status ?? {}) as {
          health?: string;
          availableNodes?: number;
        };
        const spec = (item.spec ?? {}) as { version?: string };
        const rawHealth = (status.health ?? "").toLowerCase();

        const health: EckElasticsearch["health"] =
          rawHealth === "green" || rawHealth === "yellow" || rawHealth === "red"
            ? rawHealth
            : "unknown";

        return {
          name: item.metadata.name,
          namespace: item.metadata.namespace ?? namespace ?? "",
          health,
          version: spec.version ?? "",
          nodeCount: Number(status.availableNodes ?? 0),
          source: "eck" as const,
        };
      });
    } catch (error) {
      if (this.isNotFound(error)) {
        this.logger.debug(
          "ECK Elasticsearch CRD not found; returning empty Elasticsearch list",
        );
        return [];
      }
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Failed to list ECK Elasticsearch resources: ${message}`,
      );
      return [];
    }
  }

  /**
   * Lists ECK-managed Kibana instances from the Kubernetes API.
   * Returns an empty array when the ECK CRD is absent or the client is not
   * initialised.
   *
   * @param namespace - Optional Kubernetes namespace to scope the query
   * @returns Array of discovered Kibana descriptors
   */
  async getEckKibana(namespace?: string): Promise<EckKibana[]> {
    const api = this.kubernetesService.getCustomObjectsApi();
    if (!api) {
      this.logger.warn(
        "Kubernetes client not available; returning empty ECK Kibana list",
      );
      return [];
    }

    try {
      const response = namespace
        ? ((await api.listNamespacedCustomObject({
            group: this.ECK_KIBANA_GROUP,
            version: this.ECK_KIBANA_VERSION,
            namespace,
            plural: this.ECK_KIBANA_PLURAL,
          })) as RawEckList)
        : ((await api.listClusterCustomObject({
            group: this.ECK_KIBANA_GROUP,
            version: this.ECK_KIBANA_VERSION,
            plural: this.ECK_KIBANA_PLURAL,
          })) as RawEckList);

      return (response.items ?? []).map((item) => {
        const status = (item.status ?? {}) as { health?: string };
        const spec = (item.spec ?? {}) as { version?: string };
        const health = (status.health ?? "").toLowerCase();

        return {
          name: item.metadata.name,
          namespace: item.metadata.namespace ?? namespace ?? "",
          available: health === "green",
          version: spec.version,
          source: "eck" as const,
        };
      });
    } catch (error) {
      if (this.isNotFound(error)) {
        this.logger.debug(
          "ECK Kibana CRD not found; returning empty Kibana list",
        );
        return [];
      }
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to list ECK Kibana resources: ${message}`);
      return [];
    }
  }

  /**
   * Lists ECK-managed Beat instances from the Kubernetes API.
   * Returns an empty array when the ECK CRD is absent or the client is not
   * initialised.
   *
   * @param namespace - Optional Kubernetes namespace to scope the query
   * @returns Array of discovered Beat descriptors
   */
  async getEckBeats(namespace?: string): Promise<EckBeat[]> {
    const api = this.kubernetesService.getCustomObjectsApi();
    if (!api) {
      this.logger.warn(
        "Kubernetes client not available; returning empty ECK Beat list",
      );
      return [];
    }

    try {
      const response = namespace
        ? ((await api.listNamespacedCustomObject({
            group: this.ECK_BEAT_GROUP,
            version: this.ECK_BEAT_VERSION,
            namespace,
            plural: this.ECK_BEAT_PLURAL,
          })) as RawEckList)
        : ((await api.listClusterCustomObject({
            group: this.ECK_BEAT_GROUP,
            version: this.ECK_BEAT_VERSION,
            plural: this.ECK_BEAT_PLURAL,
          })) as RawEckList);

      return (response.items ?? []).map((item) => {
        const status = (item.status ?? {}) as { health?: string };
        const spec = (item.spec ?? {}) as { version?: string };
        const health = (status.health ?? "").toLowerCase();

        return {
          name: item.metadata.name,
          namespace: item.metadata.namespace ?? namespace ?? "",
          available: health === "green",
          version: spec.version,
          source: "eck" as const,
        };
      });
    } catch (error) {
      if (this.isNotFound(error)) {
        this.logger.debug(
          "ECK Beat CRD not installed; returning empty ECK Beat list",
        );
        return [];
      }
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to list ECK Beat resources: ${message}`);
      return [];
    }
  }

  /**
   * Lists ECK-managed Logstash instances from the Kubernetes API.
   * Returns an empty array when the ECK CRD is absent or the client is not
   * initialised.
   *
   * @param namespace - Optional Kubernetes namespace to scope the query
   * @returns Array of discovered Logstash descriptors
   */
  async getEckLogstash(namespace?: string): Promise<EckLogstash[]> {
    const api = this.kubernetesService.getCustomObjectsApi();
    if (!api) {
      this.logger.warn(
        "Kubernetes client not available; returning empty ECK Logstash list",
      );
      return [];
    }

    try {
      const response = namespace
        ? ((await api.listNamespacedCustomObject({
            group: this.ECK_LOGSTASH_GROUP,
            version: this.ECK_LOGSTASH_VERSION,
            namespace,
            plural: this.ECK_LOGSTASH_PLURAL,
          })) as RawEckList)
        : ((await api.listClusterCustomObject({
            group: this.ECK_LOGSTASH_GROUP,
            version: this.ECK_LOGSTASH_VERSION,
            plural: this.ECK_LOGSTASH_PLURAL,
          })) as RawEckList);

      return (response.items ?? []).map((item) => {
        const status = item.status ?? {};
        const spec = item.spec ?? {};

        return {
          name: item.metadata.name,
          namespace: item.metadata.namespace ?? namespace ?? "",
          readyReplicas: Number(status["availableNodes"] ?? 0),
          desiredReplicas: Number(spec["count"] ?? 0),
          source: "eck" as const,
        };
      });
    } catch (error) {
      if (this.isNotFound(error)) {
        this.logger.debug(
          "ECK Logstash CRD not found; returning empty ECK Logstash list",
        );
        return [];
      }
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to list ECK Logstash resources: ${message}`);
      return [];
    }
  }

  // ---------------------------------------------------------------------------
  // In-cluster discovery via AppsV1Api
  // ---------------------------------------------------------------------------

  /**
   * Lists Fluent Bit DaemonSets by querying two label selectors in parallel
   * and merging the deduplicated results.
   *
   * Fluent Bit can be deployed with two different label conventions depending
   * on the Helm chart variant:
   *   - app.kubernetes.io/name=fluent-bit  (official fluent/fluent-bit chart)
   *   - k8s-app=fluent-bit                 (legacy / custom charts)
   *
   * Because the Kubernetes label selector syntax does not support logical OR,
   * two separate API calls are issued and deduplication is performed on
   * name+namespace.
   *
   * @param namespace - Optional Kubernetes namespace to scope the query
   * @returns Deduplicated array of Fluent Bit DaemonSet descriptors
   */
  async getFluentBit(namespace?: string): Promise<FluentBitDaemonSet[]> {
    const api = this.kubernetesService.getAppsV1Api();
    if (!api) {
      this.logger.warn(
        "Kubernetes client not available; returning empty Fluent Bit list",
      );
      return [];
    }

    const labelSelectors = [
      "app.kubernetes.io/name=fluent-bit",
      "k8s-app=fluent-bit",
    ] as const;

    try {
      // Issue both label-selector queries in parallel and tolerate individual
      // failures so that one missing label variant does not hide the other.
      const outcomes = await Promise.allSettled(
        labelSelectors.map((labelSelector) =>
          namespace
            ? api.listNamespacedDaemonSet({ namespace, labelSelector })
            : api.listDaemonSetForAllNamespaces({ labelSelector }),
        ),
      );

      const seen = new Set<string>();
      const results: FluentBitDaemonSet[] = [];

      for (const outcome of outcomes) {
        if (outcome.status === "rejected") {
          const msg =
            outcome.reason instanceof Error
              ? outcome.reason.message
              : String(outcome.reason);
          this.logger.warn(`Fluent Bit DaemonSet label query failed: ${msg}`);
          continue;
        }

        for (const ds of outcome.value.items ?? []) {
          const name = ds.metadata?.name ?? "";
          const ns = ds.metadata?.namespace ?? namespace ?? "";
          const key = `${ns}/${name}`;
          if (seen.has(key)) continue;
          seen.add(key);

          const desiredNodes = ds.status?.desiredNumberScheduled ?? 0;
          const readyNodes = ds.status?.numberReady ?? 0;

          results.push({
            name,
            namespace: ns,
            desiredNodes,
            readyNodes,
            notReadyNodes: Math.max(0, desiredNodes - readyNodes),
            configMapRef: this.extractConfigMapRef(ds),
            source: "helm",
          });
        }
      }

      return results;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to list Fluent Bit DaemonSets: ${message}`);
      return [];
    }
  }

  /**
   * Lists Fluentd DaemonSets discovered via the
   * "app.kubernetes.io/name=fluentd" label selector.
   *
   * @param namespace - Optional Kubernetes namespace to scope the query
   * @returns Array of discovered Fluentd DaemonSet descriptors
   */
  async getFluentd(namespace?: string): Promise<FluentdDaemonSet[]> {
    const api = this.kubernetesService.getAppsV1Api();
    if (!api) {
      this.logger.warn(
        "Kubernetes client not available; returning empty Fluentd list",
      );
      return [];
    }

    try {
      const labelSelector = "app.kubernetes.io/name=fluentd";
      const response = namespace
        ? await api.listNamespacedDaemonSet({ namespace, labelSelector })
        : await api.listDaemonSetForAllNamespaces({ labelSelector });

      return (response.items ?? []).map((ds) => {
        const desiredNodes = ds.status?.desiredNumberScheduled ?? 0;
        const readyNodes = ds.status?.numberReady ?? 0;

        return {
          name: ds.metadata?.name ?? "",
          namespace: ds.metadata?.namespace ?? namespace ?? "",
          desiredNodes,
          readyNodes,
          notReadyNodes: Math.max(0, desiredNodes - readyNodes),
          configMapRef: this.extractConfigMapRef(ds),
          source: "helm" as const,
        };
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to list Fluentd DaemonSets: ${message}`);
      return [];
    }
  }

  /**
   * Lists plain (non-ECK) Logstash Deployments discovered via the
   * "app.kubernetes.io/name=logstash" label selector.
   *
   * @param namespace - Optional Kubernetes namespace to scope the query
   * @returns Array of discovered Logstash Deployment descriptors
   */
  async getLogstashDeployment(
    namespace?: string,
  ): Promise<LogstashDeployment[]> {
    const api = this.kubernetesService.getAppsV1Api();
    if (!api) {
      this.logger.warn(
        "Kubernetes client not available; returning empty Logstash Deployment list",
      );
      return [];
    }

    try {
      const labelSelector = "app.kubernetes.io/name=logstash";
      const response = namespace
        ? await api.listNamespacedDeployment({ namespace, labelSelector })
        : await api.listDeploymentForAllNamespaces({ labelSelector });

      return (response.items ?? []).map((dep) => ({
        name: dep.metadata?.name ?? "",
        namespace: dep.metadata?.namespace ?? namespace ?? "",
        desiredReplicas: dep.spec?.replicas ?? 0,
        readyReplicas: dep.status?.readyReplicas ?? 0,
        configMapRef: this.extractConfigMapRefFromDeployment(dep),
        source: "helm" as const,
      }));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to list Logstash Deployments: ${message}`);
      return [];
    }
  }

  private extractConfigMapRef(ds: {
    spec?: {
      template?: {
        spec?: {
          volumes?: Array<{
            name: string;
            configMap?: { name?: string };
          }>;
        };
      };
    };
  }): string | undefined {
    const volumes = ds.spec?.template?.spec?.volumes ?? [];
    const cmVolume = volumes.find((v) => v.configMap !== undefined);
    return cmVolume?.configMap?.name ?? undefined;
  }

  private extractConfigMapRefFromDeployment(dep: {
    spec?: {
      template?: {
        spec?: {
          volumes?: Array<{
            name: string;
            configMap?: { name?: string };
          }>;
        };
      };
    };
  }): string | undefined {
    const volumes = dep.spec?.template?.spec?.volumes ?? [];
    const cmVolume = volumes.find((v) => v.configMap !== undefined);
    return cmVolume?.configMap?.name ?? undefined;
  }
}
