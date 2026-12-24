import { vi } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import { NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { GatewayService } from "../gateway.service.ts";
import { GatewayRoute } from "../entities/gateway-route.entity.ts";
import { ApiHealthCheck } from "../entities/api-health-check.entity.ts";
import { GATEWAY_ADAPTERS } from "../gateway.constants.ts";
import { GatewayType } from "../enums/gateway-type.enum.ts";
import { HealthStatus } from "../enums/health-status.enum.ts";
import { EventsGateway } from "../../../common/events/events.gateway.ts";
import {
  GatewayRouteDto,
  GatewayHealthDto,
} from "../interfaces/gateway-adapter.interface.ts";

const mockRoute: GatewayRoute = {
  id: "route-uuid-1",
  externalId: "ext-1",
  name: "Test Route",
  paths: ["/api/test"],
  methods: ["GET"],
  tags: [],
  gatewayType: GatewayType.KONG,
  componentId: null,
  component: null,
  syncedAt: null,
  organizationId: "",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const mockHealthCheck: ApiHealthCheck = {
  id: "health-uuid-1",
  url: "http://example.com",
  status: HealthStatus.UP,
  latencyMs: 42,
  apiSpecId: null,
  apiSpec: null,
  checkedAt: new Date(),
  createdAt: new Date(),
};

const mockRouteRepo = {
  find: vi.fn(),
  findOne: vi.fn(),
  findOneBy: vi.fn(),
  create: vi.fn(),
  save: vi.fn(),
};

const mockHealthCheckRepo = {
  find: vi.fn(),
  findOne: vi.fn(),
  create: vi.fn(),
  save: vi.fn(),
};

const mockRouteDtos: GatewayRouteDto[] = [
  {
    externalId: "ext-1",
    name: "Test Route",
    paths: ["/api/test"],
    methods: ["GET"],
    tags: [],
    gatewayType: GatewayType.KONG,
  },
];

const mockHealthDtos: GatewayHealthDto[] = [
  {
    url: "http://example.com",
    status: HealthStatus.UP,
    latencyMs: 42,
  },
];

const mockAdapter = {
  type: GatewayType.KONG,
  getRoutes: vi.fn().mockResolvedValue(mockRouteDtos),
  getHealth: vi.fn().mockResolvedValue(mockHealthDtos),
};

const mockEventsGateway = {
  server: { emit: vi.fn() },
};

describe("GatewayService", () => {
  let service: GatewayService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GatewayService,
        {
          provide: getRepositoryToken(GatewayRoute),
          useValue: mockRouteRepo,
        },
        {
          provide: getRepositoryToken(ApiHealthCheck),
          useValue: mockHealthCheckRepo,
        },
        {
          provide: GATEWAY_ADAPTERS,
          useValue: [mockAdapter],
        },
        {
          provide: ConfigService,
          useValue: { get: vi.fn() },
        },
        {
          provide: EventsGateway,
          useValue: mockEventsGateway,
        },
      ],
    }).compile();

    service = module.get<GatewayService>(GatewayService);
  });

  afterEach(() => vi.clearAllMocks());

  it("should be defined", () => {
    expect(service).toBeDefined();
  });

  describe("syncRoutes()", () => {
    it("should call adapter.getRoutes() for each adapter", async () => {
      mockRouteRepo.findOne.mockResolvedValue(null);
      mockRouteRepo.create.mockReturnValue({ ...mockRoute });
      mockRouteRepo.save.mockResolvedValue({ ...mockRoute });

      await service.syncRoutes();

      expect(mockAdapter.getRoutes).toHaveBeenCalledTimes(1);
    });

    it("should create new route when externalId does not exist", async () => {
      mockRouteRepo.findOne.mockResolvedValue(null);
      const created = { ...mockRoute };
      mockRouteRepo.create.mockReturnValue(created);
      mockRouteRepo.save.mockResolvedValue(created);

      await service.syncRoutes();

      expect(mockRouteRepo.create).toHaveBeenCalledWith({
        externalId: "ext-1",
        gatewayType: GatewayType.KONG,
      });
      expect(mockRouteRepo.save).toHaveBeenCalled();
    });

    it("should update existing route when externalId already exists", async () => {
      const existing = { ...mockRoute };
      mockRouteRepo.findOne.mockResolvedValue(existing);
      mockRouteRepo.save.mockResolvedValue(existing);

      await service.syncRoutes();

      expect(mockRouteRepo.create).not.toHaveBeenCalled();
      expect(mockRouteRepo.save).toHaveBeenCalled();
    });

    it("should emit GATEWAY_ROUTE_SYNCED event after sync", async () => {
      mockRouteRepo.findOne.mockResolvedValue(null);
      mockRouteRepo.create.mockReturnValue({ ...mockRoute });
      mockRouteRepo.save.mockResolvedValue({ ...mockRoute });

      await service.syncRoutes();

      expect(mockEventsGateway.server.emit).toHaveBeenCalledWith(
        "gateway.route.synced",
        expect.objectContaining({ gatewayType: GatewayType.KONG }),
      );
    });

    it("should not throw when adapter.getRoutes() rejects", async () => {
      mockAdapter.getRoutes.mockRejectedValueOnce(new Error("Network error"));

      await expect(service.syncRoutes()).resolves.not.toThrow();
    });
  });

  describe("triggerHealthCheck()", () => {
    it("should call adapter.getHealth() for each adapter", async () => {
      mockHealthCheckRepo.findOne.mockResolvedValue(null);
      mockHealthCheckRepo.create.mockReturnValue({ ...mockHealthCheck });
      mockHealthCheckRepo.save.mockResolvedValue({ ...mockHealthCheck });

      await service.triggerHealthCheck();

      expect(mockAdapter.getHealth).toHaveBeenCalledTimes(1);
    });

    it("should save a new health check record for each result", async () => {
      mockHealthCheckRepo.findOne.mockResolvedValue(null);
      mockHealthCheckRepo.create.mockReturnValue({ ...mockHealthCheck });
      mockHealthCheckRepo.save.mockResolvedValue({ ...mockHealthCheck });

      await service.triggerHealthCheck();

      expect(mockHealthCheckRepo.save).toHaveBeenCalledTimes(1);
    });

    it("should emit API_HEALTH_CHANGED when status changes", async () => {
      const previous = { ...mockHealthCheck, status: HealthStatus.DOWN };
      mockHealthCheckRepo.findOne.mockResolvedValue(previous);
      mockHealthCheckRepo.create.mockReturnValue({ ...mockHealthCheck });
      mockHealthCheckRepo.save.mockResolvedValue({ ...mockHealthCheck });

      await service.triggerHealthCheck();

      expect(mockEventsGateway.server.emit).toHaveBeenCalledWith(
        "api.health.changed",
        expect.objectContaining({
          url: "http://example.com",
          previousStatus: HealthStatus.DOWN,
          currentStatus: HealthStatus.UP,
        }),
      );
    });

    it("should emit API_HEALTH_CHANGED on first check (no previous record)", async () => {
      mockHealthCheckRepo.findOne.mockResolvedValue(null);
      mockHealthCheckRepo.create.mockReturnValue({ ...mockHealthCheck });
      mockHealthCheckRepo.save.mockResolvedValue({ ...mockHealthCheck });

      await service.triggerHealthCheck();

      expect(mockEventsGateway.server.emit).toHaveBeenCalledWith(
        "api.health.changed",
        expect.objectContaining({ previousStatus: null }),
      );
    });

    it("should not throw when adapter.getHealth() rejects", async () => {
      mockAdapter.getHealth.mockRejectedValueOnce(new Error("Timeout"));

      await expect(service.triggerHealthCheck()).resolves.not.toThrow();
    });
  });

  describe("findAllRoutes()", () => {
    it("should return all routes when no componentId filter is given", async () => {
      mockRouteRepo.find.mockResolvedValue([mockRoute]);

      const result = await service.findAllRoutes();

      expect(mockRouteRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({ order: { createdAt: "DESC" } }),
      );
      expect(result).toEqual([mockRoute]);
    });

    it("should filter by componentId when provided", async () => {
      mockRouteRepo.find.mockResolvedValue([]);

      const result = await service.findAllRoutes("comp-uuid-1");

      expect(mockRouteRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { componentId: "comp-uuid-1" },
        }),
      );
      expect(result).toEqual([]);
    });

    it("should filter by organizationId when provided", async () => {
      const orgRoute = { ...mockRoute, organizationId: "org-uuid-1" };
      mockRouteRepo.find.mockResolvedValue([orgRoute]);

      const result = await service.findAllRoutes(undefined, "org-uuid-1");

      expect(mockRouteRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { organizationId: "org-uuid-1" },
        }),
      );
      expect(result).toEqual([orgRoute]);
    });

    it("should filter by both componentId and organizationId when both are provided", async () => {
      const orgRoute = {
        ...mockRoute,
        componentId: "comp-uuid-1",
        organizationId: "org-uuid-1",
      };
      mockRouteRepo.find.mockResolvedValue([orgRoute]);

      const result = await service.findAllRoutes("comp-uuid-1", "org-uuid-1");

      expect(mockRouteRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { componentId: "comp-uuid-1", organizationId: "org-uuid-1" },
        }),
      );
      expect(result).toEqual([orgRoute]);
    });

    it("should return all routes without where clause when no filters are given", async () => {
      mockRouteRepo.find.mockResolvedValue([mockRoute]);

      await service.findAllRoutes();

      const calls = mockRouteRepo.find.mock.calls as Array<
        [Record<string, unknown>]
      >;
      expect(calls[0][0]).not.toHaveProperty("where");
    });
  });

  describe("findOneRoute()", () => {
    it("should return the route when found", async () => {
      mockRouteRepo.findOneBy.mockResolvedValue(mockRoute);

      const result = await service.findOneRoute("route-uuid-1");

      expect(result).toEqual(mockRoute);
    });

    it("should throw NotFoundException when route does not exist", async () => {
      mockRouteRepo.findOneBy.mockResolvedValue(null);

      await expect(service.findOneRoute("nonexistent")).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe("findAllHealthChecks()", () => {
    it("should return all health checks when no apiSpecId filter is given", async () => {
      mockHealthCheckRepo.find.mockResolvedValue([mockHealthCheck]);

      const result = await service.findAllHealthChecks();

      expect(mockHealthCheckRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({ order: { checkedAt: "DESC" } }),
      );
      expect(result).toEqual([mockHealthCheck]);
    });

    it("should filter by apiSpecId when provided", async () => {
      mockHealthCheckRepo.find.mockResolvedValue([]);

      const result = await service.findAllHealthChecks("spec-uuid-1");

      expect(mockHealthCheckRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { apiSpecId: "spec-uuid-1" },
        }),
      );
      expect(result).toEqual([]);
    });
  });
});
