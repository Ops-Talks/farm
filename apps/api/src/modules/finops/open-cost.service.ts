import { Injectable, Logger } from "@nestjs/common";
import { firstValueFrom } from "rxjs";
import { ConfigService } from "@nestjs/config";
import { HttpCircuitBreakerService } from "../../common/http/http-circuit-breaker.service.ts";
import { validateResponse } from "../../common/http/validate-response.ts";
import {
  OpenCostAllocationEntryDto,
  OpenCostAllocationResponse,
} from "../../common/http/external-response.dto.ts";

/**
 * Aggregated cost allocation returned by OpenCost for a single label selector.
 */
export interface OpenCostAllocation {
  cpuCost: number;
  memoryCost: number;
  pvCost: number;
  networkCost: number;
  totalCost: number;
  currency: string;
}

/**
 * Client service for the OpenCost Allocation API.
 * Returns null on any network or parse error rather than throwing.
 */
@Injectable()
export class OpenCostService {
  private readonly logger = new Logger(OpenCostService.name);
  private readonly baseUrl: string;

  constructor(
    private readonly httpCircuitBreaker: HttpCircuitBreakerService,
    private readonly configService: ConfigService,
  ) {
    this.baseUrl = this.configService.get<string>("opencost.url") ?? "";
  }

  /**
   * Fetches a cost allocation summary from OpenCost for a given label selector
   * and time window.
   *
   * @param labelSelector - Value of the Kubernetes `app` label to filter by
   * @param window        - OpenCost time window string (e.g. "7d", "30d")
   * @returns Parsed OpenCostAllocation, or null when OpenCost is unavailable
   */
  async getAllocation(
    labelSelector: string,
    window: string,
  ): Promise<OpenCostAllocation | null> {
    if (!this.baseUrl) {
      return null;
    }
    try {
      const url = `${this.baseUrl}/model/allocation?window=${encodeURIComponent(window)}&aggregate=label:app&filterLabels=app:${encodeURIComponent(labelSelector)}`;
      const response = await firstValueFrom(
        this.httpCircuitBreaker.get<{ data?: Record<string, unknown> }>(
          "open-cost",
          url,
          {
            validateStatus: () => true,
          },
        ),
      );
      if (response.status >= 400) {
        this.logger.warn(
          `OpenCost allocation request failed: ${response.status}`,
        );
        return null;
      }
      const data = validateResponse(
        OpenCostAllocationResponse,
        response.data,
        "OpenCostService.getAllocation",
        this.logger,
      );
      const allocations = data?.data;
      if (!allocations) return null;
      const entry = Object.values(allocations)[0] as
        Record<string, unknown> | undefined;
      if (!entry) return null;
      const validatedEntry = validateResponse(
        OpenCostAllocationEntryDto,
        entry,
        "OpenCostService.getAllocation",
        this.logger,
      );
      return {
        cpuCost: Number(validatedEntry.cpuCost ?? 0),
        memoryCost: Number(validatedEntry.memoryCost ?? 0),
        pvCost: Number(validatedEntry.pvCost ?? 0),
        networkCost: Number(validatedEntry.networkCost ?? 0),
        totalCost: Number(validatedEntry.totalCost ?? 0),
        currency: validatedEntry.currency ?? "USD",
      };
    } catch (error) {
      this.logger.error(
        `OpenCost error: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }
}
