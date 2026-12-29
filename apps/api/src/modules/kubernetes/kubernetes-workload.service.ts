import { Logger, Optional } from "@nestjs/common";
import { CatalogService } from "../catalog/catalog.service.ts";
import { ComponentKind } from "../catalog/entities/component.entity.ts";
import { KubernetesClient } from "./kubernetes-client.ts";
import type {
  CrdResource,
  CrioStorageMetrics,
  KubernetesWorkload,
  NodeRuntimeInfo,
} from "./kubernetes.types.ts";

const WELL_KNOWN_OPERATOR_GROUPS: Record<string, string> = {
  "monitoring.coreos.com": "Prometheus Operator",
  "cert-manager.io": "Cert-Manager",
  "argoproj.io": "Argo Rollouts",
  "kafka.strimzi.io": "Strimzi Kafka",
};

const FARM_ANNOTATIONS = {
  COMPONENT: "farm.io/component",
  OWNER: "farm.io/owner",
  CATALOG_URL: "farm.io/catalog-url",
  ENVIRONMENT: "farm.io/environment",
} as const;

/**
 * Workload, CRD, annotation sync and node runtime discovery.
 */
export class KubernetesWorkloadService {
  private readonly logger = new Logger(KubernetesWorkloadService.name);

  constructor(
    private readonly client: KubernetesClient,
    @Optional() private readonly catalogService?: CatalogService,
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

  private get apiExtensionsV1Api() {
    return this.client.getApiExtensionsV1Api();
  }

  private isEnabled(): boolean {
    return this.client.isEnabled();
  }

  // ---------------------------------------------------------------------------
  // Workload Discovery
  // ---------------------------------------------------------------------------

  /**
   * Discovers all Deployment workloads across all namespaces.
   * @returns Array of discovered workloads with metadata
   */
  async discoverWorkloads(): Promise<KubernetesWorkload[]> {
    if (!this.appsV1Api) {
      this.logger.warn("Kubernetes client not available; returning empty list");
      return [];
    }

    try {
      const response = await this.appsV1Api.listDeploymentForAllNamespaces();
      const items = response.items ?? [];

      return items.map((d) => ({
        name: d.metadata?.name ?? "unknown",
        namespace: d.metadata?.namespace ?? "default",
        replicas: d.spec?.replicas ?? 0,
        readyReplicas: d.status?.readyReplicas ?? 0,
        image: d.spec?.template?.spec?.containers?.[0]?.image ?? "unknown",
        labels: (d.metadata?.labels as Record<string, string>) ?? {},
      }));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Failed to list deployments: ${message}`);
      return [];
    }
  }

  /**
   * Finds Kubernetes workloads whose name or labels match a catalog component name.
   * @param componentName - The catalog component name to match
   * @returns Array of matching workloads
   */
  async matchComponent(componentName: string): Promise<KubernetesWorkload[]> {
    const workloads = await this.discoverWorkloads();
    const normalizedName = componentName.toLowerCase();

    return workloads.filter((w) => {
      const nameMatch = w.name.toLowerCase().includes(normalizedName);
      const labelMatch = Object.values(w.labels).some((v) =>
        v.toLowerCase().includes(normalizedName),
      );
      const labelKeyMatch = Object.keys(w.labels).some((k) =>
        k.toLowerCase().includes(normalizedName),
      );
      return nameMatch || labelMatch || labelKeyMatch;
    });
  }

  // ---------------------------------------------------------------------------
  // CRD Discovery (FARM-S139)
  // ---------------------------------------------------------------------------

  /**
   * Lists all Custom Resource Definitions installed in the cluster.
   * Enriches each CRD with a human-readable display template when the API
   * group is in the well-known operator map.
   *
   * @returns Array of CrdResource descriptors; empty array when disabled or on error
   */
  async listCRDs(): Promise<CrdResource[]> {
    if (!this.isEnabled() || !this.apiExtensionsV1Api) {
      this.logger.warn("Kubernetes not enabled; returning empty CRD list");
      return [];
    }

    try {
      const response =
        await this.apiExtensionsV1Api.listCustomResourceDefinition();
      const items = response.items ?? [];

      return items.map((crd) => {
        const group = crd.spec?.group ?? "";
        const storedVersions = crd.spec?.versions ?? [];
        const servedVersion =
          storedVersions.find((v) => v.served)?.name ??
          storedVersions[0]?.name ??
          "v1";

        return {
          name: crd.metadata?.name ?? "unknown",
          group,
          version: servedVersion,
          scope: crd.spec?.scope ?? "Namespaced",
          kind: crd.spec?.names?.kind ?? "Unknown",
          displayTemplate: WELL_KNOWN_OPERATOR_GROUPS[group] ?? group,
        };
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Failed to list CRDs: ${message}`);
      return [];
    }
  }

  // ---------------------------------------------------------------------------
  // Annotation-Based Auto-Registration (FARM-S139)
  // ---------------------------------------------------------------------------

