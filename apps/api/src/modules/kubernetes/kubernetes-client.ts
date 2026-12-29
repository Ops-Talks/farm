import { Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { existsSync } from "fs";
import * as k8s from "@kubernetes/client-node";

/**
 * Owns the Kubernetes API client initialization and exposes typed clients to
 * the focused Kubernetes service helpers.
 */
export class KubernetesClient {
  private readonly logger = new Logger("KubernetesService");
  private appsV1Api: k8s.AppsV1Api | null = null;
  private coreV1Api: k8s.CoreV1Api | null = null;
  private apiExtensionsV1Api: k8s.ApiextensionsV1Api | null = null;
  private customObjectsApi: k8s.CustomObjectsApi | null = null;
  private readonly enabled: boolean;

  constructor(private readonly configService: ConfigService) {
    this.enabled = this.initClient();
  }

  private initClient(): boolean {
    const kubeconfig = new k8s.KubeConfig();
    const kubeconfigPath =
      this.configService.get<string>("kubernetes.kubeconfigPath") || "";
    const inCluster =
      this.configService.get<boolean>("kubernetes.inCluster") ?? false;

    try {
      if (kubeconfigPath) {
        kubeconfig.loadFromFile(kubeconfigPath);
        this.logger.log(
          `Kubernetes client initialized from file: ${kubeconfigPath}`,
        );
      } else if (inCluster) {
        const SA_BASE = "/var/run/secrets/kubernetes.io/serviceaccount";
        const caCert = `${SA_BASE}/ca.crt`;
        const token = `${SA_BASE}/token`;
        if (!existsSync(caCert) || !existsSync(token)) {
          this.logger.warn(
            "KUBERNETES_IN_CLUSTER=true but ServiceAccount credentials are not " +
              `mounted (expected ${SA_BASE}/ca.crt and token). ` +
              "Verify automountServiceAccountToken is enabled in the Helm chart " +
              "(api.kubernetes.inCluster: true) or disable in-cluster mode.",
          );
          return false;
        }
        kubeconfig.loadFromCluster();
        this.logger.log("Kubernetes client initialized from in-cluster config");
      } else {
        this.logger.debug(
          "Kubernetes integration disabled. " +
            "Set KUBECONFIG_PATH or KUBERNETES_IN_CLUSTER=true to enable.",
        );
        return false;
      }

      const cluster = kubeconfig.getCurrentCluster();
      const serverUrl = cluster?.server ?? "";
      try {
        new URL(serverUrl);
      } catch {
        const isUndefinedHost = serverUrl.includes("undefined");
        const message = `Kubernetes client initialization failed (service disabled): invalid server URL "${serverUrl}"`;
        if (isUndefinedHost) {
          this.logger.debug(message);
        } else {
          this.logger.warn(message);
        }
        return false;
      }

      this.appsV1Api = kubeconfig.makeApiClient(k8s.AppsV1Api);
      this.coreV1Api = kubeconfig.makeApiClient(k8s.CoreV1Api);
      this.apiExtensionsV1Api = kubeconfig.makeApiClient(
        k8s.ApiextensionsV1Api,
      );
      this.customObjectsApi = kubeconfig.makeApiClient(k8s.CustomObjectsApi);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Kubernetes client initialization failed (service disabled): ${message}`,
      );
      return false;
    }
  }

  isEnabled(): boolean {
    return this.enabled && this.appsV1Api !== null;
  }

  getCoreV1Api(): k8s.CoreV1Api | null {
    return this.coreV1Api;
  }

  getCustomObjectsApi(): k8s.CustomObjectsApi | null {
    return this.customObjectsApi;
  }

  getAppsV1Api(): k8s.AppsV1Api | null {
    return this.appsV1Api;
  }

  getApiExtensionsV1Api(): k8s.ApiextensionsV1Api | null {
    return this.apiExtensionsV1Api;
  }
}
