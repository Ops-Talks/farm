import { vi } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { ExecutionContext, CallHandler } from "@nestjs/common";
import { firstValueFrom, of, throwError } from "rxjs";
import { getToken } from "@willsoto/nestjs-prometheus";
import * as otelApi from "@opentelemetry/api";
import { MetricsInterceptor } from "./metrics.interceptor.ts";

describe("MetricsInterceptor", () => {
  let interceptor: MetricsInterceptor;

  const mockCounter = { inc: vi.fn() };
  const mockHistogram = { observe: vi.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MetricsInterceptor,
        {
          provide: getToken("http_requests_total"),
          useValue: mockCounter,
        },
        {
          provide: getToken("http_request_duration_seconds"),
          useValue: mockHistogram,
        },
      ],
    }).compile();

    interceptor = module.get<MetricsInterceptor>(MetricsInterceptor);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  function buildContext(
    req: Record<string, unknown>,
    res: Record<string, unknown>,
  ): ExecutionContext {
    return {
      switchToHttp: vi.fn().mockReturnValue({
        getRequest: vi.fn().mockReturnValue(req),
        getResponse: vi.fn().mockReturnValue(res),
      }),
    } as unknown as ExecutionContext;
  }

  it("should be defined", () => {
    expect(interceptor).toBeDefined();
  });

  it("records metrics on a successful request using req.route.path", async () => {
    const req = { method: "GET", path: "/fallback", route: { path: "/users" } };
    const res = { statusCode: 200 };
    const context = buildContext(req, res);
    const next: CallHandler = { handle: () => of({ data: "ok" }) };

    await firstValueFrom(interceptor.intercept(context, next));

    expect(mockCounter.inc).toHaveBeenCalledWith({
      method: "GET",
      route: "/users",
      status_code: "200",
    });

    expect(mockHistogram.observe).toHaveBeenCalledWith(
      expect.objectContaining({
        labels: { method: "GET", route: "/users", status_code: "200" },
      }),
    );
  });

  it("falls back to req.path when req.route is undefined", async () => {
    const req = { method: "POST", path: "/api/items", route: undefined };
    const res = { statusCode: 201 };
    const context = buildContext(req, res);
    const next: CallHandler = { handle: () => of(null) };

    await firstValueFrom(interceptor.intercept(context, next));

    expect(mockCounter.inc).toHaveBeenCalledWith({
      method: "POST",
      route: "/api/items",
      status_code: "201",
    });

    expect(mockHistogram.observe).toHaveBeenCalledWith(
      expect.objectContaining({
        labels: { method: "POST", route: "/api/items", status_code: "201" },
      }),
    );
  });

  it("falls back to req.path when req.route has no path property", async () => {
    const req = { method: "DELETE", path: "/api/remove", route: {} };
    const res = { statusCode: 204 };
    const context = buildContext(req, res);
    const next: CallHandler = { handle: () => of(undefined) };

    await firstValueFrom(interceptor.intercept(context, next));

    expect(mockCounter.inc).toHaveBeenCalledWith({
      method: "DELETE",
      route: "/api/remove",
      status_code: "204",
    });
  });

  it("records metrics on error (tap error branch)", async () => {
    const req = { method: "GET", path: "/error", route: { path: "/error" } };
    const res = { statusCode: 500 };
    const context = buildContext(req, res);
    const next: CallHandler = {
      handle: () => throwError(() => new Error("boom")),
    };

    await expect(
      firstValueFrom(interceptor.intercept(context, next)),
    ).rejects.toThrow("boom");

    expect(mockCounter.inc).toHaveBeenCalledWith({
      method: "GET",
      route: "/error",
      status_code: "500",
    });

    expect(mockHistogram.observe).toHaveBeenCalledWith(
      expect.objectContaining({
        labels: { method: "GET", route: "/error", status_code: "500" },
      }),
    );
  });

  it("passes the observed duration as a non-negative number", async () => {
    const req = { method: "GET", path: "/timing", route: { path: "/timing" } };
    const res = { statusCode: 200 };
    const context = buildContext(req, res);
    const next: CallHandler = { handle: () => of("response") };

    await firstValueFrom(interceptor.intercept(context, next));

    const call = mockHistogram.observe.mock.calls[0] as [
      { labels: unknown; value: number },
    ];
    expect(call[0].value).toBeGreaterThanOrEqual(0);
  });

  it("attaches exemplarLabels when a valid OTel span is active", async () => {
    const mockSpanContext = {
      traceId: "abcdef1234567890abcdef1234567890",
      spanId: "1234567890abcdef",
      traceFlags: 1,
    };
    const mockSpan = {
      spanContext: vi.fn().mockReturnValue(mockSpanContext),
    };
    vi.spyOn(otelApi.trace, "getActiveSpan").mockReturnValue(mockSpan);

    const req = {
      method: "GET",
      path: "/traced",
      route: { path: "/traced" },
    };
    const res = { statusCode: 200 };
    const context = buildContext(req, res);
    const next: CallHandler = { handle: () => of("ok") };

    await firstValueFrom(interceptor.intercept(context, next));

    expect(mockHistogram.observe).toHaveBeenCalledWith(
      expect.objectContaining({
        exemplarLabels: {
          traceId: "abcdef1234567890abcdef1234567890",
          spanId: "1234567890abcdef",
        },
      }),
    );
  });

  it("observes without exemplarLabels when no valid span is active", async () => {
    vi.spyOn(otelApi.trace, "getActiveSpan").mockReturnValue(undefined);

    const req = { method: "GET", path: "/nospan", route: { path: "/nospan" } };
    const res = { statusCode: 200 };
    const context = buildContext(req, res);
    const next: CallHandler = { handle: () => of("ok") };

    await firstValueFrom(interceptor.intercept(context, next));

    expect(mockHistogram.observe).toHaveBeenCalled();
    const call = mockHistogram.observe.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(call[0]).not.toHaveProperty("exemplarLabels");
  });
});