  /**
   * Scans all Kubernetes Deployments for Farm annotation keys and upserts
   * matching Component records in the catalog.
   *
   * Recognized annotations (all under the "farm.io/" prefix):
   *   - farm.io/component  → component name
   *   - farm.io/owner      → team slug
   *   - farm.io/catalog-url → catalog-info.yaml URL
   *   - farm.io/environment → environment slug
   *
   * Runs automatically every 60 seconds when Kubernetes is enabled.
   *
   * @returns Counts of created and updated component records
   */
  async syncAnnotatedWorkloads(): Promise<{
    created: number;
    updated: number;
  }> {
    if (!this.isEnabled() || !this.appsV1Api) {
      return { created: 0, updated: 0 };
    }

    if (!this.catalogService) {
      this.logger.warn(
        "CatalogService not available; skipping annotation sync",
      );
      return { created: 0, updated: 0 };
    }

    let created = 0;
    let updated = 0;

    try {
      const response = await this.appsV1Api.listDeploymentForAllNamespaces();
      const deployments = response.items ?? [];

      for (const deployment of deployments) {
        const annotations =
          (deployment.metadata?.annotations as Record<string, string>) ?? {};
        const componentName = annotations[FARM_ANNOTATIONS.COMPONENT];

        if (!componentName) {
          continue;
        }

        const owner =
          annotations[FARM_ANNOTATIONS.OWNER] ??
          deployment.metadata?.namespace ??
          "unknown";

        try {
          // Attempt to find an existing component by name.
          const [existing] = await this.catalogService
            .findAll(0, 1)
            .then(([items]) => items.filter((c) => c.name === componentName));

          if (!existing) {
            await this.catalogService.create({
              name: componentName,
              owner,
              kind: ComponentKind.SERVICE,
              metadata: {
                k8sAnnotationSync: true,
                k8sNamespace: deployment.metadata?.namespace,
                k8sCatalogUrl: annotations[FARM_ANNOTATIONS.CATALOG_URL],
                k8sEnvironment: annotations[FARM_ANNOTATIONS.ENVIRONMENT],
              },
            });
            this.logger.log(
              `Auto-registered component "${componentName}" from k8s annotation`,
            );
            created++;
          } else {
            await this.catalogService.update(existing.id, {
              metadata: {
                ...(existing.metadata ?? {}),
                k8sAnnotationSync: true,
                k8sNamespace: deployment.metadata?.namespace,
                k8sCatalogUrl: annotations[FARM_ANNOTATIONS.CATALOG_URL],
                k8sEnvironment: annotations[FARM_ANNOTATIONS.ENVIRONMENT],
              },
            });
            updated++;
          }
        } catch (innerErr) {
          const msg =
            innerErr instanceof Error ? innerErr.message : String(innerErr);
          this.logger.error(
            `Failed to upsert component "${componentName}": ${msg}`,
          );
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Annotation sync failed: ${message}`);
    }

    return { created, updated };
  }

  // ---------------------------------------------------------------------------
  // CRI-O Runtime Detection (FARM-S241)
  // ---------------------------------------------------------------------------

  /**
   * Lists container runtime information for all nodes in the cluster.
   * Parses the containerRuntimeVersion field from each node's status to
   * extract the runtime name and version.
   *
   * @returns Array of NodeRuntimeInfo objects; empty array when disabled or on error
   */
  async listNodeRuntimes(): Promise<NodeRuntimeInfo[]> {
    if (!this.isEnabled() || !this.coreV1Api) {
      this.logger.warn("Kubernetes not enabled; returning empty runtime list");
      return [];
    }

    try {
      const response = await this.coreV1Api.listNode();
      const items = response.items ?? [];

      return items.map((node) => {
        const nodeInfo = node.status?.nodeInfo;
        const runtimeVersion =
          nodeInfo?.containerRuntimeVersion ?? "unknown://unknown";
        const [runtimeName, version] =
          this.parseContainerRuntimeVersion(runtimeVersion);

        return {
          nodeName: node.metadata?.name ?? "unknown",
          runtimeName,
          runtimeVersion: version,
          kernelVersion: nodeInfo?.kernelVersion ?? "unknown",
          osImage: nodeInfo?.osImage ?? "unknown",
          architecture: nodeInfo?.architecture ?? "unknown",
        };
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Failed to list node runtimes: ${message}`);
      return [];
    }
  }

  /**
   * Retrieves CRI-O storage metrics for a specific node.
   * Verifies the node exists and uses the CRI-O runtime.  Metrics fields
   * (imageLayers, cacheHitRate, storageUsageBytes) require a dedicated
   * monitoring agent and are only populated when available.
   *
   * @param nodeName - Name of the Kubernetes node
   * @returns CrioStorageMetrics with availability info
   */
  async getCrioMetrics(nodeName: string): Promise<CrioStorageMetrics> {
    if (!this.isEnabled() || !this.coreV1Api) {
      this.logger.warn(
        "Kubernetes not enabled; returning unavailable CRI-O metrics",
      );
      return { nodeName, available: false };
    }

    try {
      const runtimes = await this.listNodeRuntimes();
      const nodeRuntime = runtimes.find((r) => r.nodeName === nodeName);

      if (!nodeRuntime) {
        this.logger.warn(`Node "${nodeName}" not found`);
        return { nodeName, available: false };
      }

      if (!["cri-o", "crio"].includes(nodeRuntime.runtimeName)) {
        this.logger.debug(
          `Node "${nodeName}" does not use CRI-O runtime (uses "${nodeRuntime.runtimeName}")`,
        );
        return { nodeName, available: false };
      }

      // CRI-O is detected. Direct metrics scraping requires a dedicated
      // monitoring agent (e.g. Prometheus node exporter). Return availability.
      return { nodeName, available: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Failed to get CRI-O metrics for node "${nodeName}": ${message}`,
      );
      return { nodeName, available: false };
    }
  }

  /**
   * Parses a containerRuntimeVersion string into [runtimeName, version].
   * The format is typically "containerd://1.6.20" or "cri-o://1.28.0".
   *
   * @param containerRuntimeVersion - Raw version string from node status
   * @returns Tuple of [runtimeName, version]
   */
  private parseContainerRuntimeVersion(
    containerRuntimeVersion: string,
  ): [string, string] {
    const separatorIndex = containerRuntimeVersion.indexOf("://");
    if (separatorIndex === -1) {
      return [containerRuntimeVersion, "unknown"];
    }
    return [
      containerRuntimeVersion.substring(0, separatorIndex),
      containerRuntimeVersion.substring(separatorIndex + 3),
    ];
  }
}
