import { vi } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { OrgRequiredGuard } from "../../common/guards/org-required.guard.ts";
import { CloudResourceController } from "./cloud-resource.controller.ts";
import { CloudResourceService } from "./cloud-resource.service.ts";
import { CloudCostService } from "./cloud-cost.service.ts";
import { CloudSecretsService } from "./cloud-secrets.service.ts";
import { CloudResource } from "./interfaces/cloud-resource.interface.ts";
import { DiscoverResourcesDto } from "./dto/discover-resources.dto.ts";
import { CloudCostDto } from "./dto/cloud-cost.dto.ts";
import { ResolveSecretDto } from "./dto/resolve-secret.dto.ts";
import type { RequestWithOrg } from "../../common/interfaces/request-with-org.interface.ts";

const ORG_ID = "org-uuid-ctrl";
const mockRequest: RequestWithOrg = { organizationId: ORG_ID };

const mockResource: CloudResource = {
  provider: "aws",
  resourceId: "arn:aws:ecs:us-east-1:123:service/cluster/svc",
  resourceType: "ecs:service",
  name: "svc",
  region: "us-east-1",
  tags: { "farm:component": "my-comp" },
  linkedComponentId: "my-comp",
};

const mockCloudResourceService = {
  discoverAll: vi.fn(),
  discoverByProvider: vi.fn(),
  listConnectedProviders: vi.fn(),
};

const mockCloudCostService = {
  getAggregatedCost: vi.fn(),
};

const mockCloudSecretsService = {
  resolve: vi.fn(),
};

describe("CloudResourceController", () => {
  let controller: CloudResourceController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CloudResourceController],
      providers: [
        { provide: CloudResourceService, useValue: mockCloudResourceService },
        { provide: CloudCostService, useValue: mockCloudCostService },
        { provide: CloudSecretsService, useValue: mockCloudSecretsService },
      ],
    })
      .overrideGuard(OrgRequiredGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<CloudResourceController>(CloudResourceController);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("should be defined", () => {
    expect(controller).toBeDefined();
  });

  describe("discoverResources", () => {
    it("should return all resources for the request organization when no provider is specified", async () => {
      mockCloudResourceService.discoverAll.mockResolvedValue([mockResource]);
      const query: DiscoverResourcesDto = {};

      const result = await controller.discoverResources(query, mockRequest);

      expect(result).toEqual([mockResource]);
      expect(mockCloudResourceService.discoverAll).toHaveBeenCalledWith(ORG_ID);
    });

    it("should filter by provider when provider is specified", async () => {
      mockCloudResourceService.discoverByProvider.mockResolvedValue([
        mockResource,
      ]);
      const query: DiscoverResourcesDto = { provider: "aws" };

      const result = await controller.discoverResources(query, mockRequest);

      expect(result).toEqual([mockResource]);
      expect(mockCloudResourceService.discoverByProvider).toHaveBeenCalledWith(
        ORG_ID,
        "aws",
      );
    });

    it("should return empty array when service is not available", async () => {
      const module: TestingModule = await Test.createTestingModule({
        controllers: [CloudResourceController],
      })
        .overrideGuard(OrgRequiredGuard)
        .useValue({ canActivate: () => true })
        .compile();
      const ctrl = module.get<CloudResourceController>(CloudResourceController);

      const result = await ctrl.discoverResources({}, mockRequest);

      expect(result).toEqual([]);
    });
  });

  describe("getCost", () => {
    it("should return aggregated cost data for the request organization", async () => {
      const costData = [
        {
          provider: "aws",
          entries: [{ environment: "prod", cost: 100, currency: "USD" }],
        },
      ];
      mockCloudCostService.getAggregatedCost.mockResolvedValue(costData);
      const query: CloudCostDto = { days: 30 };

      const result = await controller.getCost(query, mockRequest);

      expect(result).toEqual(costData);
      expect(mockCloudCostService.getAggregatedCost).toHaveBeenCalledWith(
        ORG_ID,
        30,
      );
    });

    it("should default to 30 days when days is not specified", async () => {
      mockCloudCostService.getAggregatedCost.mockResolvedValue([]);
      const query: CloudCostDto = {};

      await controller.getCost(query, mockRequest);

      expect(mockCloudCostService.getAggregatedCost).toHaveBeenCalledWith(
        ORG_ID,
        30,
      );
    });

    it("should return empty array when cost service is not available", async () => {
      const module: TestingModule = await Test.createTestingModule({
        controllers: [CloudResourceController],
      })
        .overrideGuard(OrgRequiredGuard)
        .useValue({ canActivate: () => true })
        .compile();
      const ctrl = module.get<CloudResourceController>(CloudResourceController);

      const result = await ctrl.getCost({}, mockRequest);

      expect(result).toEqual([]);
    });
  });

  describe("resolveSecret", () => {
    it("should resolve and return the secret value for the request organization", async () => {
      mockCloudSecretsService.resolve.mockResolvedValue("resolved-secret");
      const dto: ResolveSecretDto = {
        ref: "arn:aws:secretsmanager:us-east-1:123456789012:secret:my-secret",
      };

      const result = await controller.resolveSecret(dto, mockRequest);

      expect(result).toEqual({ value: "resolved-secret" });
      expect(mockCloudSecretsService.resolve).toHaveBeenCalledWith(
        dto.ref,
        ORG_ID,
      );
    });

    it("should throw when secrets service is not available", async () => {
      const module: TestingModule = await Test.createTestingModule({
        controllers: [CloudResourceController],
      })
        .overrideGuard(OrgRequiredGuard)
        .useValue({ canActivate: () => true })
        .compile();
      const ctrl = module.get<CloudResourceController>(CloudResourceController);

      await expect(
        ctrl.resolveSecret(
          {
            ref: "arn:aws:secretsmanager:us-east-1:123:secret:s",
          },
          mockRequest,
        ),
      ).rejects.toThrow("not available");
    });
  });

  describe("listConnectedProviders", () => {
    it("should return list of connected providers for the request organization", async () => {
      mockCloudResourceService.listConnectedProviders.mockResolvedValue([
        "aws",
        "gcp",
      ]);

      const result = await controller.listConnectedProviders(mockRequest);

      expect(result).toEqual({ providers: ["aws", "gcp"] });
      expect(
        mockCloudResourceService.listConnectedProviders,
      ).toHaveBeenCalledWith(ORG_ID);
    });

    it("should return empty providers when service is not available", async () => {
      const module: TestingModule = await Test.createTestingModule({
        controllers: [CloudResourceController],
      })
        .overrideGuard(OrgRequiredGuard)
        .useValue({ canActivate: () => true })
        .compile();
      const ctrl = module.get<CloudResourceController>(CloudResourceController);

      const result = await ctrl.listConnectedProviders(mockRequest);

      expect(result).toEqual({ providers: [] });
    });
  });
});
