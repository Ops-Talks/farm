import { Logger } from "@nestjs/common";
import { HttpService } from "@nestjs/axios";
import { firstValueFrom } from "rxjs";
import { ConfigService } from "@nestjs/config";
import { CircuitBreakerService } from "../../common/circuit-breaker/circuit-breaker.service.ts";
import { validateResponse } from "../../common/http/validate-response.ts";
import { ElasticsearchClusterHealth } from "../../common/http/external-response.dto.ts";
import type { ExternalElasticsearch } from "./elastic-stack.types.ts";

/**
 * External Elasticsearch cluster reachability probe.
 */
export class ElasticStackExternalService {
  private readonly logger = new Logger("ElasticStackService");

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
    private readonly cb: CircuitBreakerService,
  ) {}

  // ---------------------------------------------------------------------------
  // External Elasticsearch probe
  // ---------------------------------------------------------------------------

  /**
   * Probes the externally configured Elasticsearch cluster by calling its
   * _cluster/health endpoint with a hard 3-second timeout.
   *
   * The cluster URL is read from the "elasticsearch.url" config key, which
   * maps to the ELASTICSEARCH_URL environment variable.  When no URL is
   * configured the method returns { reachable: false } immediately without
   * making any network request.
   *
   * The configured URL is NEVER included in the returned object to prevent
   * accidental credential or hostname leakage through the API response.
   *
   * @returns Reachability status and optional cluster health colour
   */
  async getExternalElasticsearch(): Promise<ExternalElasticsearch> {
    const url = this.configService.get<string>("elasticsearch.url");
    if (!url) {
      return { reachable: false };
    }

    try {
      const response = await this.cb.fire("elastic-stack", () =>
        firstValueFrom(
          this.httpService.get(`${url}/_cluster/health`, {
            timeout: 3000,
            validateStatus: () => true,
          }),
        ),
      );

      if (response.status >= 400) {
        this.logger.warn(
          `External Elasticsearch health check returned HTTP ${response.status}`,
        );
        return { reachable: false };
      }

      const body = validateResponse(
        ElasticsearchClusterHealth,
        response.data,
        "ElasticStackService.getExternalElasticsearch",
        this.logger,
      );

      const rawStatus = (body.status ?? "").toLowerCase();
      const clusterHealth: ExternalElasticsearch["clusterHealth"] =
        rawStatus === "green" || rawStatus === "yellow" || rawStatus === "red"
          ? rawStatus
          : undefined;

      return { reachable: true, clusterHealth };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `External Elasticsearch health probe failed: ${message}`,
      );
      return { reachable: false };
    }
  }
}
