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
export function createHttpCircuitBreakerMock(
  http: UnderlyingHttpMock = {},
): HttpCircuitBreakerService {
  return {
    get: vi.fn(
      (_integration: string, url: string, config?: unknown) =>
        http.get?.(url, config) as unknown,
    ),
    head: vi.fn(
      (_integration: string, url: string, config?: unknown) =>
        http.head?.(url, config) as unknown,
    ),
    post: vi.fn(
      (_integration: string, url: string, data?: unknown, config?: unknown) =>
        http.post?.(url, data, config) as unknown,
    ),
    put: vi.fn(
      (_integration: string, url: string, data?: unknown, config?: unknown) =>
        http.put?.(url, data, config) as unknown,
    ),
    patch: vi.fn(
      (_integration: string, url: string, data?: unknown, config?: unknown) =>
        http.patch?.(url, data, config) as unknown,
    ),
    delete: vi.fn(
      (_integration: string, url: string, config?: unknown) =>
        http.delete?.(url, config) as unknown,
    ),
  } as unknown as HttpCircuitBreakerService;
}
