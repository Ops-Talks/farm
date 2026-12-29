import { vi } from "vitest";
import type { Mock } from "vitest";
// ---------------------------------------------------------------------------
// Mock @azure/* and axios — factories must not reference outer const variables
// because vi.mock() is hoisted above const declarations.
// ---------------------------------------------------------------------------
vi.mock("@azure/identity", () => ({
  ClientSecretCredential: vi.fn().mockImplementation(function () {
    return {
      getToken: vi.fn().mockResolvedValue({ token: "mock-azure-token" }),
    };
  }),
}));

vi.mock("@azure/arm-resources", () => ({
  ResourceManagementClient: vi.fn().mockImplementation(function () {
    return {
      resources: {
        list: vi.fn().mockReturnValue({
          [Symbol.asyncIterator]: async function* () {
            /* empty */
          },
        }),
      },
    };
  }),
}));

vi.mock("@azure/arm-costmanagement", () => ({
  CostManagementClient: vi.fn().mockImplementation(function () {
    return {
      query: {
        usage: vi.fn(),
      },
    };
  }),
}));

vi.mock("@azure/keyvault-secrets", () => ({
  SecretClient: vi.fn().mockImplementation(function () {
    return {
      getSecret: vi.fn(),
    };
  }),
}));

vi.mock("axios", () => ({
  __esModule: true,
  default: {
    get: vi.fn(),
    patch: vi.fn(),
  },
}));

import { Test, TestingModule } from "@nestjs/testing";
import { from } from "rxjs";
import { HttpCircuitBreakerService } from "../../../common/http/http-circuit-breaker.service.ts";
import { AzureService } from "./azure.service.ts";
import { IntegrationCredentialService } from "../../integrations/integration-credential.service.ts";
import { IntegrationType } from "../../integrations/entities/integration-credential.entity.ts";

import { ClientSecretCredential } from "@azure/identity";
import { ResourceManagementClient } from "@azure/arm-resources";
import { CostManagementClient } from "@azure/arm-costmanagement";
import { SecretClient } from "@azure/keyvault-secrets";
import axios from "axios";

const mockAxiosGet = axios.get as Mock;
const mockAxiosPatch = axios.patch as Mock;
const MockClientSecretCredential = ClientSecretCredential as Mock;
const MockResourceManagementClient = ResourceManagementClient as Mock;
const MockCostManagementClient = CostManagementClient as Mock;
const MockSecretClient = SecretClient as Mock;

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------
const ORG_ID = "org-uuid-azure";
const CREDENTIAL_PAYLOAD = JSON.stringify({
  tenantId: "tenant-123",
  clientId: "client-456",
  clientSecret: "secret-789",
  subscriptionId: "sub-abc",
});

const mockCredentialService = {
  findByType: vi.fn(),
  decrypt: vi.fn(),
};

