import { vi } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { OrgRequiredGuard } from "../../common/guards/org-required.guard.ts";
import { AlertingController } from "./alerting.controller.ts";
import { AlertingService } from "./alerting.service.ts";
import {
  AlertingRule,
  AlertingSeverity,
} from "./entities/alerting-rule.entity.ts";
import { CreateAlertingRuleDto } from "./dto/create-alerting-rule.dto.ts";
import { ListAlertingRulesQueryDto } from "./dto/list-alerting-rules-query.dto.ts";
import { PaginatedResponseDto } from "../../common/dto/index.ts";
import type { RequestWithOrg } from "../../common/interfaces/request-with-org.interface.ts";

const ORG_ID = "org-uuid-1";
const mockRequest: RequestWithOrg = { organizationId: ORG_ID };

describe("AlertingController", () => {
  let controller: AlertingController;

  const mockRule: AlertingRule = {
    id: "rule-uuid-1",
    name: "high-error-rate",
    description: "Fires when error rate is high",
    query: "sum(rate(http_requests_total[5m])) > 0.05",
    duration: "5m",
    severity: AlertingSeverity.WARNING,
    componentId: "comp-uuid-1",
    environmentId: "env-uuid-1",
    labels: { team: "platform" },
    annotations: { summary: "High error rate" },
    enabled: true,
    organizationId: ORG_ID,
    createdAt: new Date("2024-01-01T00:00:00Z"),
    updatedAt: new Date("2024-01-01T00:00:00Z"),
  };

  const mockService = {
    create: vi.fn().mockResolvedValue(mockRule),
    findAll: vi.fn().mockResolvedValue([[mockRule], 1]),
    findOne: vi.fn().mockResolvedValue(mockRule),
    update: vi.fn().mockResolvedValue(mockRule),
    remove: vi.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AlertingController],
      providers: [{ provide: AlertingService, useValue: mockService }],
    })
      .overrideGuard(OrgRequiredGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<AlertingController>(AlertingController);
    vi.clearAllMocks();
  });

  it("should be defined", () => {
    expect(controller).toBeDefined();
  });

  describe("create", () => {
    it("should create and return an alerting rule scoped to request org", async () => {
      const dto: CreateAlertingRuleDto = {
        name: "high-error-rate",
        query: "sum(rate(http_requests_total[5m])) > 0.05",
        duration: "5m",
        severity: AlertingSeverity.WARNING,
      };
      mockService.create.mockResolvedValue(mockRule);

      const result = await controller.create(dto, mockRequest);

      expect(result).toEqual(mockRule);
      expect(mockService.create).toHaveBeenCalledWith(dto, ORG_ID);
    });
  });

  describe("findAll", () => {
    it("should return a paginated response scoped to request org", async () => {
      mockService.findAll.mockResolvedValue([[mockRule], 1]);

      const query = new ListAlertingRulesQueryDto();
      const result = await controller.findAll(query, mockRequest);

      expect(result).toBeInstanceOf(PaginatedResponseDto);
      expect(result.data).toEqual([mockRule]);
      expect(result.total).toBe(1);
      expect(mockService.findAll).toHaveBeenCalledWith(query, ORG_ID);
    });

    it("should use skip=0 and take=20 defaults when query properties are undefined", async () => {
      mockService.findAll.mockResolvedValue([[mockRule], 1]);

      const result = await controller.findAll(
        {
          skip: undefined,
          take: undefined,
        },
        mockRequest,
      );

      expect(result).toBeInstanceOf(PaginatedResponseDto);
      expect(result.skip).toBe(0);
      expect(result.take).toBe(20);
    });
  });

  describe("findOne", () => {
    it("should return a single rule scoped to request org", async () => {
      mockService.findOne.mockResolvedValue(mockRule);

      const result = await controller.findOne("rule-uuid-1", mockRequest);

      expect(result).toEqual(mockRule);
      expect(mockService.findOne).toHaveBeenCalledWith("rule-uuid-1", ORG_ID);
    });
  });

  describe("update", () => {
    it("should update and return the rule scoped to request org", async () => {
      const updated = { ...mockRule, duration: "10m" };
      mockService.update.mockResolvedValue(updated);

      const result = await controller.update(
        "rule-uuid-1",
        { duration: "10m" },
        mockRequest,
      );

      expect(result.duration).toBe("10m");
      expect(mockService.update).toHaveBeenCalledWith("rule-uuid-1", ORG_ID, {
        duration: "10m",
      });
    });
  });

  describe("remove", () => {
    it("should call service remove scoped to request org", async () => {
      await controller.remove("rule-uuid-1", mockRequest);
      expect(mockService.remove).toHaveBeenCalledWith("rule-uuid-1", ORG_ID);
    });
  });
});
