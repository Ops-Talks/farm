import { vi } from "vitest";
import type { Mock, Mocked } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { HttpService } from "@nestjs/axios";
import { ConfigService } from "@nestjs/config";
import {
  GatewayTimeoutException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { HttpCircuitBreakerService } from "./http-circuit-breaker.service.ts";
import { CircuitBreakerService } from "../circuit-breaker/circuit-breaker.service.ts";
import { Observable, of, throwError, firstValueFrom } from "rxjs";
import { AxiosError } from "axios";

const CIRCUIT_STATE_TOKEN = "PROM_METRIC_INTEGRATION_CIRCUIT_STATE";

function mockAxiosResponse(data: unknown, status = 200) {
  return {
    data,
    status,
    statusText: "OK",
    headers: {},
    config: {} as Record<string, never>,
  };
}

describe("HttpCircuitBreakerService", () => {
  let service: HttpCircuitBreakerService;
  let httpService: Mocked<HttpService>;
  let circuitBreaker: CircuitBreakerService;
  let mockGauge: { set: Mock };
  let configGet: Mock;

  beforeEach(async () => {
    mockGauge = { set: vi.fn() };
    configGet = vi.fn((key: string, fallback?: unknown) => {
      if (key === "http.timeout") return 10000;
      if (key === "http.maxRedirects") return 5;
      return fallback;
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HttpCircuitBreakerService,
        {
          provide: HttpService,
          useValue: {
            get: vi.fn(),
            post: vi.fn(),
            put: vi.fn(),
            patch: vi.fn(),
            delete: vi.fn(),
            head: vi.fn(),
          },
        },
        {
          provide: ConfigService,
          useValue: { get: configGet },
        },
        CircuitBreakerService,
        {
          provide: CIRCUIT_STATE_TOKEN,
          useValue: mockGauge,
        },
      ],
    }).compile();

    service = module.get(HttpCircuitBreakerService);
    httpService = module.get(HttpService);
    circuitBreaker = module.get(CircuitBreakerService);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  describe("get", () => {
    it("returns the response from a successful call", async () => {
      const response = mockAxiosResponse({ items: [] });
      httpService.get.mockReturnValue(of(response));

      const result = await firstValueFrom(
        service.get("test-integration", "https://example.com/api"),
      );

      expect(result).toEqual(response);
      expect(httpService.get).toHaveBeenCalledWith(
        "https://example.com/api",
        expect.objectContaining({
          maxRedirects: 5,
          timeout: 10000,
          signal: expect.any(AbortSignal),
        }),
      );
    });

    it("merges caller config without dropping headers, timeout, or validateStatus", async () => {
      httpService.get.mockReturnValue(of(mockAxiosResponse(null)));

      await firstValueFrom(
        service.get("test", "https://example.com", {
          headers: { Authorization: "Bearer x" },
          timeout: 5000,
          validateStatus: () => true,
          maxRedirects: 2,
        }),
      );

      expect(httpService.get).toHaveBeenCalledWith(
        "https://example.com",
        expect.objectContaining({
          headers: { Authorization: "Bearer x" },
          timeout: 5000,
          maxRedirects: 2,
          validateStatus: expect.any(Function),
          signal: expect.any(AbortSignal),
        }),
      );
    });

    it("uses configured http.timeout and http.maxRedirects defaults", async () => {
      configGet.mockImplementation((key: string, fallback?: unknown) => {
        if (key === "http.timeout") return 2500;
        if (key === "http.maxRedirects") return 3;
        return fallback;
      });
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          HttpCircuitBreakerService,
          {
            provide: HttpService,
            useValue: {
              get: vi.fn().mockReturnValue(of(mockAxiosResponse(null))),
            },
          },
          { provide: ConfigService, useValue: { get: configGet } },
          {
            provide: CircuitBreakerService,
            useValue: { fire: vi.fn((_, fn: () => unknown) => fn()) },
          },
        ],
      }).compile();
      const configuredService = module.get(HttpCircuitBreakerService);
      const configuredHttp = module.get(HttpService);

      await firstValueFrom(
        configuredService.get("configured", "https://example.com"),
      );

      expect(configuredHttp.get).toHaveBeenCalledWith(
        "https://example.com",
        expect.objectContaining({ timeout: 2500, maxRedirects: 3 }),
      );
    });

    it("aborts the underlying request and maps timeout to GatewayTimeoutException", async () => {
      let capturedSignal: AbortSignal | undefined;
      let abortObserved = false;
      httpService.get.mockImplementation((_url, config) => {
        capturedSignal = config?.signal as AbortSignal | undefined;
        return new Observable((subscriber) => {
          const onAbort = () => {
            abortObserved = true;
            const canceled = new Error("canceled");
            canceled.name = "CanceledError";
            subscriber.error(canceled);
          };
          capturedSignal?.addEventListener("abort", onAbort, { once: true });
          return () => capturedSignal?.removeEventListener("abort", onAbort);
        });
      });

      const promise = firstValueFrom(
        service.get("timeout-test", "https://example.com", { timeout: 25 }),
      );

      let caught: unknown;
      try {
        await promise;
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(GatewayTimeoutException);
      expect((caught as GatewayTimeoutException).getStatus()).toBe(504);
      expect(capturedSignal?.aborted).toBe(true);
      expect(abortObserved).toBe(true);
    });

    it("maps an axios abort/timeout error to GatewayTimeoutException", async () => {
      httpService.get.mockReturnValue(
        throwError(
          () =>
            new AxiosError("timeout of 5000ms exceeded", "ECONNABORTED", {
              url: "https://example.com",
            } as never),
        ),
      );

      await expect(
        firstValueFrom(service.get("axios-timeout", "https://example.com")),
      ).rejects.toBeInstanceOf(GatewayTimeoutException);
    });

    it("clamps caller timeout to the configured http.timeout ceiling", async () => {
      httpService.get.mockReturnValue(of(mockAxiosResponse(null)));

      await firstValueFrom(
        service.get("clamped", "https://example.com", { timeout: 999_999 }),
      );

      expect(httpService.get).toHaveBeenCalledWith(
        "https://example.com",
        expect.objectContaining({ timeout: 10000 }),
      );
    });

    it("ensures wrapper timeout wins over breaker timeout for default timeout", async () => {
      const localConfigGet = vi.fn((key: string, fallback?: unknown) => {
        if (key === "http.timeout") return 30;
        if (key === "http.maxRedirects") return 5;
        return fallback;
      });
      let capturedSignal: AbortSignal | undefined;
      const module = await Test.createTestingModule({
        providers: [
          HttpCircuitBreakerService,
          {
            provide: HttpService,
            useValue: {
              get: vi.fn((_url: string, config?: { signal?: AbortSignal }) => {
                capturedSignal = config?.signal;
                return new Observable(() => {
                  // Never emits; wrapper must abort before breaker timeout.
                });
              }),
            },
          },
          { provide: ConfigService, useValue: { get: localConfigGet } },
          CircuitBreakerService,
          { provide: CIRCUIT_STATE_TOKEN, useValue: mockGauge },
        ],
      }).compile();
      const raceService = module.get(HttpCircuitBreakerService);
      const raceBreaker = module.get(CircuitBreakerService);

      let caught: unknown;
      try {
        await firstValueFrom(
          raceService.get("race-integration", "https://example.com"),
        );
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(GatewayTimeoutException);
      expect(capturedSignal?.aborted).toBe(true);
      const breaker = raceBreaker.getBreakers().get("race-integration") as
        { options?: { timeout?: number } } | undefined;
      expect(breaker?.options?.timeout).toBeGreaterThan(30);
    });

    it("falls back to defaults when configured HTTP numbers are invalid", async () => {
      configGet.mockImplementation((key: string, fallback?: unknown) => {
        if (key === "http.timeout") return 0;
        if (key === "http.maxRedirects") return Number.NaN;
        return fallback;
      });
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          HttpCircuitBreakerService,
          {
            provide: HttpService,
            useValue: {
              get: vi.fn().mockReturnValue(of(mockAxiosResponse(null))),
            },
          },
          { provide: ConfigService, useValue: { get: configGet } },
          {
            provide: CircuitBreakerService,
            useValue: { fire: vi.fn((_, fn: () => unknown) => fn()) },
          },
        ],
      }).compile();
      const fallbackService = module.get(HttpCircuitBreakerService);
      const fallbackHttp = module.get(HttpService);

      await firstValueFrom(
        fallbackService.get("fallback", "https://example.com"),
      );

      expect(fallbackHttp.get).toHaveBeenCalledWith(
        "https://example.com",
        expect.objectContaining({ timeout: 10000, maxRedirects: 5 }),
      );
    });

    it("forwards caller abort signals and removes abort listeners", async () => {
      let capturedSignal: AbortSignal | undefined;
      httpService.get.mockImplementation((_url, config) => {
        capturedSignal = config?.signal as AbortSignal | undefined;
        return of(mockAxiosResponse(null));
      });

      const aborted = new AbortController();
      aborted.abort("caller-aborted");
      await firstValueFrom(
        service.get("aborted-signal", "https://example.com", {
          signal: aborted.signal,
        }),
      );
      expect(capturedSignal?.aborted).toBe(true);

      const live = new AbortController();
      const removeListenerSpy = vi.spyOn(live.signal, "removeEventListener");
      await firstValueFrom(
        service.get("live-signal", "https://example.com", {
          signal: live.signal,
        }),
      );
      expect(removeListenerSpy).toHaveBeenCalled();
    });

    it("propagates non-timeout axios errors and non-Error rejections", async () => {
      httpService.get.mockReturnValue(
        throwError(
          () =>
            new AxiosError("connection refused", "ECONNREFUSED", {
              url: "https://example.com",
            } as never),
        ),
      );
      await expect(
        firstValueFrom(service.get("non-timeout", "https://example.com")),
      ).rejects.toThrow("connection refused");

      httpService.get.mockReturnValue(throwError(() => "string failure"));
      await expect(
        firstValueFrom(service.get("string-failure", "https://example.com")),
      ).rejects.toBe("string failure");
    });

    it("throws ServiceUnavailableException when circuit is open", async () => {
      httpService.get.mockReturnValue(of(mockAxiosResponse(null)));
      await firstValueFrom(
        service.get("open-circuit-test", "https://example.com"),
      );

      circuitBreaker.getBreakers().get("open-circuit-test")!.open();
      httpService.get.mockReturnValue(of(mockAxiosResponse(null)));

      await expect(
        firstValueFrom(service.get("open-circuit-test", "https://example.com")),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });

    it("propagates errors from the underlying HTTP call", async () => {
      httpService.get.mockReturnValue(
        throwError(() => new Error("connection refused")),
      );

      await expect(
        firstValueFrom(service.get("error-test", "https://example.com")),
      ).rejects.toThrow("connection refused");
    });
  });

  describe("head", () => {
    it("sends a HEAD request through the circuit breaker", async () => {
      const response = mockAxiosResponse(null);
      httpService.head.mockReturnValue(of(response));

      const result = await firstValueFrom(
        service.head("health", "https://example.com/healthz", {
          validateStatus: () => true,
        }),
      );

      expect(result).toEqual(response);
      expect(httpService.head).toHaveBeenCalledWith(
        "https://example.com/healthz",
        expect.objectContaining({ validateStatus: expect.any(Function) }),
      );
    });
  });

  describe("post", () => {
    it("sends data and returns response", async () => {
      const response = mockAxiosResponse({ id: 1 });
      httpService.post.mockReturnValue(of(response));

      const result = await firstValueFrom(
        service.post("test", "https://example.com", { name: "foo" }),
      );

      expect(result).toEqual(response);
      expect(httpService.post).toHaveBeenCalledWith(
        "https://example.com",
        { name: "foo" },
        expect.any(Object),
      );
    });
  });

  describe("put", () => {
    it("sends data and returns response", async () => {
      const response = mockAxiosResponse({ updated: true });
      httpService.put.mockReturnValue(of(response));

      const result = await firstValueFrom(
        service.put("test", "https://example.com/1", { name: "bar" }),
      );

      expect(result).toEqual(response);
      expect(httpService.put).toHaveBeenCalledWith(
        "https://example.com/1",
        { name: "bar" },
        expect.any(Object),
      );
    });
  });

  describe("patch", () => {
    it("sends data and returns response", async () => {
      const response = mockAxiosResponse({ patched: true });
      httpService.patch.mockReturnValue(of(response));

      const result = await firstValueFrom(
        service.patch("test", "https://example.com/1", { name: "baz" }),
      );

      expect(result).toEqual(response);
      expect(httpService.patch).toHaveBeenCalledWith(
        "https://example.com/1",
        { name: "baz" },
        expect.any(Object),
      );
    });
  });

  describe("delete", () => {
    it("returns response", async () => {
      const response = mockAxiosResponse(null, 204);
      httpService.delete.mockReturnValue(of(response));

      const result = await firstValueFrom(
        service.delete("test", "https://example.com/1"),
      );

      expect(result).toEqual(response);
      expect(httpService.delete).toHaveBeenCalledWith(
        "https://example.com/1",
        expect.any(Object),
      );
    });
  });

  describe("raw removal", () => {
    it("does not expose the underlying HttpService", () => {
      expect("raw" in service).toBe(false);
    });
  });

  describe("request", () => {
    it("supports a generic method dispatch", async () => {
      const response = mockAxiosResponse({ ok: true });
      httpService.get.mockReturnValue(of(response));

      const result = await firstValueFrom(
        service.request("generic", "get", "https://example.com"),
      );

      expect(result).toEqual(response);
    });
  });
});
