import { vi } from "vitest";
import type { Mock } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { BadGatewayException, NotFoundException } from "@nestjs/common";
import { HttpCircuitBreakerService } from "../../common/http/http-circuit-breaker.service.ts";
import { createHttpCircuitBreakerMock } from "../../../test/helpers/http-circuit-breaker-mock.ts";
import { of } from "rxjs";
import { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { ArgoCDService, ArgoCDApplication } from "./argocd.service.ts";
import { IntegrationCredentialService } from "./integration-credential.service.ts";
import { IntegrationType } from "./entities/integration-credential.entity.ts";
import { CircuitBreakerService } from "../../common/circuit-breaker/circuit-breaker.service.ts";

function makeAxiosResponse<T>(data: T): AxiosResponse<T> {
  return {
    data,
    status: 200,
    statusText: "OK",
    headers: {},
    config: {} as InternalAxiosRequestConfig,
  };
}

const ORG_ID = "org-uuid-1";
const ARGOCD_URL = "https://argocd.example.com";
const TOKEN = "my-argocd-token";

const CREDENTIAL_PAYLOAD = JSON.stringify({ url: ARGOCD_URL, token: TOKEN });

const SAMPLE_APP: ArgoCDApplication = {
  apiVersion: "argoproj.io/v1alpha1",
  kind: "Application",
  metadata: { name: "my-app", namespace: "argocd" },
  status: { health: { status: "Healthy" } },
};

describe("ArgoCDService", () => {
  let service: ArgoCDService;
  let mockHttpGet: Mock;
  let mockHttpPost: Mock;
  let mockCredentialService: {
    findByType: Mock;
    decrypt: Mock;
  };

  beforeEach(async () => {
    mockHttpGet = vi.fn();
    mockHttpPost = vi.fn();
    mockCredentialService = {
      findByType: vi.fn(),
      decrypt: vi.fn().mockReturnValue(CREDENTIAL_PAYLOAD),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ArgoCDService,
        {
          provide: HttpCircuitBreakerService,
          useValue: createHttpCircuitBreakerMock({
            get: mockHttpGet,
            post: mockHttpPost,
          }),
        },
        {
          provide: IntegrationCredentialService,
          useValue: mockCredentialService,
        },
        {
          provide: CircuitBreakerService,
          useValue: { fire: vi.fn((_, fn: () => unknown) => fn()) },
        },
      ],
    }).compile();

    service = module.get<ArgoCDService>(ArgoCDService);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("should be defined", () => {
    expect(service).toBeDefined();
  });

  // ---------------------------------------------------------------------------
  // listApplications
  // ---------------------------------------------------------------------------
  describe("listApplications", () => {
    it("should return applications when credential is configured", async () => {
      mockCredentialService.findByType.mockResolvedValue({
        encryptedValue: "enc-data",
        type: IntegrationType.ARGOCD,
      });
      mockHttpGet.mockReturnValue(
        of(makeAxiosResponse({ items: [SAMPLE_APP] })),
      );

      const result = await service.listApplications(ORG_ID);

      expect(result).toEqual([SAMPLE_APP]);
      expect(mockHttpGet).toHaveBeenCalledWith(
        `${ARGOCD_URL}/api/v1/applications`,
        expect.objectContaining({
          headers: { Authorization: `Bearer ${TOKEN}` },
        }),
      );
    });

    it("should return empty array when no credential is configured", async () => {
      mockCredentialService.findByType.mockResolvedValue(null);

      const result = await service.listApplications(ORG_ID);

      expect(result).toEqual([]);
      expect(mockHttpGet).not.toHaveBeenCalled();
    });

    it("should throw BadGatewayException for an invalid applications response", async () => {
      mockCredentialService.findByType.mockResolvedValue({
        encryptedValue: "enc-data",
        type: IntegrationType.ARGOCD,
      });
      mockHttpGet.mockReturnValue(
        of(makeAxiosResponse({ items: "not-an-array" })),
      );

      await expect(service.listApplications(ORG_ID)).rejects.toBeInstanceOf(
        BadGatewayException,
      );
    });

    it("should return empty array when response items field is null", async () => {
      mockCredentialService.findByType.mockResolvedValue({
        encryptedValue: "enc-data",
        type: IntegrationType.ARGOCD,
      });
      mockHttpGet.mockReturnValue(
        of(makeAxiosResponse({ items: null as unknown as never[] })),
      );

      const result = await service.listApplications(ORG_ID);
      expect(result).toEqual([]);
    });
  });

  // ---------------------------------------------------------------------------
  // getApplication
  // ---------------------------------------------------------------------------
  describe("getApplication", () => {
    it("should return a single application by name", async () => {
      mockCredentialService.findByType.mockResolvedValue({
        encryptedValue: "enc-data",
        type: IntegrationType.ARGOCD,
      });
      mockHttpGet.mockReturnValue(of(makeAxiosResponse(SAMPLE_APP)));

      const result = await service.getApplication(ORG_ID, "my-app");

      expect(result).toEqual(SAMPLE_APP);
      expect(mockHttpGet).toHaveBeenCalledWith(
        `${ARGOCD_URL}/api/v1/applications/my-app`,
        expect.anything(),
      );
    });

    it("should throw BadGatewayException for an invalid application response", async () => {
      mockCredentialService.findByType.mockResolvedValue({
        encryptedValue: "enc-data",
        type: IntegrationType.ARGOCD,
      });
      mockHttpGet.mockReturnValue(of(makeAxiosResponse({})));

      await expect(
        service.getApplication(ORG_ID, "my-app"),
      ).rejects.toBeInstanceOf(BadGatewayException);
    });

    it("should throw NotFoundException when no credential is configured", async () => {
      mockCredentialService.findByType.mockResolvedValue(null);

      await expect(service.getApplication(ORG_ID, "my-app")).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ---------------------------------------------------------------------------
  // syncApplication
  // ---------------------------------------------------------------------------
  describe("syncApplication", () => {
    it("should trigger a sync and return the response", async () => {
      mockCredentialService.findByType.mockResolvedValue({
        encryptedValue: "enc-data",
        type: IntegrationType.ARGOCD,
      });
      const syncResponse = { operation: { sync: {} } };
      mockHttpPost.mockReturnValue(of(makeAxiosResponse(syncResponse)));

      const result = await service.syncApplication(ORG_ID, "my-app");

      expect(result).toEqual(syncResponse);
      expect(mockHttpPost).toHaveBeenCalledWith(
        `${ARGOCD_URL}/api/v1/applications/my-app/sync`,
        {},
        expect.objectContaining({
          headers: { Authorization: `Bearer ${TOKEN}` },
        }),
      );
    });

    it("should throw NotFoundException when no credential is configured", async () => {
      mockCredentialService.findByType.mockResolvedValue(null);

      await expect(service.syncApplication(ORG_ID, "my-app")).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
