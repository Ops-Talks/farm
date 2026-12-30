import { vi } from "vitest";
import type { Mock } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { NotFoundException } from "@nestjs/common";
import { AzureDevOpsService } from "./azure-devops.service.ts";
import { IntegrationCredentialService } from "./integration-credential.service.ts";
import { IntegrationType } from "./entities/integration-credential.entity.ts";
import { CircuitBreakerService } from "../../common/circuit-breaker/circuit-breaker.service.ts";
import { HttpCircuitBreakerService } from "../../common/http/http-circuit-breaker.service.ts";
import { of } from "rxjs";

describe("AzureDevOpsService", () => {
  let service: AzureDevOpsService;
  let httpService: { get: Mock; post: Mock };

  const mockCredentialService = {
    findByType: vi.fn(),
    decrypt: vi.fn(),
  };

  const encryptedCredential = {
    id: "cred-2",
    orgId: "org-1",
    type: IntegrationType.AZURE_DEVOPS,
    encryptedValue: "encrypted-blob",
    name: "ado-cred",
    metadata: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AzureDevOpsService,
        {
          provide: IntegrationCredentialService,
          useValue: mockCredentialService,
        },
        {
          provide: CircuitBreakerService,
          useValue: { fire: vi.fn((_, fn: () => unknown) => fn()) },
        },
        {
          provide: HttpCircuitBreakerService,
          useValue: {
            get: vi.fn(),
            post: vi.fn(),
            put: vi.fn(),
            delete: vi.fn(),
            patch: vi.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<AzureDevOpsService>(AzureDevOpsService);
    httpService = module.get(HttpCircuitBreakerService);
  });

  it("should be defined", () => {
    expect(service).toBeDefined();
  });

  describe("listPipelines()", () => {
    it("throws NotFoundException when credential is not found", async () => {
      mockCredentialService.findByType.mockResolvedValue(null);

      await expect(service.listPipelines("org-1")).rejects.toThrow(
        NotFoundException,
      );
      expect(mockCredentialService.findByType).toHaveBeenCalledWith(
        "org-1",
        IntegrationType.AZURE_DEVOPS,
      );
    });

    it("returns mapped pipeline runs on success", async () => {
      mockCredentialService.findByType.mockResolvedValue(encryptedCredential);
      mockCredentialService.decrypt.mockReturnValue(
        JSON.stringify({
          token: "ado-token",
          organization: "my-org",
          project: "my-project",
        }),
      );

      const mockRun = {
        id: 10,
        buildNumber: "20240101.1",
        status: "completed",
        result: "succeeded",
        startTime: "2024-01-01T00:00:00Z",
        finishTime: "2024-01-01T01:00:00Z",
        queueTime: "2024-01-01T00:00:00Z",
        definition: { id: 5, name: "Build Pipeline" },
      };

      httpService.get.mockReturnValue(
        of({
          data: { value: [mockRun] },
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );

      const result = await service.listPipelines("org-1");

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        id: 10,
        name: "Build Pipeline",
        state: "completed",
        result: "succeeded",
        pipeline: { id: 5, name: "Build Pipeline" },
      });
    });

    it("returns empty array when Azure DevOps API returns non-ok status", async () => {
      mockCredentialService.findByType.mockResolvedValue(encryptedCredential);
      mockCredentialService.decrypt.mockReturnValue(
        JSON.stringify({
          token: "ado-token",
          organization: "my-org",
          project: "my-project",
        }),
      );

      httpService.get.mockReturnValue(
        of({
          data: {},
          status: 401,
          statusText: "Unauthorized",
          headers: {},
          config: {},
        }),
      );

      const result = await service.listPipelines("org-1");

      expect(result).toEqual([]);
    });

    it("uses Basic auth with empty username and token as password", async () => {
      mockCredentialService.findByType.mockResolvedValue(encryptedCredential);
      mockCredentialService.decrypt.mockReturnValue(
        JSON.stringify({
          token: "my-pat",
          organization: "my-org",
          project: "my-project",
        }),
      );

      httpService.get.mockReturnValue(
        of({
          data: { value: [] },
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );

      await service.listPipelines("org-1");

      const expectedAuth = "Basic " + Buffer.from(":my-pat").toString("base64");
      expect(httpService.get).toHaveBeenCalledWith(
        "azure-devops",
        expect.stringContaining(
          "dev.azure.com/my-org/my-project/_apis/build/builds",
        ),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: expectedAuth,
          }) as unknown,
        }),
      );
    });

    it("returns empty array when API response has no value property", async () => {
      mockCredentialService.findByType.mockResolvedValue(encryptedCredential);
      mockCredentialService.decrypt.mockReturnValue(
        JSON.stringify({
          token: "ado-token",
          organization: "my-org",
          project: "my-project",
        }),
      );

      // Response with no value field — exercises the `data.value ?? []` right branch.
      httpService.get.mockReturnValue(
        of({
          data: {},
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );

      const result = await service.listPipelines("org-1");
      expect(result).toEqual([]);
    });

    it("falls back to default values when pipeline run fields are missing", async () => {
      mockCredentialService.findByType.mockResolvedValue(encryptedCredential);
      mockCredentialService.decrypt.mockReturnValue(
        JSON.stringify({
          token: "ado-token",
          organization: "my-org",
          project: "my-project",
        }),
      );

      // Build entry with missing fields to exercise fallback branches.
      const sparseRun = { id: 5 };

      httpService.get.mockReturnValue(
        of({
          data: { value: [sparseRun] },
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );

      const result = await service.listPipelines("org-1");

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        id: 5,
        name: "",
        state: "unknown",
        result: null,
        createdDate: "",
        finishedDate: null,
      });
    });
  });
});
