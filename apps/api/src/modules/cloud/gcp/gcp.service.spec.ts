import { vi } from "vitest";
import type { Mock } from "vitest";
// ---------------------------------------------------------------------------
// Mock google-auth-library — factory must not reference outer const variables
// because vi.mock() is hoisted above const declarations.
// ---------------------------------------------------------------------------
vi.mock("google-auth-library", () => {
  const mockGetAccessToken = vi.fn().mockResolvedValue("mock-token");
  const MockGoogleAuth = vi.fn().mockImplementation(function () {
    return {
      getAccessToken: mockGetAccessToken,
    };
  });
  (
    MockGoogleAuth as unknown as { _mockGetAccessToken: Mock }
  )._mockGetAccessToken = mockGetAccessToken;
  return { GoogleAuth: MockGoogleAuth };
});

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
import { BadRequestException } from "@nestjs/common";
import { GcpService } from "./gcp.service.ts";
import { IntegrationCredentialService } from "../../integrations/integration-credential.service.ts";
import { IntegrationType } from "../../integrations/entities/integration-credential.entity.ts";

import { GoogleAuth } from "google-auth-library";
import axios from "axios";

const mockAxiosGet = axios.get as Mock;
const mockAxiosPatch = axios.patch as Mock;
const MockGoogleAuth = GoogleAuth as Mock;

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------
const ORG_ID = "org-uuid-gcp";
const CREDENTIAL_PAYLOAD = JSON.stringify({
  serviceAccountJson: JSON.stringify({
    type: "service_account",
    project_id: "my-project",
  }),
  projectId: "my-project",
});

const mockCredentialService = {
  findByType: vi.fn(),
  decrypt: vi.fn(),
};

