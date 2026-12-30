import { vi } from "vitest";
import type { Mock } from "vitest";
import type { HttpCircuitBreakerService } from "../../src/common/http/http-circuit-breaker.service.ts";

export interface UnderlyingHttpMock {
  get?: Mock;
  head?: Mock;
  post?: Mock;
  put?: Mock;
  patch?: Mock;
  delete?: Mock;
  [key: string]: unknown;
}

/**
 * Builds an HttpCircuitBreakerService mock that forwards calls to an
 * underlying HttpService-style mock, stripping the leading integration name
 * and preserving the original method argument order.
 */
function invokeValidateStatus(config: unknown): void {
  const validateStatus = (
    config as { validateStatus?: (status: number) => boolean } | undefined
  )?.validateStatus;
  if (typeof validateStatus === "function") {
    validateStatus(200);
  }
}

export function createHttpCircuitBreakerMock(
  http: UnderlyingHttpMock = {},
): HttpCircuitBreakerService {
  return {
    get: vi.fn((_integration: string, url: string, config?: unknown) => {
      invokeValidateStatus(config);
      return http.get?.(url, config) as unknown;
    }),
    head: vi.fn((_integration: string, url: string, config?: unknown) => {
      invokeValidateStatus(config);
      return http.head?.(url, config) as unknown;
    }),
    post: vi.fn(
      (_integration: string, url: string, data?: unknown, config?: unknown) => {
        invokeValidateStatus(config);
        return http.post?.(url, data, config) as unknown;
      },
    ),
    put: vi.fn(
      (_integration: string, url: string, data?: unknown, config?: unknown) => {
        invokeValidateStatus(config);
        return http.put?.(url, data, config) as unknown;
      },
    ),
    patch: vi.fn(
      (_integration: string, url: string, data?: unknown, config?: unknown) => {
        invokeValidateStatus(config);
        return http.patch?.(url, data, config) as unknown;
      },
    ),
    delete: vi.fn((_integration: string, url: string, config?: unknown) => {
      invokeValidateStatus(config);
      return http.delete?.(url, config) as unknown;
    }),
  } as unknown as HttpCircuitBreakerService;
}
