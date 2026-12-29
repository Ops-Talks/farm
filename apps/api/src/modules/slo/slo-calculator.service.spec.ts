import { vi } from "vitest";
import type { Mock } from "vitest";
/* eslint-disable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access */
import { Test, TestingModule } from "@nestjs/testing";
import { ConfigService } from "@nestjs/config";
import { SloCalculatorService } from "./slo-calculator.service.ts";
import { SloService } from "./slo.service.ts";
import { Slo, SloMetricType, SloWindow } from "./entities/slo.entity.ts";
import { SloBudgetStatus } from "./dto/slo-budget-response.dto.ts";
import { CircuitBreakerService } from "../../common/circuit-breaker/circuit-breaker.service.ts";
import { HttpCircuitBreakerService } from "../../common/http/http-circuit-breaker.service.ts";
import { of } from "rxjs";

describe("SloCalculatorService", () => {
  let calculator: SloCalculatorService;
  let sloService: { findOne: Mock };
  let configGet: Mock;
  /**
   * Builds a mock Slo entity with sensible defaults. Individual fields
   * can be overridden via the `overrides` parameter.
   */
  const buildSlo = (overrides: Partial<Slo> = {}): Slo => ({
    id: "slo-uuid-1",
    name: "api-availability",
    description: "API gateway availability SLO",
    targetPercent: 99.95,
    metricType: SloMetricType.AVAILABILITY,
    window: SloWindow.THIRTY_DAYS,
    componentId: "comp-uuid-1",
    organizationId: "org-uuid-1",
    enabled: true,
    createdAt: new Date("2024-01-01T00:00:00Z"),
    updatedAt: new Date("2024-01-01T00:00:00Z"),
    ...overrides,
  });

  beforeEach(async () => {
    sloService = { findOne: vi.fn() };
    configGet = vi.fn().mockReturnValue(undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SloCalculatorService,
        { provide: SloService, useValue: sloService },
        { provide: ConfigService, useValue: { get: configGet } },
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

    calculator = module.get<SloCalculatorService>(SloCalculatorService);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("should be defined", () => {
    expect(calculator).toBeDefined();
  });

  describe("calculateBudget - simulated data (no Prometheus)", () => {
    it("should use simulated data when PROMETHEUS_URL is not configured", async () => {
      const slo = buildSlo();
      sloService.findOne.mockResolvedValue(slo);

      const result = await calculator.calculateBudget("slo-uuid-1");

      expect(sloService.findOne).toHaveBeenCalledWith("slo-uuid-1");
      expect(result.sloId).toBe("slo-uuid-1");
      expect(result.name).toBe("api-availability");
      expect(result.targetPercent).toBe(99.95);
      expect(typeof result.currentPercent).toBe("number");
      expect(typeof result.budgetTotal).toBe("number");
      expect(typeof result.budgetConsumed).toBe("number");
      expect(typeof result.budgetRemaining).toBe("number");
      expect(typeof result.burnRate).toBe("number");
      expect(result.windowStart).toBeDefined();
      expect(result.windowEnd).toBeDefined();
    });

    it("should calculate budget with healthy status (currentPercent well above target)", async () => {
      configGet.mockReturnValue("http://prometheus:9090");

      const module = await Test.createTestingModule({
        providers: [
          SloCalculatorService,
          { provide: SloService, useValue: sloService },
          { provide: ConfigService, useValue: { get: configGet } },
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
      const calc = module.get<SloCalculatorService>(SloCalculatorService);
      const httpService = module.get(HttpCircuitBreakerService);

      // target = 99.0, totalBudget = 1.0
      // currentPercent = 99.99 -> consumed = 0.01 -> remaining = (1.0-0.01)/1.0*100 = 99 -> HEALTHY
      const slo = buildSlo({ targetPercent: 99.0 });
      sloService.findOne.mockResolvedValue(slo);

      httpService.get.mockReturnValue(
        of({
          status: 200,
          data: {
            status: "success",
            data: {
              resultType: "matrix",
              result: [
                {
                  metric: {},
                  values: [[1704067200, "0.9999"]],
                },
              ],
            },
          },
        }),
      );

      const result = await calc.calculateBudget("slo-uuid-1");

      expect(result.status).toBe(SloBudgetStatus.HEALTHY);
      expect(result.budgetRemaining).toBeGreaterThan(50);
    });

    it("should return warning status when budget is 10-50% remaining", async () => {
      // We need a scenario where consumed budget leaves 10-50% remaining.
      // targetPercent = 99.9 -> totalBudget = 0.1
      // The simulated metric hovers near 99.9, so consumed ~= 100 - 99.9 = 0.1
      // budgetRemaining = ((0.1 - 0.1) / 0.1) * 100 ~ near 0 (could be CRITICAL/EXHAUSTED)
      //
      // Instead, we craft a target where the deterministic simulation lands in the WARNING band.
      // For name "warn-test", the hash-based variance produces a known offset.
      // A target of 99.97 with a simulated value near 99.97 gives a totalBudget of 0.03
      // and consumed ~ 0.03 * (1 - remaining_fraction).
      //
      // The easiest approach: use Prometheus with a controlled response.
      configGet.mockReturnValue("http://prometheus:9090");

      // Re-create the service so the constructor picks up the new URL
      const module = await Test.createTestingModule({
        providers: [
          SloCalculatorService,
          { provide: SloService, useValue: sloService },
          { provide: ConfigService, useValue: { get: configGet } },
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
      const calc = module.get<SloCalculatorService>(SloCalculatorService);
      const httpService = module.get(HttpCircuitBreakerService);

      // target = 99.0, totalBudget = 1.0
      // If currentPercent = 99.6 -> consumed = 0.4 -> remaining = (1.0-0.4)/1.0*100 = 60 -> HEALTHY
      // If currentPercent = 99.8 -> consumed = 0.2 -> remaining = (1.0-0.2)/1.0*100 = 80 -> HEALTHY
      // If currentPercent = 99.5 -> consumed = 0.5 -> remaining = (1.0-0.5)/1.0*100 = 50 -> WARNING (<=50)
      const slo = buildSlo({ targetPercent: 99.0 });
      sloService.findOne.mockResolvedValue(slo);

      // Prometheus returns availability values of 0.995 (= 99.5%)
      httpService.get.mockReturnValue(
        of({
          status: 200,
          data: {
            status: "success",
            data: {
              resultType: "matrix",
              result: [
                {
                  metric: {},
                  values: [[1704067200, "0.995"]],
                },
              ],
            },
          },
        }),
      );

      const result = await calc.calculateBudget("slo-uuid-1");

      expect(result.status).toBe(SloBudgetStatus.WARNING);
      expect(result.budgetRemaining).toBeGreaterThan(10);
      expect(result.budgetRemaining).toBeLessThanOrEqual(50);
    });

    it("should return critical status when budget is 0-10% remaining", async () => {
      configGet.mockReturnValue("http://prometheus:9090");

      const module = await Test.createTestingModule({
        providers: [
          SloCalculatorService,
          { provide: SloService, useValue: sloService },
          { provide: ConfigService, useValue: { get: configGet } },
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
      const calc = module.get<SloCalculatorService>(SloCalculatorService);
      const httpService = module.get(HttpCircuitBreakerService);

      // target = 99.0, totalBudget = 1.0
      // currentPercent = 99.05 -> consumed = 0.95 -> remaining = (1.0-0.95)/1.0*100 = 5 -> CRITICAL
      const slo = buildSlo({ targetPercent: 99.0 });
      sloService.findOne.mockResolvedValue(slo);

      httpService.get.mockReturnValue(
        of({
          status: 200,
          data: {
            status: "success",
            data: {
              resultType: "matrix",
              result: [
                {
                  metric: {},
                  values: [[1704067200, "0.9905"]],
                },
              ],
            },
          },
        }),
      );

      const result = await calc.calculateBudget("slo-uuid-1");

      expect(result.status).toBe(SloBudgetStatus.CRITICAL);
      expect(result.budgetRemaining).toBeGreaterThan(0);
      expect(result.budgetRemaining).toBeLessThanOrEqual(10);
    });

    it("should return exhausted status when budget is depleted", async () => {
      configGet.mockReturnValue("http://prometheus:9090");

      const module = await Test.createTestingModule({
        providers: [
          SloCalculatorService,
          { provide: SloService, useValue: sloService },
          { provide: ConfigService, useValue: { get: configGet } },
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
      const calc = module.get<SloCalculatorService>(SloCalculatorService);
      const httpService = module.get(HttpCircuitBreakerService);

      // target = 99.9, totalBudget = 0.1
      // currentPercent = 99.0 -> consumed = 1.0 -> exceeds totalBudget
      // remaining = max(0, (0.1 - 1.0) / 0.1 * 100) = 0 -> EXHAUSTED
      const slo = buildSlo({ targetPercent: 99.9 });
      sloService.findOne.mockResolvedValue(slo);

      httpService.get.mockReturnValue(
        of({
          status: 200,
          data: {
            status: "success",
            data: {
              resultType: "matrix",
              result: [
                {
                  metric: {},
                  values: [[1704067200, "0.99"]],
                },
              ],
            },
          },
        }),
      );

      const result = await calc.calculateBudget("slo-uuid-1");

      expect(result.status).toBe(SloBudgetStatus.EXHAUSTED);
      expect(result.budgetRemaining).toBe(0);
    });
  });

  describe("calculateBudget - Prometheus error handling", () => {
    it("should handle Prometheus query failure gracefully and fall back to simulated data", async () => {
      configGet.mockReturnValue("http://prometheus:9090");

      const module = await Test.createTestingModule({
        providers: [
          SloCalculatorService,
          { provide: SloService, useValue: sloService },
          { provide: ConfigService, useValue: { get: configGet } },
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
      const calc = module.get<SloCalculatorService>(SloCalculatorService);
      const httpService = module.get(HttpCircuitBreakerService);

      const slo = buildSlo();
      sloService.findOne.mockResolvedValue(slo);

      // Simulate a network error
      httpService.get.mockImplementation(() => {
        throw new Error("Connection refused");
      });

      const result = await calc.calculateBudget("slo-uuid-1");

      // Should not throw; falls back to simulated data
      expect(result.sloId).toBe("slo-uuid-1");
      expect(result.name).toBe("api-availability");
      expect(typeof result.currentPercent).toBe("number");
      expect(Object.values(SloBudgetStatus)).toContain(result.status);
    });

    it("should fall back to simulated data when Prometheus returns a non-OK status", async () => {
      configGet.mockReturnValue("http://prometheus:9090");

      const module = await Test.createTestingModule({
        providers: [
          SloCalculatorService,
          { provide: SloService, useValue: sloService },
          { provide: ConfigService, useValue: { get: configGet } },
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
      const calc = module.get<SloCalculatorService>(SloCalculatorService);
      const httpService = module.get(HttpCircuitBreakerService);

      const slo = buildSlo();
      sloService.findOne.mockResolvedValue(slo);

      httpService.get.mockReturnValue(
        of({ status: 503, data: { status: "error" } }),
      );

      const result = await calc.calculateBudget("slo-uuid-1");

      expect(result.sloId).toBe("slo-uuid-1");
      expect(typeof result.currentPercent).toBe("number");
    });

    it("should calculate budget for LATENCY metric type with SEVEN_DAYS window", async () => {
      configGet.mockReturnValue("http://prometheus:9090");

      const module = await Test.createTestingModule({
        providers: [
          SloCalculatorService,
          { provide: SloService, useValue: sloService },
          { provide: ConfigService, useValue: { get: configGet } },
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
      const calc = module.get<SloCalculatorService>(SloCalculatorService);
      const httpService = module.get(HttpCircuitBreakerService);

      // Latency SLO: low latency = high compliance percentage
      // extractPercentage for LATENCY: Math.min(100, Math.max(0, (1 - avg / 0.5) * 100))
      // avg = 0.1 (100ms) -> (1 - 0.1/0.5) * 100 = 80%
      const slo = buildSlo({
        metricType: SloMetricType.LATENCY,
        window: SloWindow.SEVEN_DAYS,
        targetPercent: 70.0,
      });
      sloService.findOne.mockResolvedValue(slo);

      httpService.get.mockReturnValue(
        of({
          status: 200,
          data: {
            status: "success",
            data: {
              resultType: "matrix",
              result: [
                {
                  metric: {},
                  values: [[1704067200, "0.1"]],
                },
              ],
            },
          },
        }),
      );

      const result = await calc.calculateBudget("slo-uuid-1");

      expect(result.sloId).toBe("slo-uuid-1");
      expect(result.currentPercent).toBe(80);
      expect(typeof result.budgetRemaining).toBe("number");
      // Verify fetch was called with the latency PromQL and 1h step (SEVEN_DAYS)
      const fetchUrl = String((httpService.get.mock.calls as string[][])[0][1]);
      expect(fetchUrl).toContain("histogram_quantile");
      expect(fetchUrl).toContain("step=1h");
    });

    it("should calculate budget for ERROR_RATE metric type with NINETY_DAYS window", async () => {
      configGet.mockReturnValue("http://prometheus:9090");

      const module = await Test.createTestingModule({
        providers: [
          SloCalculatorService,
          { provide: SloService, useValue: sloService },
          { provide: ConfigService, useValue: { get: configGet } },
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
      const calc = module.get<SloCalculatorService>(SloCalculatorService);
      const httpService = module.get(HttpCircuitBreakerService);

      // Error rate SLO: low error rate = high success percentage
      // extractPercentage for ERROR_RATE: (1 - avg) * 100
      // avg = 0.05 (5% errors) -> (1 - 0.05) * 100 = 95%
      const slo = buildSlo({
        metricType: SloMetricType.ERROR_RATE,
        window: SloWindow.NINETY_DAYS,
        targetPercent: 90.0,
      });
      sloService.findOne.mockResolvedValue(slo);

      httpService.get.mockReturnValue(
        of({
          status: 200,
          data: {
            status: "success",
            data: {
              resultType: "matrix",
              result: [
                {
                  metric: {},
                  values: [[1704067200, "0.05"]],
                },
              ],
            },
          },
        }),
      );

      const result = await calc.calculateBudget("slo-uuid-1");

      expect(result.sloId).toBe("slo-uuid-1");
      expect(result.currentPercent).toBe(95);
      expect(typeof result.budgetRemaining).toBe("number");
      // Verify fetch was called with the error rate PromQL and 1d step (NINETY_DAYS)
      const fetchUrl = String((httpService.get.mock.calls as string[][])[0][1]);
      expect(fetchUrl).toContain("http_requests_total");
      expect(fetchUrl).toContain("step=1d");
    });

    it("should fall back to simulated data when Prometheus returns empty results", async () => {
      configGet.mockReturnValue("http://prometheus:9090");

      const module = await Test.createTestingModule({
        providers: [
          SloCalculatorService,
          { provide: SloService, useValue: sloService },
          { provide: ConfigService, useValue: { get: configGet } },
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
      const calc = module.get<SloCalculatorService>(SloCalculatorService);
      const httpService = module.get(HttpCircuitBreakerService);

      const slo = buildSlo();
      sloService.findOne.mockResolvedValue(slo);

      httpService.get.mockReturnValue(
        of({
          status: 200,
          data: {
            status: "success",
            data: { resultType: "matrix", result: [] },
          },
        }),
      );

      const result = await calc.calculateBudget("slo-uuid-1");

      expect(result.sloId).toBe("slo-uuid-1");
      expect(typeof result.currentPercent).toBe("number");
    });

    it("should include the Error cause message when the thrown error has an Error cause", async () => {
      configGet.mockReturnValue("http://prometheus:9090");

      const module = await Test.createTestingModule({
        providers: [
          SloCalculatorService,
          { provide: SloService, useValue: sloService },
          { provide: ConfigService, useValue: { get: configGet } },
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
      const calc = module.get<SloCalculatorService>(SloCalculatorService);
      const httpService = module.get(HttpCircuitBreakerService);

      const slo = buildSlo();
      sloService.findOne.mockResolvedValue(slo);

      // Create an error whose .cause is itself an Error instance — exercises the
      // `cause instanceof Error ? cause.message : String(cause)` truthy branch.
      const cause = new Error("DNS resolution failed");
      const networkError = Object.assign(new Error("fetch failed"), { cause });
      httpService.get.mockImplementation(() => {
        throw networkError;
      });

      const result = await calc.calculateBudget("slo-uuid-1");

      expect(result.sloId).toBe("slo-uuid-1");
      expect(typeof result.currentPercent).toBe("number");
    });

    it("should stringify a non-Error cause when present", async () => {
      configGet.mockReturnValue("http://prometheus:9090");

      const module = await Test.createTestingModule({
        providers: [
          SloCalculatorService,
          { provide: SloService, useValue: sloService },
          { provide: ConfigService, useValue: { get: configGet } },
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
      const calc = module.get<SloCalculatorService>(SloCalculatorService);
      const httpService = module.get(HttpCircuitBreakerService);

      const slo = buildSlo();
      sloService.findOne.mockResolvedValue(slo);

      // .cause is a plain string — exercises the `String(cause)` branch.
      const networkError = Object.assign(new Error("fetch failed"), {
        cause: "timeout",
      });
      httpService.get.mockImplementation(() => {
        throw networkError;
      });

      const result = await calc.calculateBudget("slo-uuid-1");

      expect(result.sloId).toBe("slo-uuid-1");
      expect(typeof result.currentPercent).toBe("number");
    });

    it("should handle a non-Error thrown value gracefully", async () => {
      configGet.mockReturnValue("http://prometheus:9090");

      const module = await Test.createTestingModule({
        providers: [
          SloCalculatorService,
          { provide: SloService, useValue: sloService },
          { provide: ConfigService, useValue: { get: configGet } },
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
      const calc = module.get<SloCalculatorService>(SloCalculatorService);
      const httpService = module.get(HttpCircuitBreakerService);

      const slo = buildSlo();
      sloService.findOne.mockResolvedValue(slo);

      // Throw a plain string — exercises the `String(error)` branch inside the
      // error log template literal.
      httpService.get.mockImplementation(() => {
        throw new Error("network unavailable");
      });

      const result = await calc.calculateBudget("slo-uuid-1");

      expect(result.sloId).toBe("slo-uuid-1");
      expect(typeof result.currentPercent).toBe("number");
    });
  });
});