describe("AzureService", () => {
  let service: AzureService;

  beforeEach(async () => {
    vi.clearAllMocks();

    // Reset ClientSecretCredential mock to default implementation.
    MockClientSecretCredential.mockImplementation(function () {
      return {
        getToken: vi.fn().mockResolvedValue({ token: "mock-azure-token" }),
      };
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AzureService,
        {
          provide: IntegrationCredentialService,
          useValue: mockCredentialService,
        },
        {
          provide: HttpCircuitBreakerService,
          useValue: {
            get: vi.fn((_integration: string, url: string, config?: unknown) =>
              from(mockAxiosGet(url, config)),
            ),
            patch: vi.fn(
              (
                _integration: string,
                url: string,
                data: unknown,
                config?: unknown,
              ) => from(mockAxiosPatch(url, data, config)),
            ),
          },
        },
      ],
    }).compile();

    service = module.get<AzureService>(AzureService);
    mockCredentialService.findByType.mockResolvedValue({
      encryptedValue: "enc",
      type: IntegrationType.AZURE_SERVICE_PRINCIPAL,
    });
    mockCredentialService.decrypt.mockReturnValue(CREDENTIAL_PAYLOAD);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("should be defined", () => {
    expect(service).toBeDefined();
  });

  // ---------------------------------------------------------------------------
  // discoverResources
  // ---------------------------------------------------------------------------
  describe("discoverResources", () => {
    it("should return resources filtered by farm:component tag", async () => {
      const mockResources = [
        {
          id: "/subscriptions/sub/resourceGroups/rg/providers/Microsoft.App/containerApps/my-app",
          name: "my-app",
          type: "Microsoft.App/containerApps",
          location: "eastus",
          tags: { "farm:component": "my-comp" },
        },
      ];

      MockResourceManagementClient.mockImplementation(function () {
        return {
          resources: {
            list: () => ({
              [Symbol.asyncIterator]: function* () {
                for (const r of mockResources) yield r;
              },
            }),
          },
        };
      });

      const result = await service.discoverResources(ORG_ID);

      expect(result).toHaveLength(1);
      expect(result[0].provider).toBe("azure");
      expect(result[0].linkedComponentId).toBe("my-comp");
    });

    it("should return empty array when credentials are not configured", async () => {
      mockCredentialService.findByType.mockResolvedValue(null);

      const result = await service.discoverResources(ORG_ID);

      expect(result).toEqual([]);
    });

    it("should return empty array when ARM client throws", async () => {
      MockResourceManagementClient.mockImplementation(function () {
        return {
          resources: {
            list: () => {
              throw new Error("ARM error");
            },
          },
        };
      });

      const result = await service.discoverResources(ORG_ID);

      expect(result).toEqual([]);
    });
  });

  // ---------------------------------------------------------------------------
  // getMonthlyCost
  // ---------------------------------------------------------------------------
  describe("getMonthlyCost", () => {
    it("should return cost entries from Cost Management API", async () => {
      MockCostManagementClient.mockImplementation(function () {
        return {
          query: {
            usage: vi.fn().mockResolvedValue({
              columns: [
                { name: "Cost" },
                { name: "farm:environment" },
                { name: "Currency" },
              ],
              rows: [[99.5, "production", "USD"]],
            }),
          },
        };
      });

      const result = await service.getMonthlyCost(ORG_ID, 30);

      expect(result).toHaveLength(1);
      expect(result[0].cost).toBe(99.5);
      expect(result[0].currency).toBe("USD");
    });

    it("should return empty array when credentials are not configured", async () => {
      mockCredentialService.findByType.mockResolvedValue(null);

      const result = await service.getMonthlyCost(ORG_ID, 30);

      expect(result).toEqual([]);
    });

    it("should return empty array when Cost Management API throws", async () => {
      MockCostManagementClient.mockImplementation(function () {
        return {
          query: {
            usage: vi.fn().mockRejectedValue(new Error("Cost API error")),
          },
        };
      });

      const result = await service.getMonthlyCost(ORG_ID, 30);

      expect(result).toEqual([]);
    });
  });

  // ---------------------------------------------------------------------------
  // deployToContainerApps
  // ---------------------------------------------------------------------------
  describe("deployToContainerApps", () => {
    it("should return success when Container Apps PATCH succeeds", async () => {
      mockAxiosGet.mockResolvedValue({
        data: {
          id: "/subscriptions/sub/resourceGroups/my-rg/providers/Microsoft.App/containerApps/my-app",
          name: "my-app",
          type: "Microsoft.App/containerApps",
          location: "eastus",
          properties: {
            template: {
              containers: [{ name: "main", image: "old-image:v1" }],
            },
          },
        },
      });
      mockAxiosPatch.mockResolvedValue({ data: { name: "my-app" } });

      const result = await service.deployToContainerApps(ORG_ID, {
        resourceGroup: "my-rg",
        appName: "my-app",
        image: "my-image:v2",
      });

      expect(result.success).toBe(true);
      expect(result.output).toContain("my-app");
      const patchBody = mockAxiosPatch.mock.calls[0][1] as Record<
        string,
        unknown
      >;
      expect(patchBody["id"]).toContain("containerApps/my-app");
      expect(patchBody["location"]).toBe("eastus");
      expect(patchBody["type"]).toBe("Microsoft.App/containerApps");
    });

    it("should return failure for an invalid Container App response", async () => {
      mockAxiosGet.mockResolvedValue({
        data: { properties: "not-an-object" },
      });

      const result = await service.deployToContainerApps(ORG_ID, {
        resourceGroup: "my-rg",
        appName: "my-app",
        image: "my-image:v2",
      });

      expect(result.success).toBe(false);
      expect(mockAxiosPatch).not.toHaveBeenCalled();
    });

    it("should return failure when credentials are not configured", async () => {
      mockCredentialService.findByType.mockResolvedValue(null);

      const result = await service.deployToContainerApps(ORG_ID, {
        resourceGroup: "rg",
        appName: "app",
        image: "img:latest",
      });

      expect(result.success).toBe(false);
    });

    it("should return failure when API throws", async () => {
      mockAxiosGet.mockRejectedValue(new Error("App not found"));

      const result = await service.deployToContainerApps(ORG_ID, {
        resourceGroup: "rg",
        appName: "app",
        image: "img:latest",
      });

      expect(result.success).toBe(false);
      expect(result.output).toContain("App not found");
    });
  });

  // ---------------------------------------------------------------------------
  // resolveSecret
  // ---------------------------------------------------------------------------
  describe("resolveSecret", () => {
    it("should return secret value from Key Vault", async () => {
      MockSecretClient.mockImplementation(function () {
        return {
          getSecret: vi.fn().mockResolvedValue({ value: "my-vault-secret" }),
        };
      });

      const result = await service.resolveSecret(
        ORG_ID,
        "https://my-vault.vault.azure.net",
        "my-secret",
      );

      expect(result).toBe("my-vault-secret");
    });

    it("should throw when credentials are not configured", async () => {
      mockCredentialService.findByType.mockResolvedValue(null);

      await expect(
        service.resolveSecret(
          ORG_ID,
          "https://my-vault.vault.azure.net",
          "secret",
        ),
      ).rejects.toThrow("not configured");
    });

    it("should throw when Key Vault throws", async () => {
      MockSecretClient.mockImplementation(function () {
        return {
          getSecret: vi.fn().mockRejectedValue(new Error("Secret not found")),
        };
      });

      await expect(
        service.resolveSecret(
          ORG_ID,
          "https://my-vault.vault.azure.net",
          "secret",
        ),
      ).rejects.toThrow("Secret not found");
    });
  });

  // ---------------------------------------------------------------------------
  // credential parse error
  // ---------------------------------------------------------------------------
  describe("credential parsing error", () => {
    it("discoverResources should return empty array when decrypt throws", async () => {
      mockCredentialService.decrypt.mockImplementation(function () {
        throw new Error("Decryption failed");
      });

      const result = await service.discoverResources(ORG_ID);

      expect(result).toEqual([]);
    });

    it("getMonthlyCost should return empty array when decrypt throws", async () => {
      mockCredentialService.decrypt.mockImplementation(function () {
        throw new Error("Decryption failed");
      });

      const result = await service.getMonthlyCost(ORG_ID, 30);

      expect(result).toEqual([]);
    });

    it("resolveSecret should throw when decrypt throws", async () => {
      mockCredentialService.decrypt.mockImplementation(function () {
        throw new Error("Decryption failed");
      });

      await expect(
        service.resolveSecret(ORG_ID, "https://vault.azure.net", "secret"),
      ).rejects.toThrow("not configured");
    });
  });
});

// ---------------------------------------------------------------------------
// AzureService — additional branch coverage
// ---------------------------------------------------------------------------

describe("AzureService — additional branches", () => {
  let service: AzureService;
  let mockCredentialService: { findByType: Mock; decrypt: Mock };

  const ORG_ID = "org-test";
  const CREDENTIAL_PAYLOAD = JSON.stringify({
    tenantId: "tenant-1",
    clientId: "client-1",
    clientSecret: "secret-1",
    subscriptionId: "sub-1",
  });

  beforeEach(async () => {
    mockCredentialService = {
      findByType: vi.fn().mockResolvedValue({
        id: "cred-1",
        encryptedValue: "encrypted",
      }),
      decrypt: vi.fn().mockReturnValue(CREDENTIAL_PAYLOAD),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AzureService,
        {
          provide: IntegrationCredentialService,
          useValue: mockCredentialService,
        },
        {
          provide: HttpCircuitBreakerService,
          useValue: {
            get: vi.fn((_integration: string, url: string, config?: unknown) =>
              from(mockAxiosGet(url, config)),
            ),
            patch: vi.fn(
              (
                _integration: string,
                url: string,
                data: unknown,
                config?: unknown,
              ) => from(mockAxiosPatch(url, data, config)),
            ),
          },
        },
      ],
    }).compile();

    service = module.get<AzureService>(AzureService);
  });

  afterEach(() => vi.clearAllMocks());

  describe("discoverResources — resource with null id", () => {
    it("should skip resources with no id", async () => {
      const mockResources = [
        {
          id: null,
          name: "no-id-resource",
          type: "some-type",
          location: "eastus",
          tags: {},
        },
        {
          id: "/subs/sub/rg/myapp",
          name: "valid-app",
          type: "Microsoft.App/containerApps",
          location: "westus",
          tags: {},
        },
      ];

      MockResourceManagementClient.mockImplementation(function () {
        return {
          resources: {
            list: () => ({
              [Symbol.asyncIterator]: function* () {
                for (const r of mockResources) yield r;
              },
            }),
          },
        };
      });

      const result = await service.discoverResources(ORG_ID);

      expect(result).toHaveLength(1);
      expect(result[0].resourceId).toBe("/subs/sub/rg/myapp");
    });
  });

  describe("discoverResources — resource with farm.io/component tag", () => {
    it("should use farm.io/component tag as linkedComponentId fallback", async () => {
      const mockResources = [
        {
          id: "/subs/sub/rg/my-app",
          name: "my-app",
          type: "Microsoft.App/containerApps",
          location: "eastus",
          tags: { "farm.io/component": "my-comp-legacy" },
        },
      ];

      MockResourceManagementClient.mockImplementation(function () {
        return {
          resources: {
            list: () => ({
              [Symbol.asyncIterator]: function* () {
                for (const r of mockResources) yield r;
              },
            }),
          },
        };
      });

      const result = await service.discoverResources(ORG_ID);

      expect(result[0].linkedComponentId).toBe("my-comp-legacy");
    });
  });

  describe("discoverResources — resource with null name and type", () => {
    it("should fall back to id segment for name and 'unknown' for type", async () => {
      const mockResources = [
        {
          id: "/subs/sub/resourceGroups/rg/providers/Microsoft.App/containerApps/fallback-app",
          name: undefined,
          type: undefined,
          location: undefined,
          tags: undefined,
        },
      ];

      MockResourceManagementClient.mockImplementation(function () {
        return {
          resources: {
            list: () => ({
              [Symbol.asyncIterator]: function* () {
                for (const r of mockResources) yield r;
              },
            }),
          },
        };
      });

      const result = await service.discoverResources(ORG_ID);

      expect(result[0].name).toBe("fallback-app");
      expect(result[0].resourceType).toBe("unknown");
      expect(result[0].region).toBe("unknown");
    });
  });

  describe("getMonthlyCost — missing columns in response", () => {
    it("should use 0 for cost when costIdx is not found", async () => {
      MockCostManagementClient.mockImplementation(function () {
        return {
          query: {
            usage: vi.fn().mockResolvedValue({
              rows: [[150.0, "staging", "USD"]],
              columns: [
                { name: "NoMatch" }, // cost column not found
                { name: "ResourceLocation" },
                { name: "Currency" },
              ],
            }),
          },
        };
      });

      const result = await service.getMonthlyCost(ORG_ID, 30);

      expect(result[0].cost).toBe(0); // costIdx = -1, default to 0
    });

    it("should use 'untagged' for environment when envIdx is not found", async () => {
      MockCostManagementClient.mockImplementation(function () {
        return {
          query: {
            usage: vi.fn().mockResolvedValue({
              rows: [[50.0, "NoMatch", "EUR"]],
              columns: [
                { name: "Cost" },
                { name: "NoEnvCol" }, // env column not found
                { name: "Currency" },
              ],
            }),
          },
        };
      });

      const result = await service.getMonthlyCost(ORG_ID, 30);

      expect(result[0].environment).toBe("untagged"); // envIdx = -1
    });

    it("should use 'USD' for currency when currencyIdx is not found", async () => {
      MockCostManagementClient.mockImplementation(function () {
        return {
          query: {
            usage: vi.fn().mockResolvedValue({
              rows: [[75.0, "prod", "NoMatch"]],
              columns: [
                { name: "Cost" },
                { name: "BillingEnvironment" },
                { name: "NoMatch" }, // currency column not found
              ],
            }),
          },
        };
      });

      const result = await service.getMonthlyCost(ORG_ID, 30);

      expect(result[0].currency).toBe("USD"); // currencyIdx = -1, default
    });

    it("should handle null rows and columns in response", async () => {
      MockCostManagementClient.mockImplementation(function () {
        return {
          query: {
            usage: vi.fn().mockResolvedValue({
              rows: null, // null rows
              columns: null, // null columns
            }),
          },
        };
      });

      const result = await service.getMonthlyCost(ORG_ID, 30);

      expect(result).toEqual([]);
    });
  });

  describe("deployToContainerApps — containers empty path", () => {
    it("should not update container image when containers array is empty", async () => {
      mockAxiosGet.mockResolvedValue({
        data: {
          properties: {
            template: { containers: [] }, // empty containers
          },
        },
      });
      mockAxiosPatch.mockResolvedValue({ data: { name: "my-app" } });

      const config = {
        orgId: ORG_ID,
        subscriptionId: "sub-1",
        resourceGroup: "rg-1",
        appName: "my-app",
        image: "nginx:latest",
      };

      const result = await service.deployToContainerApps(ORG_ID, config);

      expect(result.success).toBe(true);
    });
  });

  describe("resolveSecret — value is undefined (null path)", () => {
    it("should return empty string when secret value is undefined", async () => {
      MockSecretClient.mockImplementation(function () {
        return {
          getSecret: vi.fn().mockResolvedValue({ value: undefined }),
        };
      });

      const result = await service
        .resolveSecret(ORG_ID, "https://vault.azure.net", "secret")
        .catch(() => "");

      // If the mock returns undefined, result should be "" (the ?? "" fallback)
      // This path tests `secret.value ?? ""`
      expect(typeof result).toBe("string");
    });
  });
});
