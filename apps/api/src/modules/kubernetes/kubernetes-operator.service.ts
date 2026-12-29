import { Logger } from "@nestjs/common";
import { KubernetesClient } from "./kubernetes-client.ts";
import type {
  CustomResourceInstance,
  OperatorInfo,
  RawClusterServiceVersion,
  RawCsvList,
} from "./kubernetes.types.ts";

/**
 * OLM operator and custom resource discovery.
 */
export class KubernetesOperatorService {
  private readonly logger = new Logger(KubernetesOperatorService.name);

  constructor(private readonly client: KubernetesClient) {}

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
  // Operator Discovery (FARM-S237)
  // ---------------------------------------------------------------------------

  /**
   * Lists all OLM-managed operators by querying ClusterServiceVersion resources.
   * Returns an empty array gracefully when OLM is not installed (HTTP 404).
   *
   * @returns Array of OperatorInfo descriptors; empty array when disabled or on error
   */
  async listOperators(): Promise<OperatorInfo[]> {
    if (!this.isEnabled() || !this.customObjectsApi) {
      this.logger.warn("Kubernetes not enabled; returning empty operator list");
      return [];
    }

    try {
      const response = (await this.customObjectsApi.listClusterCustomObject({
        group: "operators.coreos.com",
        version: "v1alpha1",
        plural: "clusterserviceversions",
      })) as RawCsvList;

      const items: RawClusterServiceVersion[] = response.items ?? [];
      return items.map((csv) => this.parseCsv(csv));
    } catch (error) {
      // 404 means OLM is not installed — degrade gracefully.
      const status = (error as { response?: { statusCode?: number } })?.response
        ?.statusCode;
      if (status === 404) {
        this.logger.debug(
          "OLM not installed in this cluster; returning empty operator list",
        );
        return [];
      }
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to list operators: ${message}`);
      return [];
    }
  }

  /**
   * Parses a raw OLM ClusterServiceVersion into an OperatorInfo descriptor.
   *
   * @param csv - Raw CSV object from CustomObjectsApi
   * @returns Typed OperatorInfo
   */
  private parseCsv(csv: RawClusterServiceVersion): OperatorInfo {
    const spec = csv.spec ?? {};
    const ownedCrds = spec.customresourcedefinitions?.owned ?? [];
    const icon = spec.icon?.[0];

    return {
      name: csv.metadata?.name ?? "unknown",
      displayName: spec.displayName ?? csv.metadata?.name ?? "unknown",
      version: spec.version ?? "unknown",
      namespace: csv.metadata?.namespace ?? "default",
      phase: csv.status?.phase ?? "Unknown",
      description: spec.description ?? "",
      icon: icon?.base64data
        ? `data:${icon.mediatype ?? "image/png"};base64,${icon.base64data}`
        : undefined,
      provider: spec.provider?.name,
      createdAt: csv.metadata?.creationTimestamp ?? new Date().toISOString(),
      customResourceDefinitions: ownedCrds.map((crd) => ({
        name: crd.name ?? "unknown",
        version: crd.version ?? "unknown",
        kind: crd.kind ?? "Unknown",
        description: crd.description ?? "",
      })),
    };
  }

  // ---------------------------------------------------------------------------
  // Custom Resource Inventory (FARM-S238)
  // ---------------------------------------------------------------------------

  /**
   * Lists all custom resource instances owned by a specific OLM operator.
   * Discovers the operator's owned CRDs via its ClusterServiceVersion, then
   * queries each CRD's resources across all namespaces.
   *
   * @param operatorName - The CSV name of the operator to query
   * @returns Array of CustomResourceInstance objects; empty array when not found or on error
   */
  async listOperatorCustomResources(
    operatorName: string,
  ): Promise<CustomResourceInstance[]> {
    if (!this.isEnabled() || !this.customObjectsApi) {
      this.logger.warn(
        "Kubernetes not enabled; returning empty custom resource list",
      );
      return [];
    }

    try {
      const operators = await this.listOperators();
      const operator = operators.find((op) => op.name === operatorName);

      if (!operator) {
        this.logger.warn(`Operator "${operatorName}" not found`);
        return [];
      }

      const instances: CustomResourceInstance[] = [];

      for (const crd of operator.customResourceDefinitions) {
        try {
          // Derive group and plural from the CRD name (format: "plural.group")
          const dotIndex = crd.name.indexOf(".");
          const plural =
            dotIndex > 0 ? crd.name.substring(0, dotIndex) : crd.name;
          const group = dotIndex > 0 ? crd.name.substring(dotIndex + 1) : "";

          const response = (await this.customObjectsApi.listClusterCustomObject(
            {
              group,
              version: crd.version,
              plural,
            },
          )) as { items?: Array<Record<string, unknown>> };

          const items = response.items ?? [];
          for (const item of items) {
            instances.push(
              this.parseCustomResourceInstance(
                item,
                crd.kind,
                group,
                crd.version,
              ),
            );
          }
        } catch (error) {
          const errStatus = (error as { response?: { statusCode?: number } })
            ?.response?.statusCode;
          if (errStatus === 404) {
            this.logger.debug(
              `CRD "${crd.name}" not found in cluster; skipping`,
            );
            continue;
          }
          const message =
            error instanceof Error ? error.message : String(error);
          this.logger.warn(
            `Failed to list custom resources for CRD "${crd.name}": ${message}`,
          );
        }
      }

      return instances;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Failed to list operator custom resources: ${message}`);
      return [];
    }
  }

  /**
   * Parses a raw custom resource object into a CustomResourceInstance.
   *
   * @param raw - Raw API object from CustomObjectsApi
   * @param kind - Resource kind name
   * @param group - API group
   * @param version - API version
   * @returns Typed CustomResourceInstance
   */
  private parseCustomResourceInstance(
    raw: Record<string, unknown>,
    kind: string,
    group: string,
    version: string,
  ): CustomResourceInstance {
    const metadata = (raw.metadata ?? {}) as Record<string, unknown>;
    const status = (raw.status ?? {}) as Record<string, unknown>;
    const conditions = (status.conditions ?? []) as Array<
      Record<string, unknown>
    >;

    return {
      name: (metadata.name as string) ?? "unknown",
      namespace: (metadata.namespace as string) ?? "default",
      kind,
      apiVersion: `${group}/${version}`,
      status: Object.keys(status).length > 0 ? status : undefined,
      conditions:
        conditions.length > 0
          ? conditions.map((c) => ({
              type: (c.type as string) ?? "Unknown",
              status: (c.status as string) ?? "Unknown",
              reason: c.reason as string | undefined,
              message: c.message as string | undefined,
              lastTransitionTime: c.lastTransitionTime as string | undefined,
            }))
          : undefined,
      createdAt:
        (metadata.creationTimestamp as string) ?? new Date().toISOString(),
    };
  }
}
