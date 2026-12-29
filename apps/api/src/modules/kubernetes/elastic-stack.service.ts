import { Injectable } from "@nestjs/common";
import { HttpService } from "@nestjs/axios";
import { ConfigService } from "@nestjs/config";
import { KubernetesService } from "./kubernetes.service.ts";
import { CircuitBreakerService } from "../../common/circuit-breaker/circuit-breaker.service.ts";
import { ElasticStackKubernetesService } from "./elastic-stack-k8s.service.ts";
import { ElasticStackExternalService } from "./elastic-stack-external.service.ts";
import type {
  EckBeat,
  EckElasticsearch,
  EckKibana,
  EckLogstash,
  ElasticStackResult,
  ExternalElasticsearch,
  FluentBitDaemonSet,
  FluentdDaemonSet,
  LogstashDeployment,
} from "./elastic-stack.types.ts";

export * from "./elastic-stack.types.ts";

/**
 * Facade for Elastic Stack discovery across ECK CRDs, in-cluster Helm
 * deployments and an externally configured Elasticsearch cluster.
 *
 * Every public method degrades gracefully: HTTP 404 responses (CRD absent)
 * are logged at DEBUG level and an empty default is returned; all other errors
 * are logged at WARN. Safe empty defaults ensure a partial cluster
 * configuration never causes a 500 response upstream.
 */
@Injectable()
export class ElasticStackService {
  private readonly k8sService: ElasticStackKubernetesService;
  private readonly externalService: ElasticStackExternalService;

  constructor(
    httpService: HttpService,
    kubernetesService: KubernetesService,
    configService: ConfigService,
    cb: CircuitBreakerService,
  ) {
    this.k8sService = new ElasticStackKubernetesService(kubernetesService);
    this.externalService = new ElasticStackExternalService(
      httpService,
      configService,
      cb,
    );
  }

  getEckElasticsearch(namespace?: string): Promise<EckElasticsearch[]> {
    return this.k8sService.getEckElasticsearch(namespace);
  }

  getEckKibana(namespace?: string): Promise<EckKibana[]> {
    return this.k8sService.getEckKibana(namespace);
  }

  getEckBeats(namespace?: string): Promise<EckBeat[]> {
    return this.k8sService.getEckBeats(namespace);
  }

  getEckLogstash(namespace?: string): Promise<EckLogstash[]> {
    return this.k8sService.getEckLogstash(namespace);
  }

  getFluentBit(namespace?: string): Promise<FluentBitDaemonSet[]> {
    return this.k8sService.getFluentBit(namespace);
  }

  getFluentd(namespace?: string): Promise<FluentdDaemonSet[]> {
    return this.k8sService.getFluentd(namespace);
  }

  getLogstashDeployment(namespace?: string): Promise<LogstashDeployment[]> {
    return this.k8sService.getLogstashDeployment(namespace);
  }

  getExternalElasticsearch(): Promise<ExternalElasticsearch> {
    return this.externalService.getExternalElasticsearch();
  }

  async getAll(namespace?: string): Promise<ElasticStackResult> {
    const [
      esResult,
      kibanaResult,
      logstashEckResult,
      beatsResult,
      fluentBitResult,
      fluentdResult,
      logstashHelmResult,
      externalResult,
    ] = await Promise.allSettled([
      this.getEckElasticsearch(namespace),
      this.getEckKibana(namespace),
      this.getEckLogstash(namespace),
      this.getEckBeats(namespace),
      this.getFluentBit(namespace),
      this.getFluentd(namespace),
      this.getLogstashDeployment(namespace),
      this.getExternalElasticsearch(),
    ]);

    return {
      eck: {
        elasticsearch: esResult.status === "fulfilled" ? esResult.value : [],
        kibana: kibanaResult.status === "fulfilled" ? kibanaResult.value : [],
        logstash:
          logstashEckResult.status === "fulfilled"
            ? logstashEckResult.value
            : [],
        beats: beatsResult.status === "fulfilled" ? beatsResult.value : [],
      },
      inCluster: {
        fluentBit:
          fluentBitResult.status === "fulfilled" ? fluentBitResult.value : [],
        fluentd:
          fluentdResult.status === "fulfilled" ? fluentdResult.value : [],
        logstash:
          logstashHelmResult.status === "fulfilled"
            ? logstashHelmResult.value
            : [],
      },
      external:
        externalResult.status === "fulfilled"
          ? externalResult.value
          : { reachable: false },
    };
  }
}
