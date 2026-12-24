import { vi } from "vitest";
/**
 * Manual mock for @kubernetes/client-node used in e2e tests.
 * The real package is ESM-only and is mocked for Vitest E2E tests.
 * This mock provides the minimal API surface used by KubernetesService.
 */

export class KubeConfig {
  loadFromDefault = vi.fn();
  loadFromCluster = vi.fn();
  loadFromFile = vi.fn();
  makeApiClient = vi.fn().mockImplementation((ApiClass: unknown) => {
    if (ApiClass === AppsV1Api) {
      return new AppsV1Api();
    }
    if (ApiClass === CoreV1Api) {
      return new CoreV1Api();
    }
    if (ApiClass === ApiextensionsV1Api) {
      return new ApiextensionsV1Api();
    }
    if (ApiClass === CustomObjectsApi) {
      return new CustomObjectsApi();
    }
    return {};
  });
}

export class AppsV1Api {
  listDeploymentForAllNamespaces = vi.fn().mockResolvedValue({ items: [] });
  listDaemonSetForAllNamespaces = vi.fn().mockResolvedValue({ items: [] });
}

export class CoreV1Api {
  listSecretForAllNamespaces = vi.fn().mockResolvedValue({ items: [] });
  listNamespacedSecret = vi.fn().mockResolvedValue({ items: [] });
  listNode = vi.fn().mockResolvedValue({ items: [] });
  listPodForAllNamespaces = vi.fn().mockResolvedValue({ items: [] });
  connectGetNamespacedPodProxy = vi.fn().mockResolvedValue("");
}

export class ApiextensionsV1Api {
  listCustomResourceDefinition = vi.fn().mockResolvedValue({ items: [] });
}

export class CustomObjectsApi {
  listClusterCustomObject = vi.fn().mockResolvedValue({ items: [] });
  listNamespacedCustomObject = vi.fn().mockResolvedValue({ items: [] });
}
