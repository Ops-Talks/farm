import { vi } from "vitest";
import { ExecutionContext, CallHandler } from "@nestjs/common";
import { firstValueFrom, of, throwError } from "rxjs";
import { ApiVersionInterceptor } from "./api-version.interceptor.ts";

describe("ApiVersionInterceptor", () => {
  let interceptor: ApiVersionInterceptor;

  beforeEach(() => {
    interceptor = new ApiVersionInterceptor();
  });

  /**
   * Builds a minimal ExecutionContext stub with a mock response object that
   * records setHeader calls so assertions can inspect them.
   */
  function buildContext(res: Record<string, unknown>): ExecutionContext {
    return {
      switchToHttp: vi.fn().mockReturnValue({
        getResponse: vi.fn().mockReturnValue(res),
      }),
    } as unknown as ExecutionContext;
  }

  it("should be defined", () => {
    expect(interceptor).toBeDefined();
  });

  it("sets X-API-Version to '1' before calling next.handle()", () => {
    const setHeader = vi.fn();
    const context = buildContext({ setHeader, headersSent: false });
    const next: CallHandler = { handle: () => of({ data: "ok" }) };

    interceptor.intercept(context, next);

    expect(setHeader).toHaveBeenCalledWith("X-API-Version", "1");
  });

  it("sets X-API-Version even when the response body is null", async () => {
    const setHeader = vi.fn();
    const context = buildContext({ setHeader, headersSent: false });
    const next: CallHandler = { handle: () => of(null) };

    await firstValueFrom(interceptor.intercept(context, next));

    expect(setHeader).toHaveBeenCalledWith("X-API-Version", "1");
  });

  it("sets X-API-Version exactly once per request", () => {
    const setHeader = vi.fn();
    const context = buildContext({ setHeader, headersSent: false });
    const next: CallHandler = { handle: () => of("response") };

    interceptor.intercept(context, next);

    expect(setHeader).toHaveBeenCalledTimes(1);
  });

  it("sets X-API-Version even when the handler throws an error", async () => {
    const setHeader = vi.fn();
    const context = buildContext({ setHeader });
    const next: CallHandler = {
      handle: () => throwError(() => new Error("handler error")),
    };

    await expect(
      firstValueFrom(interceptor.intercept(context, next)),
    ).rejects.toThrow("handler error");

    expect(setHeader).toHaveBeenCalledWith("X-API-Version", "1");
  });

  it("passes the response value through without modification", async () => {
    const payload = { id: 1, name: "test" };
    const setHeader = vi.fn();
    const context = buildContext({ setHeader, headersSent: false });
    const next: CallHandler = { handle: () => of(payload) };

    const value = await firstValueFrom(interceptor.intercept(context, next));

    expect(value).toBe(payload);
  });

  it("skips setHeader when headers have already been sent", () => {
    const setHeader = vi.fn();
    // Simulates a controller that used @Res() and called res.send() before the
    // interceptor could act — e.g. TracesIngestController.
    const context = buildContext({ setHeader, headersSent: true });
    const next: CallHandler = { handle: () => of("response") };

    interceptor.intercept(context, next);

    expect(setHeader).not.toHaveBeenCalled();
  });
});
