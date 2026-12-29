import { vi } from "vitest";
import type { Mock } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { HttpCircuitBreakerService } from "../../common/http/http-circuit-breaker.service.ts";
import { createHttpCircuitBreakerMock } from "../../../test/helpers/http-circuit-breaker-mock.ts";
import { ConfigService } from "@nestjs/config";
import { OpenCostService } from "./open-cost.service.ts";
import { CircuitBreakerService } from "../../common/circuit-breaker/circuit-breaker.service.ts";
import { of } from "rxjs";

describe("OpenCostService", () => {
  let service: OpenCostService;
  let mockHttpService: {
    get: Mock;
    post: Mock;
    put: Mock;
    delete: Mock;
    patch: Mock;
  };
  let mockConfigGet: Mock;

  beforeEach(async () => {
    mockHttpService = {
      get: vi.fn(),
      post: vi.fn(),
      put: vi.fn(),
      delete: vi.fn(),
      patch: vi.fn(),
    };
    mockConfigGet = vi.fn((key: string, defaultVal?: string) => {
      if (key === "opencost.url") return "http://opencost.test:9090";
      return defaultVal ?? "";
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OpenCostService,
        {
          provide: HttpCircuitBreakerService,
          useValue: createHttpCircuitBreakerMock(mockHttpService),
        },
        {
          provide: ConfigService,
          useValue: { get: mockConfigGet },
        },
        {
          provide: CircuitBreakerService,
          useValue: { fire: vi.fn((_, fn: () => unknown) => fn()) },
        },
      ],
    }).compile();

    service = module.get<OpenCostService>(OpenCostService);
  });

  // -------------------------------------------------------------------------
  describe("getAllocation()", () => {
    it("returns a parsed allocation when OpenCost responds successfully", async () => {
      const mockData = {
        data: {
          "my-app": {
            cpuCost: 1.5,
            memoryCost: 0.8,
            pvCost: 0.2,
            networkCost: 0.1,
            totalCost: 2.6,
            currency: "USD",
          },
        },
      };

      mockHttpService.get.mockReturnValue(
        of({
          data: mockData,
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );

      const result = await service.getAllocation("my-app", "30d");

      expect(result).toEqual({
        cpuCost: 1.5,
        memoryCost: 0.8,
        pvCost: 0.2,
        networkCost: 0.1,
        totalCost: 2.6,
        currency: "USD",
      });
    });

    it("returns null when the HTTP response is not OK", async () => {
      mockHttpService.get.mockReturnValue(
        of({
          data: {},
          status: 503,
          statusText: "Service Unavailable",
          headers: {},
          config: {},
        }),
      );

      const result = await service.getAllocation("my-app", "30d");
      expect(result).toBeNull();
    });

    it("returns null when data is absent from the response", async () => {
      mockHttpService.get.mockReturnValue(
        of({
          data: {},
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );

      const result = await service.getAllocation("my-app", "30d");
      expect(result).toBeNull();
    });

    it("returns null when data object is empty", async () => {
      mockHttpService.get.mockReturnValue(
        of({
          data: { data: {} },
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );

      const result = await service.getAllocation("my-app", "30d");
      expect(result).toBeNull();
    });

    it("returns null when fetch throws a non-Error value", async () => {
      mockHttpService.get.mockImplementation(() => {
        throw new Error("network timeout");
      });

      const result = await service.getAllocation("my-app", "30d");
      expect(result).toBeNull();
    });

    it("returns null when fetch throws an Error", async () => {
      mockHttpService.get.mockImplementation(() => {
        throw new Error("ECONNREFUSED");
      });

      const result = await service.getAllocation("my-app", "30d");
      expect(result).toBeNull();
    });

    it("returns null for an invalid allocation response payload", async () => {
      mockHttpService.get.mockReturnValue(
        of({
          data: { data: "not-an-object" },
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );

      const result = await service.getAllocation("my-app", "30d");
      expect(result).toBeNull();
    });

    it("returns null without issuing a request when opencost.url is unset", async () => {
      mockConfigGet.mockImplementation((_key: string, defaultVal?: string) =>
        defaultVal === undefined ? "" : "",
      );
      const module = await Test.createTestingModule({
        providers: [
          OpenCostService,
          { provide: HttpCircuitBreakerService, useValue: mockHttpService },
          { provide: ConfigService, useValue: { get: mockConfigGet } },
        ],
      }).compile();
      const unconfigured = module.get(OpenCostService);

      const result = await unconfigured.getAllocation("my-app", "30d");
      expect(result).toBeNull();
      expect(mockHttpService.get).not.toHaveBeenCalled();
    });

    it("URL-encodes labelSelector and window params", async () => {
      mockHttpService.get.mockReturnValue(
        of({
          data: { data: {} },
          status: 200,
          statusText: "OK",
          headers: {},
          config: {},
        }),
      );

      await service.getAllocation("my app/special", "7d&extra=1");

      expect(mockHttpService.get).toHaveBeenCalledWith(
        expect.stringContaining("filterLabels=app:my%20app%2Fspecial"),
        expect.any(Object),
      );
      expect(mockHttpService.get).toHaveBeenCalledWith(
        expect.stringContaining("window=7d%26extra%3D1"),
        expect.any(Object),
      );
    });
  });
});
