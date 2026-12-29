import { Logger } from "@nestjs/common";
import { KubernetesClient } from "./kubernetes-client.ts";
import { extractImageTag } from "./kubernetes-image.util.ts";
import type {
  KedaInstallStatus,
  KedaScaledJob,
  KedaScaledObject,
  KedaScaledObjectTrigger,
} from "./kubernetes.types.ts";

/**
 * KEDA autoscaling discovery.
 */
export class KubernetesKedaService {
  private readonly logger = new Logger(KubernetesKedaService.name);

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
  // KEDA Autoscaling (FARM-S252)
  // ---------------------------------------------------------------------------

  /**
   * Returns the installation status of the KEDA autoscaler operator.
   * Discovers Deployments labelled with "app=keda-operator" and checks
   * readiness. Returns not-installed when Kubernetes is unavailable or
   * the operator is not found.
   *
   * @returns KedaInstallStatus with installed flag and version string
   */
  async getKedaStatus(): Promise<KedaInstallStatus> {
    if (!this.isEnabled() || !this.appsV1Api) {
      this.logger.warn(
        "Kubernetes not enabled; returning not-installed KEDA status",
      );
      return { installed: false, version: "" };
    }

    try {
      const res = await this.appsV1Api.listDeploymentForAllNamespaces({
        labelSelector: "app=keda-operator",
      });
      const items = res.items ?? [];
      const kedaDep = items.find((d) =>
        (d.metadata?.name ?? "").includes("keda-operator"),
      );

      if (!kedaDep) {
        return { installed: false, version: "" };
      }

      const image = kedaDep.spec?.template?.spec?.containers?.[0]?.image ?? "";
      const version = extractImageTag(image);

      return {
        installed: (kedaDep.status?.readyReplicas ?? 0) > 0,
        version: version === "unknown" ? "" : version,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to get KEDA status: ${message}`);
      return { installed: false, version: "" };
    }
  }

  /**
   * Lists all KEDA ScaledObject resources discovered cluster-wide.
   * Returns an empty array gracefully when the KEDA CRD is not installed.
   *
   * @returns Array of KedaScaledObject descriptors
   */
  async listKedaScaledObjects(): Promise<KedaScaledObject[]> {
    if (!this.isEnabled() || !this.customObjectsApi) {
      this.logger.warn(
        "Kubernetes not enabled; returning empty KEDA ScaledObject list",
      );
      return [];
    }

    try {
      const res = (await this.customObjectsApi.listClusterCustomObject({
        group: "keda.sh",
        version: "v1alpha1",
        plural: "scaledobjects",
      })) as { items?: object[] };

      const items = res.items ?? [];
      return items.map((item) => {
        const obj = item as Record<string, unknown>;
        const metadata = (obj.metadata ?? {}) as Record<string, unknown>;
        const spec = (obj.spec ?? {}) as Record<string, unknown>;
        const status = (obj.status ?? {}) as Record<string, unknown>;
        const conditions =
          (status.conditions as Array<Record<string, string>> | undefined) ??
          [];
        const readyCond = conditions.find((c) => c.type === "Ready");
        const activeCond = conditions.find((c) => c.type === "Active");
        const scaleTarget = (spec.scaleTargetRef ?? {}) as Record<
          string,
          string
        >;
        const triggers =
          (spec.triggers as Array<Record<string, unknown>> | undefined) ?? [];
        const firstTrigger = triggers[0] as Record<string, unknown> | undefined;

        const annotations = (metadata.annotations ?? {}) as Record<
          string,
          string
        >;
        const paused = annotations["autoscaling.keda.sh/paused"] === "true";

        return {
          name: (metadata.name as string) ?? "",
          namespace: (metadata.namespace as string) ?? "default",
          targetDeployment: scaleTarget.name ?? null,
          targetKind: scaleTarget.kind ?? null,
          minReplicaCount: (spec.minReplicaCount as number) ?? 0,
          maxReplicaCount: (spec.maxReplicaCount as number) ?? 100,
          ready: readyCond?.status === "True",
          active: activeCond?.status === "True",
          paused,
          currentReplicas: (status.currentReplicas as number) ?? 0,
          desiredReplicas: (status.desiredReplicas as number) ?? 0,
          scalerType: (firstTrigger?.type as string) ?? "unknown",
          triggers: triggers.map((t) => ({
            type: (t.type as string) ?? "unknown",
            metadata: (t.metadata as Record<string, string>) ?? {},
          })),
        };
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to list KEDA ScaledObjects: ${message}`);
      return [];
    }
  }

