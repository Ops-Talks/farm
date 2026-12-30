import { GatewayTimeoutException, Injectable, Optional } from "@nestjs/common";
import { HttpService } from "@nestjs/axios";
import { ConfigService } from "@nestjs/config";
import { CircuitBreakerService } from "../circuit-breaker/circuit-breaker.service.ts";
import { AxiosRequestConfig, AxiosResponse, isAxiosError } from "axios";
import { Observable, from, firstValueFrom } from "rxjs";

export type HttpMethod = "get" | "post" | "put" | "patch" | "delete" | "head";

const DEFAULT_HTTP_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_REDIRECTS = 5;

@Injectable()
export class HttpCircuitBreakerService {
  private readonly defaultTimeout: number;
  private readonly defaultMaxRedirects: number;

  constructor(
    private readonly httpService: HttpService,
    private readonly circuitBreaker: CircuitBreakerService,
    @Optional() private readonly configService?: ConfigService,
  ) {
    this.defaultTimeout = this.readPositiveNumber(
      "http.timeout",
      DEFAULT_HTTP_TIMEOUT_MS,
    );
    this.defaultMaxRedirects = this.readNonNegativeNumber(
      "http.maxRedirects",
      DEFAULT_MAX_REDIRECTS,
    );
  }

  private readPositiveNumber(key: string, fallback: number): number {
    const value = this.configService?.get<number>(key, fallback);
    return typeof value === "number" && Number.isFinite(value) && value > 0
      ? value
      : fallback;
  }

  private readNonNegativeNumber(key: string, fallback: number): number {
    const value = this.configService?.get<number>(key, fallback);
    return typeof value === "number" && Number.isFinite(value) && value >= 0
      ? value
      : fallback;
  }

  get<T = unknown>(
    integration: string,
    url: string,
    config?: AxiosRequestConfig,
  ): Observable<AxiosResponse<T>> {
    return this.request<T>(integration, "get", url, undefined, config);
  }

  head<T = unknown>(
    integration: string,
    url: string,
    config?: AxiosRequestConfig,
  ): Observable<AxiosResponse<T>> {
    return this.request<T>(integration, "head", url, undefined, config);
  }

  post<T = unknown>(
    integration: string,
    url: string,
    data?: unknown,
    config?: AxiosRequestConfig,
  ): Observable<AxiosResponse<T>> {
    return this.request<T>(integration, "post", url, data, config);
  }

  put<T = unknown>(
    integration: string,
    url: string,
    data?: unknown,
    config?: AxiosRequestConfig,
  ): Observable<AxiosResponse<T>> {
    return this.request<T>(integration, "put", url, data, config);
  }

  patch<T = unknown>(
    integration: string,
    url: string,
    data?: unknown,
    config?: AxiosRequestConfig,
  ): Observable<AxiosResponse<T>> {
    return this.request<T>(integration, "patch", url, data, config);
  }

  delete<T = unknown>(
    integration: string,
    url: string,
    config?: AxiosRequestConfig,
  ): Observable<AxiosResponse<T>> {
    return this.request<T>(integration, "delete", url, undefined, config);
  }

  /**
   * Executes an HTTP request through the integration's circuit breaker.
   *
   * A per-call timeout is enforced with an AbortController so the underlying
   * axios request is cancelled when the deadline elapses. Caller config is
   * merged over defaults (timeout, maxRedirects) without dropping headers or
   * validateStatus semantics.
   */
  request<T = unknown>(
    integration: string,
    method: HttpMethod,
    url: string,
    data?: unknown,
    config?: AxiosRequestConfig,
  ): Observable<AxiosResponse<T>> {
    const timeout = this.resolveEffectiveTimeout(config?.timeout);
    return from(
      this.circuitBreaker.fire(integration, () =>
        this.performRequest<T>(integration, method, url, data, config, timeout),
      ),
    );
  }

  /**
   * Derives the effective wrapper timeout. Caller timeouts are clamped to the
   * configured `http.timeout` ceiling so the breaker timeout (configured with
   * a buffer above `http.timeout`) always fires after the wrapper abort.
   */
  private resolveEffectiveTimeout(requested?: number): number {
    if (
      typeof requested === "number" &&
      Number.isFinite(requested) &&
      requested > 0
    ) {
      return Math.min(requested, this.defaultTimeout);
    }
    return this.defaultTimeout;
  }

  private async performRequest<T>(
    integration: string,
    method: HttpMethod,
    url: string,
    data: unknown,
    config: AxiosRequestConfig | undefined,
    timeout: number,
  ): Promise<AxiosResponse<T>> {
    const mergedConfig: AxiosRequestConfig = {
      maxRedirects: this.defaultMaxRedirects,
      ...config,
      timeout,
    };

    const controller = new AbortController();
    const callerSignal = config?.signal as AbortSignal | undefined;
    let callerAbortHandler: (() => void) | undefined;
    if (callerSignal) {
      if (callerSignal.aborted) {
        controller.abort(callerSignal.reason);
      } else {
        callerAbortHandler = () => controller.abort(callerSignal.reason);
        callerSignal.addEventListener("abort", callerAbortHandler, {
          once: true,
        });
      }
    }

    let timer: ReturnType<typeof setTimeout> | undefined;

    mergedConfig.timeout = timeout;
    mergedConfig.signal = controller.signal;
    const timeoutRejection = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(this.timeoutException(integration, timeout));
      }, timeout);
      timer.unref?.();
    });

    try {
      const responsePromise = firstValueFrom(
        this.dispatch<T>(method, url, data, mergedConfig),
      );
      return await Promise.race([responsePromise, timeoutRejection]);
    } catch (err) {
      if (err instanceof GatewayTimeoutException) {
        throw err;
      }
      if (this.isTimeoutOrAbortError(err)) {
        throw this.timeoutException(integration, timeout);
      }
      throw err;
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
      if (callerAbortHandler && callerSignal) {
        callerSignal.removeEventListener("abort", callerAbortHandler);
      }
    }
  }

  private timeoutException(
    integration: string,
    timeout: number,
  ): GatewayTimeoutException {
    return new GatewayTimeoutException({
      errorCode: "INTEGRATION_TIMEOUT",
      integration,
      timeoutMs: timeout,
    });
  }

  private isTimeoutOrAbortError(err: unknown): boolean {
    if (isAxiosError(err)) {
      return (
        err.code === "ECONNABORTED" ||
        err.code === "ETIMEDOUT" ||
        err.code === "ERR_CANCELED"
      );
    }
    if (err instanceof Error) {
      return (
        err.name === "AbortError" ||
        err.name === "TimeoutError" ||
        err.name === "CanceledError"
      );
    }
    return false;
  }

  private dispatch<T>(
    method: HttpMethod,
    url: string,
    data: unknown,
    config: AxiosRequestConfig,
  ): Observable<AxiosResponse<T>> {
    switch (method) {
      case "get":
        return this.httpService.get<T>(url, config);
      case "head":
        return this.httpService.head<T>(url, config);
      case "post":
        return this.httpService.post<T>(url, data, config);
      case "put":
        return this.httpService.put<T>(url, data, config);
      case "patch":
        return this.httpService.patch<T>(url, data, config);
      case "delete":
        return this.httpService.delete<T>(url, config);
    }
  }
}
