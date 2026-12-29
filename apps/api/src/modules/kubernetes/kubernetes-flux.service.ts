import { Logger } from "@nestjs/common";
import { KubernetesClient } from "./kubernetes-client.ts";
import { extractImageTag } from "./kubernetes-image.util.ts";
import type {
  FluxControllerInfo,
  FluxHelmRelease,
  FluxInstallStatus,
  FluxKustomization,
  FluxSource,
} from "./kubernetes.types.ts";

/**
 * Flux v2 GitOps discovery and reconciliation polling.
 */
export class KubernetesFluxService {
  private readonly logger = new Logger(KubernetesFluxService.name);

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
  // Flux GitOps Integration (FARM-S248 / FARM-S249 / FARM-S250)
  // ---------------------------------------------------------------------------

  /**
   * Returns the installation status of Flux v2 by checking for well-known
   * controller deployments labelled with app.kubernetes.io/part-of=flux.
   *
   * @returns FluxInstallStatus with per-controller info and overall installed flag
   */
  async getFluxStatus(): Promise<FluxInstallStatus> {
    if (!this.isEnabled() || !this.appsV1Api) {
      this.logger.warn(
        "Kubernetes not enabled; returning not-installed Flux status",
      );
      return { installed: false, controllers: [] };
    }

    try {
      const controllerNames = [
        "source-controller",
        "kustomize-controller",
        "helm-controller",
        "notification-controller",
      ];

      const res = await this.appsV1Api.listDeploymentForAllNamespaces({
        labelSelector: "app.kubernetes.io/part-of=flux",
      });

      const deployments = res.items ?? [];
      const controllers: FluxControllerInfo[] = controllerNames.map((name) => {
        const dep = deployments.find((d) => d.metadata?.name === name);
        const image = dep?.spec?.template?.spec?.containers?.[0]?.image ?? "";
        const version = extractImageTag(image);
        return {
          name,
          namespace: dep?.metadata?.namespace ?? "flux-system",
          ready: (dep?.status?.readyReplicas ?? 0) > 0,
          version: version === "unknown" ? "" : version,
        };
      });

      const installed = controllers.some((c) => c.ready);
      return { installed, controllers };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to get Flux status: ${message}`);
      return { installed: false, controllers: [] };
    }
  }

  /**
   * Lists all Flux Kustomization custom resources in the cluster.
   *
   * @returns Array of FluxKustomization descriptors; empty when Flux is not installed
   */
  async listFluxKustomizations(): Promise<FluxKustomization[]> {
    if (!this.isEnabled() || !this.customObjectsApi) {
      this.logger.warn(
        "Kubernetes not enabled; returning empty Flux Kustomization list",
      );
      return [];
    }

    try {
      const res = (await this.customObjectsApi.listClusterCustomObject({
        group: "kustomize.toolkit.fluxcd.io",
        version: "v1",
        plural: "kustomizations",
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
        const sourceRef = spec.sourceRef as Record<string, string> | undefined;

        return {
          name: (metadata.name as string) ?? "",
          namespace: (metadata.namespace as string) ?? "default",
          path: (spec.path as string) ?? "",
          ready: readyCond?.status === "True",
          suspended: (spec.suspend as boolean) ?? false,
          lastAppliedRevision: (status.lastAppliedRevision as string) ?? null,
          sourceRef: sourceRef ? `${sourceRef.kind}/${sourceRef.name}` : null,
          readyConditionMessage: readyCond?.message ?? null,
        };
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to list Flux Kustomizations: ${message}`);
      return [];
    }
  }

  /**
   * Lists all Flux HelmRelease custom resources in the cluster.
   *
   * @returns Array of FluxHelmRelease descriptors; empty when Flux is not installed
   */
  async listFluxHelmReleases(): Promise<FluxHelmRelease[]> {
    if (!this.isEnabled() || !this.customObjectsApi) {
      this.logger.warn(
        "Kubernetes not enabled; returning empty Flux HelmRelease list",
      );
      return [];
    }

    try {
      const res = (await this.customObjectsApi.listClusterCustomObject({
        group: "helm.toolkit.fluxcd.io",
        version: "v2",
        plural: "helmreleases",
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
        const chart = (spec.chart ?? {}) as Record<string, unknown>;
        const chartSpec = (chart.spec ?? {}) as Record<string, unknown>;

        return {
          name: (metadata.name as string) ?? "",
          namespace: (metadata.namespace as string) ?? "default",
          chartName: (chartSpec.chart as string) ?? "",
          chartVersion: (chartSpec.version as string) ?? null,
          ready: readyCond?.status === "True",
          suspended: (spec.suspend as boolean) ?? false,
          lastAppliedRevision: (status.lastAppliedRevision as string) ?? null,
          readyConditionMessage: readyCond?.message ?? null,
        };
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to list Flux HelmReleases: ${message}`);
      return [];
    }
  }

  /**
   * Lists all Flux GitRepository and OCIRepository source resources in the
   * cluster. Both kinds are fetched independently so a missing CRD for one
   * kind does not prevent results from the other.
   *
   * @returns Array of FluxSource descriptors
   */
  async listFluxSources(): Promise<FluxSource[]> {
    if (!this.isEnabled() || !this.customObjectsApi) {
      this.logger.warn(
        "Kubernetes not enabled; returning empty Flux source list",
      );
      return [];
    }

    const sources: FluxSource[] = [];

    try {
      const gitRes = (await this.customObjectsApi.listClusterCustomObject({
        group: "source.toolkit.fluxcd.io",
        version: "v1",
        plural: "gitrepositories",
      })) as { items?: object[] };
      const gitItems = gitRes.items ?? [];
      for (const item of gitItems) {
        const obj = item as Record<string, unknown>;
        const metadata = (obj.metadata ?? {}) as Record<string, unknown>;
        const spec = (obj.spec ?? {}) as Record<string, unknown>;
        const status = (obj.status ?? {}) as Record<string, unknown>;
        const conditions =
          (status.conditions as Array<Record<string, string>> | undefined) ??
          [];
        const readyCond = conditions.find((c) => c.type === "Ready");
        const artifact = (status.artifact ?? {}) as Record<string, unknown>;

        sources.push({
          kind: "GitRepository",
          name: (metadata.name as string) ?? "",
          namespace: (metadata.namespace as string) ?? "default",
          url: (spec.url as string) ?? "",
          branch:
            (spec.ref as Record<string, string> | undefined)?.branch ?? null,
          lastFetchedCommit: (artifact.revision as string) ?? null,
          ready: readyCond?.status === "True",
          readyConditionMessage: readyCond?.message ?? null,
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to list GitRepositories: ${message}`);
    }

    try {
      const ociRes = (await this.customObjectsApi.listClusterCustomObject({
        group: "source.toolkit.fluxcd.io",
        version: "v1beta2",
        plural: "ocirepositories",
      })) as { items?: object[] };
      const ociItems = ociRes.items ?? [];
      for (const item of ociItems) {
        const obj = item as Record<string, unknown>;
        const metadata = (obj.metadata ?? {}) as Record<string, unknown>;
        const spec = (obj.spec ?? {}) as Record<string, unknown>;
        const status = (obj.status ?? {}) as Record<string, unknown>;
        const conditions =
          (status.conditions as Array<Record<string, string>> | undefined) ??
          [];
        const readyCond = conditions.find((c) => c.type === "Ready");
        const artifact = (status.artifact ?? {}) as Record<string, unknown>;

        sources.push({
          kind: "OCIRepository",
          name: (metadata.name as string) ?? "",
          namespace: (metadata.namespace as string) ?? "default",
          url: (spec.url as string) ?? "",
          branch: null,
          lastFetchedCommit: (artifact.revision as string) ?? null,
          ready: readyCond?.status === "True",
          readyConditionMessage: readyCond?.message ?? null,
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to list OCIRepositories: ${message}`);
    }

    return sources;
  }
}