  /**
   * Lists all KEDA ScaledJob resources discovered cluster-wide.
   * Returns an empty array gracefully when the KEDA CRD is not installed.
   *
   * @returns Array of KedaScaledJob descriptors
   */
  async listKedaScaledJobs(): Promise<KedaScaledJob[]> {
    if (!this.isEnabled() || !this.customObjectsApi) {
      this.logger.warn(
        "Kubernetes not enabled; returning empty KEDA ScaledJob list",
      );
      return [];
    }

    try {
      const res = (await this.customObjectsApi.listClusterCustomObject({
        group: "keda.sh",
        version: "v1alpha1",
        plural: "scaledjobs",
      })) as { items?: object[] };

      const items = res.items ?? [];
      return items.map((item) => {
        const obj = item as Record<string, unknown>;
        const metadata = (obj.metadata ?? {}) as Record<string, unknown>;
        const spec = (obj.spec ?? {}) as Record<string, unknown>;
        const status = (obj.status ?? {}) as Record<string, unknown>;
        const conditions =
          (status.conditions as Array<Record<string, string>> | undefined) ??
          [];
        const readyCond = conditions.find((c) => c.type === "Ready");
        const jobTemplate = (spec.jobTargetRef ?? {}) as Record<
          string,
          unknown
        >;
        const jobTemplateSpec = (jobTemplate.template ?? {}) as Record<
          string,
          unknown
        >;
        const jobTemplateMetadata = (jobTemplateSpec.metadata ?? {}) as Record<
          string,
          unknown
        >;

        return {
          name: (metadata.name as string) ?? "",
          namespace: (metadata.namespace as string) ?? "default",
          jobTemplateName: (jobTemplateMetadata.name as string) ?? null,
          minReplicaCount: (spec.minReplicaCount as number) ?? 0,
          maxReplicaCount: (spec.maxReplicaCount as number) ?? 100,
          ready: readyCond?.status === "True",
        };
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to list KEDA ScaledJobs: ${message}`);
      return [];
    }
  }

  // ---------------------------------------------------------------------------
  // KEDA Trigger Details (FARM-S253)
  // ---------------------------------------------------------------------------

  /**
   * Returns the list of triggers configured on a specific KEDA ScaledObject.
   * Returns an empty array gracefully when the ScaledObject is not found or
   * when Kubernetes is unavailable.
   *
   * @param name - ScaledObject name
   * @param namespace - Kubernetes namespace
   * @returns Array of KedaScaledObjectTrigger descriptors
   */
  async getKedaScaledObjectTriggers(
    name: string,
    namespace: string,
  ): Promise<KedaScaledObjectTrigger[]> {
    if (!this.isEnabled() || !this.customObjectsApi) {
      this.logger.warn("Kubernetes not enabled; returning empty trigger list");
      return [];
    }

    try {
      const res = (await this.customObjectsApi.getNamespacedCustomObject({
        group: "keda.sh",
        version: "v1alpha1",
        namespace,
        plural: "scaledobjects",
        name,
      })) as Record<string, unknown>;

      const obj = res;
      const spec = (obj.spec ?? {}) as Record<string, unknown>;
      const triggers =
        (spec.triggers as Array<Record<string, unknown>> | undefined) ?? [];

      return triggers.map((t) => ({
        type: (t.type as string) ?? "unknown",
        metadata: (t.metadata ?? {}) as Record<string, string>,
      }));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Failed to get KEDA ScaledObject triggers for "${name}": ${message}`,
      );
      return [];
    }
  }
}
