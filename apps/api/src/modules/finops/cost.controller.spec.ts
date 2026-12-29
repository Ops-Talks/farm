import { vi } from "vitest";
import type { Mock } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import { NotFoundException } from "@nestjs/common";
import { HttpCircuitBreakerService } from "../../common/http/http-circuit-breaker.service.ts";
import { of, throwError } from "rxjs";
import { ConfigService } from "@nestjs/config";
import { CostController } from "./cost.controller.ts";
import { OpenCostService } from "./open-cost.service.ts";
import { Component } from "../catalog/entities/component.entity.ts";
import { ActualCost } from "./entities/actual-cost.entity.ts";
import { Team } from "../teams/entities/team.entity.ts";
import type { RequestWithOrg } from "../../common/interfaces/request-with-org.interface.ts";
import { OrgRequiredGuard } from "../../common/guards/org-required.guard.ts";
import { configuration } from "../../config/configuration.ts";

/**
 * Unit tests for CostController.
 */
describe("CostController", () => {
  let controller: CostController;

  const mockComponentRepo = {
    findOne: vi.fn(),
    find: vi.fn(),
    createQueryBuilder: vi.fn(),
  };
  const mockActualCostRepo = {
    find: vi.fn(),
    createQueryBuilder: vi.fn(),
  };
  const mockTeamRepo = {
    findOne: vi.fn(),
  };
  let mockHttpService: { head: Mock };
  let mockConfigGet: Mock;

  const mockOpenCostService = {
    getAllocation: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    mockConfigGet = vi.fn((key: string) =>
      key === "opencost.url" ? "http://localhost:9090" : undefined,
    );

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CostController],
      providers: [
        {
          provide: HttpCircuitBreakerService,
          useValue: {
            get: vi.fn(),
            post: vi.fn(),
            put: vi.fn(),
            delete: vi.fn(),
            patch: vi.fn(),
            head: vi.fn(),
          },
        },
        { provide: OpenCostService, useValue: mockOpenCostService },
        {
          provide: ConfigService,
          useValue: { get: mockConfigGet },
        },
        { provide: getRepositoryToken(Component), useValue: mockComponentRepo },
        {
          provide: getRepositoryToken(ActualCost),
          useValue: mockActualCostRepo,
        },
        { provide: getRepositoryToken(Team), useValue: mockTeamRepo },
      ],
    })
      .overrideGuard(OrgRequiredGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<CostController>(CostController);
    mockHttpService = module.get(HttpCircuitBreakerService);
  });

  // -------------------------------------------------------------------------
  describe("getActualCost()", () => {
    it("throws NotFoundException when component does not exist", async () => {
      mockComponentRepo.findOne.mockResolvedValue(null);
      const mockReq = { organizationId: "org-uuid" } as RequestWithOrg;

      await expect(
        controller.getActualCost("missing-id", mockReq),
      ).rejects.toThrow(NotFoundException);
    });

    it("returns sevenDay and thirtyDay allocations", async () => {
      mockComponentRepo.findOne.mockResolvedValue({
        id: "comp-1",
        name: "my-service",
      });
      mockOpenCostService.getAllocation
        .mockResolvedValueOnce({ totalCost: 1.0 })
        .mockResolvedValueOnce({ totalCost: 5.0 });
      const mockReq = { organizationId: "org-uuid" } as RequestWithOrg;

      const result = await controller.getActualCost("comp-1", mockReq);

      expect(result.componentId).toBe("comp-1");
      expect(result.sevenDay).toEqual({ totalCost: 1.0 });
      expect(result.thirtyDay).toEqual({ totalCost: 5.0 });
    });
  });

  // -------------------------------------------------------------------------
  describe("getCostHistory()", () => {
    it("returns mapped records with numeric totalCost", async () => {
      mockComponentRepo.findOne.mockResolvedValue({ id: "comp-1" });
      mockActualCostRepo.find.mockResolvedValue([
        {
          id: "ac-1",
          componentId: "comp-1",
          window: "30d",
          cpuCost: "1.0000",
          memoryCost: "0.5000",
          pvCost: "0.1000",
          networkCost: "0.0500",
          totalCost: "1.6500",
          currency: "USD",
          syncedAt: new Date("2024-01-01"),
          createdAt: new Date("2024-01-01"),
          updatedAt: new Date("2024-01-01"),
        },
      ]);

      const mockReq = { organizationId: "org-uuid" } as RequestWithOrg;
      const result = await controller.getCostHistory("comp-1", mockReq);

      expect(result).toHaveLength(1);
      expect(typeof result[0].totalCost).toBe("number");
      expect(result[0].totalCost).toBeCloseTo(1.65);
      expect(typeof result[0].cpuCost).toBe("number");
    });
  });

  // -------------------------------------------------------------------------
  describe("getTeamCostSummary()", () => {
    it("throws NotFoundException when team does not exist", async () => {
      mockTeamRepo.findOne.mockResolvedValue(null);

      await expect(controller.getTeamCostSummary("missing-id")).rejects.toThrow(
        NotFoundException,
      );
    });

    it("returns zero total when team has no components", async () => {
      mockTeamRepo.findOne.mockResolvedValue({ id: "team-1" });
      mockComponentRepo.find.mockResolvedValue([]);

      const result = await controller.getTeamCostSummary("team-1");

      expect(result.teamId).toBe("team-1");
      expect(result.totalCost).toBe(0);
      expect(result.components).toEqual([]);
    });

    it("returns aggregated total when team has components with costs", async () => {
      mockTeamRepo.findOne.mockResolvedValue({ id: "team-1" });
      mockComponentRepo.find.mockResolvedValue([
        { id: "comp-1" },
        { id: "comp-2" },
      ]);

      const mockSubQb = {
        subQuery: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        addSelect: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
      };
      const mockQb = {
        innerJoin: vi.fn().mockImplementation((subQbFn: unknown) => {
          if (typeof subQbFn === "function")
            (subQbFn as (qb: unknown) => void)(mockSubQb);
          return mockQb;
        }),
        getMany: vi.fn().mockResolvedValue([
          {
            componentId: "comp-1",
            totalCost: "40",
            currency: "USD",
            window: "30d",
          },
          {
            componentId: "comp-2",
            totalCost: "60",
            currency: "USD",
            window: "30d",
          },
        ]),
      };
      mockActualCostRepo.createQueryBuilder.mockReturnValue(mockQb);

      const result = await controller.getTeamCostSummary("team-1");

      expect(result.teamId).toBe("team-1");
      expect(result.totalCost).toBe(100);
      expect(result.components).toHaveLength(2);
      expect(result.components[0].componentId).toBe("comp-1");
    });
  });

  describe("getPlatformCostSummary()", () => {
    const buildSubQbMock = () => ({
      subQuery: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      addSelect: vi.fn().mockReturnThis(),
      from: vi.fn().mockReturnThis(),
      groupBy: vi.fn().mockReturnThis(),
    });

    const buildAcQb = (results: object[]) => {
      const subQb = buildSubQbMock();
      const qb = {
        innerJoin: vi.fn().mockImplementation((subQbFn: unknown) => {
          if (typeof subQbFn === "function")
            (subQbFn as (qb: unknown) => void)(subQb);
          return qb;
        }),
        orderBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        getMany: vi.fn().mockResolvedValue(results),
      };
      return qb;
    };

    it("returns empty array when no actual costs exist", async () => {
      mockActualCostRepo.createQueryBuilder.mockReturnValue(buildAcQb([]));

      const result = await controller.getPlatformCostSummary({ limit: 10 });

      expect(result).toEqual([]);
    });

    it("defaults limit to 10 when omitted", async () => {
      mockActualCostRepo.createQueryBuilder.mockReturnValue(buildAcQb([]));

      const result = await controller.getPlatformCostSummary();

      expect(result).toEqual([]);
    });

    it("returns results with budgetUsd from component table", async () => {
      mockActualCostRepo.createQueryBuilder.mockReturnValue(
        buildAcQb([
          {
            componentId: "comp-1",
            totalCost: 50,
            currency: "USD",
            syncedAt: new Date("2024-01-01"),
          },
        ]),
      );

      const mockCompQb = {
        select: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getMany: vi
          .fn()
          .mockResolvedValue([{ id: "comp-1", costBudgetUsd: 100 }]),
      };
      mockComponentRepo.createQueryBuilder.mockReturnValue(mockCompQb);

      const result = await controller.getPlatformCostSummary({ limit: 10 });

      expect(result).toHaveLength(1);
      expect(result[0].budgetUsd).toBe(100);
      expect(result[0].totalCost).toBe(50);
    });

    it("returns null budgetUsd when component has no budget set", async () => {
      mockActualCostRepo.createQueryBuilder.mockReturnValue(
        buildAcQb([
          {
            componentId: "comp-1",
            totalCost: 50,
            currency: "USD",
            syncedAt: new Date("2024-01-01"),
          },
        ]),
      );

      const mockCompQb = {
        select: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getMany: vi
          .fn()
          .mockResolvedValue([{ id: "comp-1", costBudgetUsd: null }]),
      };
      mockComponentRepo.createQueryBuilder.mockReturnValue(mockCompQb);

      const result = await controller.getPlatformCostSummary({ limit: 10 });

      expect(result[0].budgetUsd).toBeNull();
    });
  });

  describe("getAvailability()", () => {
    it("returns available: true when OpenCost health check succeeds", async () => {
      mockHttpService.head.mockReturnValue(
        of({
          data: null,
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );
      const result = await controller.getAvailability();
      expect(result).toEqual({ available: true });
    });

    it("returns available: false with reason when OpenCost returns non-ok status", async () => {
      mockHttpService.head.mockReturnValue(
        of({
          data: null,
          status: 503,
          statusText: "Service Unavailable",
          headers: {},
          config: {},
        }),
      );
      const result = await controller.getAvailability();
      expect(result.available).toBe(false);
      expect(result.reason).toContain("503");
    });

    it("treats an undefined opencost.url config as unavailable", async () => {
      mockConfigGet.mockReturnValue(undefined);

      const result = await controller.getAvailability();

      expect(result).toEqual({
        available: false,
        reason: "OpenCost URL not configured",
      });
    });

    it("uses real configuration factory empty opencost.url without requesting", async () => {
      const previous = process.env.OPENCOST_URL;
      delete process.env.OPENCOST_URL;
      try {
        const realConfig = configuration();
        expect(realConfig.opencost.url).toBe("");
        const getByPath = (
          obj: Record<string, unknown>,
          key: string,
        ): unknown =>
          key.split(".").reduce<unknown>((acc, part) => {
            if (acc && typeof acc === "object") {
              return (acc as Record<string, unknown>)[part];
            }
            return undefined;
          }, obj);
        const module = await Test.createTestingModule({
          controllers: [CostController],
          providers: [
            {
              provide: HttpCircuitBreakerService,
              useValue: { head: vi.fn() },
            },
            { provide: OpenCostService, useValue: mockOpenCostService },
            {
              provide: ConfigService,
              useValue: {
                get: (key: string) => getByPath(realConfig, key),
              },
            },
            {
              provide: getRepositoryToken(Component),
              useValue: mockComponentRepo,
            },
            {
              provide: getRepositoryToken(ActualCost),
              useValue: mockActualCostRepo,
            },
            { provide: getRepositoryToken(Team), useValue: mockTeamRepo },
          ],
        })
          .overrideGuard(OrgRequiredGuard)
          .useValue({ canActivate: () => true })
          .compile();
        const realController = module.get(CostController);
        const realHttp = module.get<{ head: Mock }>(HttpCircuitBreakerService);

        const result = await realController.getAvailability();
        expect(result.available).toBe(false);
        expect(result.reason).toContain("not configured");
        expect(realHttp.head).not.toHaveBeenCalled();
      } finally {
        if (previous === undefined) delete process.env.OPENCOST_URL;
        else process.env.OPENCOST_URL = previous;
      }
    });

    it("returns available: false without a request when opencost.url is unset", async () => {
      mockConfigGet.mockImplementation(() => "");
      const result = await controller.getAvailability();
      expect(result.available).toBe(false);
      expect(result.reason).toContain("not configured");
      expect(mockHttpService.head).not.toHaveBeenCalled();
    });

    it("returns available: false with reason when OpenCost is unreachable", async () => {
      mockHttpService.head.mockReturnValue(
        throwError(() => new Error("ECONNREFUSED")),
      );
      const result = await controller.getAvailability();
      expect(result.available).toBe(false);
      expect(result.reason).toContain("unreachable");
    });
  });
});