describe("GcpService", () => {
  let service: GcpService;

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GcpService,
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

    service = module.get<GcpService>(GcpService);
    mockCredentialService.findByType.mockResolvedValue({
      encryptedValue: "enc",
      type: IntegrationType.GCP_SERVICE_ACCOUNT,
    });
    mockCredentialService.decrypt.mockReturnValue(CREDENTIAL_PAYLOAD);
    MockGoogleAuth.mockImplementation(function () {
      return {
        getAccessToken: vi.fn().mockResolvedValue("mock-token"),
      };
    });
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
    it("should return resources filtered by farm_component label", async () => {
      mockAxiosGet.mockResolvedValue({
        status: 200,
        data: {
          assets: [
            {
              name: "projects/my-project/global/cloudRunServices/my-svc",
              assetType: "run.googleapis.com/Service",
              resource: {
                data: {
                  name: "my-svc",
                  location: "us-central1",
                  labels: { farm_component: "my-comp" },
                },
              },
            },
            {
              name: "projects/my-project/global/cloudRunServices/untagged-svc",
              assetType: "run.googleapis.com/Service",
              resource: {
                data: {
                  name: "untagged-svc",
                  location: "us-central1",
                  labels: {},
                },
              },
            },
          ],
        },
      });

      const result = await service.discoverResources(ORG_ID);

      expect(result).toHaveLength(1);
      expect(result[0].provider).toBe("gcp");
      expect(result[0].linkedComponentId).toBe("my-comp");
    });

    it("should return empty array when credentials are not configured", async () => {
      mockCredentialService.findByType.mockResolvedValue(null);

      const result = await service.discoverResources(ORG_ID);

      expect(result).toEqual([]);
      expect(mockAxiosGet).not.toHaveBeenCalled();
    });

    it("should return empty array when API throws", async () => {
      mockAxiosGet.mockRejectedValue(new Error("API error"));

      const result = await service.discoverResources(ORG_ID);

      expect(result).toEqual([]);
    });

    it("should return empty array for an invalid assets response", async () => {
      mockAxiosGet.mockResolvedValue({
        status: 200,
        data: {
          assets: [{ name: 123, assetType: "run.googleapis.com/Service" }],
        },
      });

      const result = await service.discoverResources(ORG_ID);

      expect(result).toEqual([]);
    });
  });

  // ---------------------------------------------------------------------------
  // getMonthlyCost
  // ---------------------------------------------------------------------------
  describe("getMonthlyCost", () => {
    it("should return placeholder cost entry when billing API is accessible", async () => {
      mockAxiosGet.mockResolvedValue({
        status: 200,
        data: { services: [{ displayName: "Cloud Run" }] },
      });

      const result = await service.getMonthlyCost(ORG_ID, 30);

      expect(result).toHaveLength(1);
      expect(result[0].environment).toBe("default");
    });

    it("should return empty array when credentials are not configured", async () => {
      mockCredentialService.findByType.mockResolvedValue(null);

      const result = await service.getMonthlyCost(ORG_ID, 30);

      expect(result).toEqual([]);
    });

    it("should return empty array when API throws", async () => {
      mockAxiosGet.mockRejectedValue(new Error("Billing API error"));

      const result = await service.getMonthlyCost(ORG_ID, 30);

      expect(result).toEqual([]);
    });

    it("should return empty array for an invalid services response", async () => {
      mockAxiosGet.mockResolvedValue({
        status: 200,
        data: { services: [{ displayName: 42 }] },
      });

      const result = await service.getMonthlyCost(ORG_ID, 30);

      expect(result).toEqual([]);
    });
  });

  // ---------------------------------------------------------------------------
  // deployToCloudRun
  // ---------------------------------------------------------------------------
  describe("deployToCloudRun", () => {
    it("should return success when Cloud Run PATCH succeeds", async () => {
      mockAxiosPatch.mockResolvedValue({
        data: { name: "projects/p/operations/op-123" },
      });

      const result = await service.deployToCloudRun(ORG_ID, {
        service: "my-service",
        region: "us-central1",
        image: "gcr.io/my-project/my-image:latest",
      });

      expect(result.success).toBe(true);
      expect(result.output).toContain("my-service");
    });

    it("should return failure when credentials are not configured", async () => {
      mockCredentialService.findByType.mockResolvedValue(null);

      const result = await service.deployToCloudRun(ORG_ID, {
        service: "svc",
        region: "us-central1",
        image: "img:latest",
      });

      expect(result.success).toBe(false);
    });

    it("should return failure when API throws", async () => {
      mockAxiosPatch.mockRejectedValue(new Error("Service not found"));

      const result = await service.deployToCloudRun(ORG_ID, {
        service: "svc",
        region: "us-central1",
        image: "img:latest",
      });

      expect(result.success).toBe(false);
      expect(result.output).toContain("Service not found");
    });

    it("should return failure when region creates disallowed GCP domain", async () => {
      const result = await service.deployToCloudRun(ORG_ID, {
        service: "svc",
        region: "evil.com?",
        image: "img:latest",
      });

      expect(result.success).toBe(false);
      expect(result.output).toContain("GCP domain not allowed");
      expect(result.output).toContain("evil.com");
      expect(mockAxiosPatch).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // resolveSecret
  // ---------------------------------------------------------------------------
  describe("resolveSecret", () => {
    it("should return decoded secret value", async () => {
      const secretValue = "my-secret-value";
      const encoded = Buffer.from(secretValue).toString("base64");
      mockAxiosGet.mockResolvedValue({
        data: { payload: { data: encoded } },
      });

      const result = await service.resolveSecret(
        ORG_ID,
        "gcp:projects/my-project/secrets/my-secret/versions/latest",
      );

      expect(result).toBe(secretValue);
    });

    it("should strip gcp: prefix from the ref path", async () => {
      mockAxiosGet.mockResolvedValue({
        data: { payload: { data: Buffer.from("val").toString("base64") } },
      });

      await service.resolveSecret(
        ORG_ID,
        "gcp:projects/my-project/secrets/my-secret/versions/1",
      );

      expect(mockAxiosGet).toHaveBeenCalledWith(
        expect.stringContaining("projects/my-project/secrets/my-secret"),
        expect.anything(),
      );
    });

    it("should throw when credentials are not configured", async () => {
      mockCredentialService.findByType.mockResolvedValue(null);

      await expect(
        service.resolveSecret(
          ORG_ID,
          "gcp:projects/my-project/secrets/my-secret/versions/1",
        ),
      ).rejects.toThrow("not configured");
    });

    it("should throw when ref does not start with gcp:projects/", async () => {
      await expect(
        service.resolveSecret(ORG_ID, "gcp:my-project/secrets/s/versions/1"),
      ).rejects.toThrow(BadRequestException);
    });

    it("should throw when ref has wrong number of path segments", async () => {
      await expect(
        service.resolveSecret(
          ORG_ID,
          "gcp:projects/my-project/secrets/my-secret/versions",
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it("should throw when project ID is a dot-segment traversal sequence (..)", async () => {
      await expect(
        service.resolveSecret(
          ORG_ID,
          "gcp:projects/../secrets/my-secret/versions/latest",
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it("should throw when secret name contains dots", async () => {
      await expect(
        service.resolveSecret(
          ORG_ID,
          "gcp:projects/my-project/secrets/my.secret/versions/latest",
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it("should throw when version is not a number or 'latest'", async () => {
      await expect(
        service.resolveSecret(
          ORG_ID,
          "gcp:projects/my-project/secrets/my-secret/versions/v1.2",
        ),
      ).rejects.toThrow(BadRequestException);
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
  });
});

// ---------------------------------------------------------------------------
// GcpService — additional branch coverage
// ---------------------------------------------------------------------------

describe("GcpService — additional branches", () => {
  let service: GcpService;
  let mockCredentialService: { findByType: Mock; decrypt: Mock };

  const ORG_ID_2 = "org-uuid-gcp-2";

  beforeEach(async () => {
    mockCredentialService = {
      findByType: vi.fn().mockResolvedValue({
        id: "cred-1",
        encryptedValue: "encrypted",
      }),
      decrypt: vi.fn().mockReturnValue(
        JSON.stringify({
          type: "service_account",
          project_id: "my-project",
          private_key_id: "key-123",
          private_key:
            "-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA0Z3VS5JJcds3xHn\n-----END RSA PRIVATE KEY-----\n",
          client_email: "sa@my-project.iam.gserviceaccount.com",
          client_id: "123456",
          auth_uri: "https://accounts.google.com/o/oauth2/auth",
          token_uri: "https://oauth2.googleapis.com/token",
        }),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GcpService,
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

    service = module.get<GcpService>(GcpService);
  });

  afterEach(() => vi.clearAllMocks());

  describe("getMonthlyCost — non-200 response", () => {
    it("should return empty array when billing API returns non-200 status", async () => {
      mockAxiosGet.mockResolvedValue({ status: 403, data: {} });

      const result = await service.getMonthlyCost(ORG_ID_2, 30);

      expect(result).toEqual([]);
    });
  });
});
