import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Logger, Optional } from "@nestjs/common";
import { HttpCircuitBreakerService } from "../../common/http/http-circuit-breaker.service.ts";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Job } from "bullmq";
import { QUEUE_NAMES } from "../../common/queues/queue-names.ts";
import { EventsGateway } from "../../common/events/events.gateway.ts";
import {
  FarmEvent,
  PipelineStageUpdatedPayload,
} from "../../common/events/events.interfaces.ts";
import {
  PipelineRun,
  PipelineRunStatus,
  StageResult,
} from "./entities/pipeline-run.entity.ts";
import { Pipeline } from "./entities/pipeline.entity.ts";
import {
  HelmDeployExecutor,
  HelmDeployConfig,
} from "../helm/helm-deploy.executor.ts";
import { BuildStageExecutor } from "./build-stage.executor.ts";
import { InfracostStageExecutor } from "./infracost-stage.executor.ts";
import {
  AwsEcsExecutor,
  AwsEcsDeployConfig,
} from "../cloud/executors/aws-ecs.executor.ts";
import {
  AwsLambdaExecutor,
  AwsLambdaDeployConfig,
} from "../cloud/executors/aws-lambda.executor.ts";
import {
  GcpCloudRunExecutor,
  GcpCloudRunDeployConfig,
} from "../cloud/executors/gcp-cloud-run.executor.ts";
import {
  AzureContainerAppsExecutor,
  AzureContainerAppsDeployConfig,
} from "../cloud/executors/azure-container-apps.executor.ts";
import { CloudSecretsService } from "../cloud/cloud-secrets.service.ts";
import { IntegrationCredential } from "../integrations/entities/integration-credential.entity.ts";
import { GitHubActionsService } from "../integrations/github-actions.service.ts";
import { ArgoCDService } from "../integrations/argocd.service.ts";
import { DeploymentsService } from "../environments/deployments.service.ts";
import { PipelineKeycloakSecretResolver } from "./pipeline-keycloak-secret-resolver.ts";
import { CredentialCryptoService } from "../../common/crypto/credential-crypto.service.ts";

/**
 * Job payload for a pipeline execution task.
 */
export interface PipelineExecutionJobData {
  pipelineId: string;
  runId: string;
  triggeredBy: string;
  /**
   * When set, the processor skips all stages whose order is less than this
   * value. Used when resuming a run after an approval stage is approved.
   */
  resumeFromStageOrder?: number;
}

/**
 * BullMQ worker that executes pipeline runs stage by stage,
 * streaming log lines via WebSocket and persisting results to the database.
 */
@Processor(QUEUE_NAMES.PIPELINE_EXECUTION)
export class PipelineProcessor extends WorkerHost {
  private readonly logger = new Logger(PipelineProcessor.name);

  private readonly keycloakResolver: PipelineKeycloakSecretResolver;

  constructor(
    private readonly httpCircuitBreaker: HttpCircuitBreakerService,
    @InjectRepository(PipelineRun)
    private readonly runRepository: Repository<PipelineRun>,
    @InjectRepository(Pipeline)
    private readonly pipelineRepository: Repository<Pipeline>,
    private readonly eventsGateway: EventsGateway,
    @Optional() private readonly helmDeployExecutor?: HelmDeployExecutor,
    @Optional() private readonly buildStageExecutor?: BuildStageExecutor,
    @Optional() private readonly infracostExecutor?: InfracostStageExecutor,
    @Optional() private readonly awsEcsExecutor?: AwsEcsExecutor,
    @Optional() private readonly awsLambdaExecutor?: AwsLambdaExecutor,
    @Optional() private readonly gcpCloudRunExecutor?: GcpCloudRunExecutor,
    @Optional()
    private readonly azureContainerAppsExecutor?: AzureContainerAppsExecutor,
    @Optional() private readonly cloudSecretsService?: CloudSecretsService,
    @Optional()
    @InjectRepository(IntegrationCredential)
    private readonly credentialRepository?: Repository<IntegrationCredential>,
    @Optional() private readonly githubActionsService?: GitHubActionsService,
    @Optional() private readonly argoCDService?: ArgoCDService,
    @Optional() private readonly deploymentsService?: DeploymentsService,
    @Optional()
    private readonly credentialCryptoService?: CredentialCryptoService,
  ) {
    super();
    this.keycloakResolver = new PipelineKeycloakSecretResolver(
      httpCircuitBreaker,
      credentialRepository,
      credentialCryptoService,
    );
  }

  /**
   * Processes a pipeline execution job.
   * Iterates through each stage in order, emits live log events, and
   * persists the final run status.
   *
   * When `job.data.resumeFromStageOrder` is present the processor skips
   * the initial run-setup block (status reset, startedAt, stageResults
   * clear) and only executes stages whose order is >= the provided value.
   */
  async process(job: Job<PipelineExecutionJobData>): Promise<void> {
    const { pipelineId, runId, resumeFromStageOrder } = job.data;
    this.logger.log(
      `Processing pipeline run ${runId} for pipeline ${pipelineId}` +
        (resumeFromStageOrder !== undefined
          ? ` (resuming from stage order ${resumeFromStageOrder})`
          : ""),
    );

    const run = await this.runRepository.findOne({ where: { id: runId } });
    if (!run) {
      this.logger.error(`Run ${runId} not found — aborting job`);
      return;
    }

    // Guard against a cancellation that raced with the job being picked up.
    if (run.status === PipelineRunStatus.CANCELLED) {
      this.logger.warn(`Run ${runId} is already cancelled — aborting job`);
      return;
    }

    const isResume = resumeFromStageOrder !== undefined;

    if (!isResume) {
      run.status = PipelineRunStatus.RUNNING;
      run.startedAt = new Date();
      run.stageResults = [];
      await this.runRepository.save(run);
    }

    const pipeline = await this.pipelineRepository.findOne({
      where: { id: pipelineId },
    });

    if (!pipeline) {
      await this.failRun(run, "Pipeline definition not found");
      return;
    }

    const allStages = [...pipeline.stages].sort((a, b) => a.order - b.order);
    const stages = isResume
      ? allStages.filter((s) => s.order >= resumeFromStageOrder)
      : allStages;

    try {
      for (const stage of stages) {
        // Check for cancellation before starting each stage.
        const freshRun = await this.runRepository.findOne({
          where: { id: runId },
        });
        if (freshRun?.status === PipelineRunStatus.CANCELLED) {
          this.logger.warn(
            `Run ${runId} was cancelled — stopping before stage "${stage.name}"`,
          );
          return;
        }

        const stageResult: StageResult = {
          stageId: stage.id,
          status: "running",
          startedAt: new Date().toISOString(),
          finishedAt: null,
          output: null,
        };

        // Resolve keycloak:// secret URIs in the stage config before execution.
        const orgId =
          (stage.config["orgId"] as string | undefined) ??
          pipeline.organizationId ??
          "";
        const resolvedConfig = await this.resolveKeycloakSecrets(
          stage.config,
          orgId,
        );
        stage.config = resolvedConfig;

        this.emitLog(
          runId,
          stage.name,
          `Starting stage "${stage.name}" (type: ${stage.type})`,
        );

        if (stage.type === "approval") {
          stageResult.status = "waiting_approval";
          stageResult.finishedAt = new Date().toISOString();
          run.stageResults = [...(run.stageResults ?? []), stageResult];
          run.status = PipelineRunStatus.WAITING_APPROVAL;
          await this.runRepository.save(run);

          this.emitLog(
            runId,
            stage.name,
            `Stage "${stage.name}" is waiting for approval`,
          );
          this.eventsGateway.server?.emit(
            FarmEvent.PIPELINE_RUN_UPDATED,
            this.buildRunSummary(run),
          );
          return;
        }

        // Dispatch deploy stages with engine=helm to the HelmDeployExecutor.
        if (
          stage.type === "deploy" &&
          stage.config?.engine === "helm" &&
          this.helmDeployExecutor
        ) {
          const helmConfig = stage.config as unknown as HelmDeployConfig;
          const result = await this.helmDeployExecutor.execute(
            helmConfig,
            (msg) => this.emitLog(runId, stage.name, msg),
          );
          stageResult.status = result.success ? "succeeded" : "failed";
          stageResult.output = result.output;
        } else if (
          stage.type === "deploy" &&
          stage.config?.engine === "aws-ecs" &&
          this.awsEcsExecutor
        ) {
          // Resolve any secret refs in the stage config before executing.
          const resolvedConfig = this.cloudSecretsService
            ? await this.cloudSecretsService.resolveConfigSecrets(
                stage.config,
                (stage.config as unknown as { orgId?: string }).orgId ?? "",
              )
            : stage.config;
          const result = await this.awsEcsExecutor.execute(
            resolvedConfig as unknown as AwsEcsDeployConfig,
            (msg) => this.emitLog(runId, stage.name, msg),
          );
          stageResult.status = result.success ? "succeeded" : "failed";
          stageResult.output = result.output;
        } else if (
          stage.type === "deploy" &&
          stage.config?.engine === "aws-lambda" &&
          this.awsLambdaExecutor
        ) {
          const resolvedConfig = this.cloudSecretsService
            ? await this.cloudSecretsService.resolveConfigSecrets(
                stage.config,
                (stage.config as unknown as { orgId?: string }).orgId ?? "",
              )
            : stage.config;
          const result = await this.awsLambdaExecutor.execute(
            resolvedConfig as unknown as AwsLambdaDeployConfig,
            (msg) => this.emitLog(runId, stage.name, msg),
          );
          stageResult.status = result.success ? "succeeded" : "failed";
          stageResult.output = result.output;
        } else if (
          stage.type === "deploy" &&
          stage.config?.engine === "gcp-cloud-run" &&
          this.gcpCloudRunExecutor
        ) {
          const resolvedConfig = this.cloudSecretsService
            ? await this.cloudSecretsService.resolveConfigSecrets(
                stage.config,
                (stage.config as unknown as { orgId?: string }).orgId ?? "",
              )
            : stage.config;
          const result = await this.gcpCloudRunExecutor.execute(
            resolvedConfig as unknown as GcpCloudRunDeployConfig,
            (msg) => this.emitLog(runId, stage.name, msg),
          );
          stageResult.status = result.success ? "succeeded" : "failed";
          stageResult.output = result.output;
        } else if (
          stage.type === "deploy" &&
          stage.config?.engine === "azure-container-apps" &&
          this.azureContainerAppsExecutor
        ) {
          const resolvedConfig = this.cloudSecretsService
            ? await this.cloudSecretsService.resolveConfigSecrets(
                stage.config,
                (stage.config as unknown as { orgId?: string }).orgId ?? "",
              )
            : stage.config;
          const result = await this.azureContainerAppsExecutor.execute(
            resolvedConfig as unknown as AzureContainerAppsDeployConfig,
            (msg) => this.emitLog(runId, stage.name, msg),
          );
          stageResult.status = result.success ? "succeeded" : "failed";
          stageResult.output = result.output;
        } else if (stage.type === "build" && this.buildStageExecutor) {
          // Dispatch build stages to BuildStageExecutor.
          const result = await this.buildStageExecutor.execute(
            stage,
            run,
            (msg) => this.emitLog(runId, stage.name, msg),
          );
          stageResult.status = result.success ? "succeeded" : "failed";
          stageResult.output = result.output;
        } else if (stage.type === "infracost" && this.infracostExecutor) {
          // Dispatch infracost stages to InfracostStageExecutor.
          const result = await this.infracostExecutor.execute(
            stage,
            run,
            (msg) => this.emitLog(runId, stage.name, msg),
          );
          stageResult.status = result.success ? "succeeded" : "failed";
          stageResult.output = result.output;
          if (!result.success) {
            run.status = PipelineRunStatus.FAILED;
          }
        } else if (
          stage.backend?.provider === "github-actions" &&
          this.githubActionsService
        ) {
          const { workflowId, ref = "main" } = stage.backend;
          if (!workflowId) {
            stageResult.status = "failed";
            stageResult.output = "github-actions backend requires workflowId";
          } else {
            const ghOrgId =
              (stage.config["orgId"] as string | undefined) ??
              pipeline.organizationId ??
              "";
            try {
              const triggeredRun =
                await this.githubActionsService.triggerWorkflow(
                  ghOrgId,
                  workflowId,
                  ref,
                );
              if (triggeredRun) {
                stageResult.externalRunId = String(triggeredRun.id);
                stageResult.externalRunUrl = triggeredRun.htmlUrl;
                stageResult.status = "running";
                stageResult.output = `GitHub Actions run ${triggeredRun.id} triggered: ${triggeredRun.htmlUrl}`;
              } else {
                stageResult.status = "running";
                stageResult.output =
                  "GitHub Actions run triggered (run ID not yet available)";
              }
            } catch (err) {
              stageResult.status = "failed";
              stageResult.output =
                err instanceof Error ? err.message : String(err);
            }
          }
        } else if (stage.backend?.provider === "argocd" && this.argoCDService) {
          const { appName } = stage.backend;
          const acdOrgId =
            (stage.config["orgId"] as string | undefined) ??
            pipeline.organizationId ??
            "";
          if (!appName) {
            stageResult.status = "failed";
            stageResult.output = "argocd backend requires appName";
          } else {
            try {
              await this.argoCDService.syncApplication(acdOrgId, appName);
              stageResult.status = "running";
              stageResult.output = `ArgoCD sync triggered for ${appName}`;
            } catch (err) {
              stageResult.status = "failed";
              stageResult.output =
                err instanceof Error ? err.message : String(err);
            }
          }
        } else {
          // Simulate work for all other stage types.
          await new Promise<void>((resolve) => setTimeout(resolve, 500));
          stageResult.status = "succeeded";
          stageResult.output = `Stage "${stage.name}" completed successfully`;
        }

        // Auto-create a Deployment record when a deploy stage succeeds synchronously.
        if (
          stageResult.status === "succeeded" &&
          stage.backend?.componentId &&
          stage.backend?.environmentId &&
          this.deploymentsService
        ) {
          try {
            const deployment = await this.deploymentsService.create({
              componentId: stage.backend.componentId,
              environmentId: stage.backend.environmentId,
              version:
                typeof run.metadata?.["version"] === "string"
                  ? run.metadata["version"]
                  : "latest",
              deployedBy: run.triggeredBy,
              description: `Auto-created by pipeline run ${run.id}`,
              pipelineRunId: run.id,
            });
            run.deploymentId = deployment.id;
            this.logger.log(
              `Auto-created deployment ${deployment.id} from pipeline run ${run.id}`,
            );
          } catch (err) {
            this.logger.warn(
              `Failed to auto-create deployment from pipeline run ${run.id}: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
        }

        // Only set finishedAt for synchronously completed stages; external
        // backends (github-actions, argocd) will update it via webhook.
        if (stageResult.status !== "running") {
          stageResult.finishedAt = new Date().toISOString();
        }
        run.stageResults = [...(run.stageResults ?? []), stageResult];

        // Emit per-stage update event.
        const stagePayload: PipelineStageUpdatedPayload = {
          runId,
          pipelineId,
          stageId: stage.id,
          status: stageResult.status,
          externalRunId: stageResult.externalRunId ?? null,
          externalRunUrl: stageResult.externalRunUrl ?? null,
          startedAt: stageResult.startedAt,
          finishedAt: stageResult.finishedAt,
          timestamp: new Date().toISOString(),
        };
        this.eventsGateway.server?.emit(
          FarmEvent.PIPELINE_STAGE_UPDATED,
          stagePayload,
        );

        this.emitLog(
          runId,
          stage.name,
          `Stage "${stage.name}" ${stageResult.status}`,
        );

        // For delegated external backend stages the run stays RUNNING until
        // a webhook drives it to a terminal state.
        if (stageResult.status === "running") {
          run.status = PipelineRunStatus.RUNNING;
          await this.runRepository.save(run);
          this.logger.log(
            `Pipeline run ${runId} is waiting for external stage "${stage.name}" to complete`,
          );
          this.eventsGateway.server?.emit(
            FarmEvent.PIPELINE_RUN_UPDATED,
            this.buildRunSummary(run),
          );
          return;
        }

        // Abort the run immediately if any non-approval stage has failed.
        if (stageResult.status === "failed") {
          await this.failRun(
            run,
            `Stage "${stage.name}" failed: ${stageResult.output ?? "unknown error"}`,
          );
          return;
        }
      }

      run.status = PipelineRunStatus.SUCCEEDED;
      run.finishedAt = new Date();
      run.durationMs = run.startedAt
        ? run.finishedAt.getTime() - run.startedAt.getTime()
        : null;

      await this.runRepository.save(run);

      this.logger.log(`Pipeline run ${runId} succeeded`);
      this.eventsGateway.server?.emit(
        FarmEvent.PIPELINE_RUN_UPDATED,
        this.buildRunSummary(run),
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.failRun(run, message);
    }
  }

  /**
   * Marks the run as failed, persists the record, and emits an update event.
   */
  private async failRun(run: PipelineRun, reason: string): Promise<void> {
    run.status = PipelineRunStatus.FAILED;
    run.finishedAt = new Date();
    run.durationMs = run.startedAt
      ? run.finishedAt.getTime() - run.startedAt.getTime()
      : null;

    await this.runRepository.save(run);

    this.logger.error(`Pipeline run ${run.id} failed: ${reason}`);
    this.eventsGateway.server?.emit(
      FarmEvent.PIPELINE_RUN_UPDATED,
      this.buildRunSummary(run),
    );
  }

  /**
   * Emits a single log line for a stage via the WebSocket gateway.
   */
  private emitLog(runId: string, stageName: string, message: string): void {
    this.eventsGateway.server?.emit(FarmEvent.PIPELINE_LOG, {
      runId,
      stage: stageName,
      message,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Builds a lightweight run summary object for event payloads.
   */
  private buildRunSummary(run: PipelineRun): Record<string, unknown> {
    return {
      id: run.id,
      pipelineId: run.pipelineId,
      status: run.status,
      triggeredBy: run.triggeredBy,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      durationMs: run.durationMs,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Scans a stage config object for values matching the `keycloak://` URI
   * scheme and resolves each to a short-lived access token.  All other values
   * are returned unchanged.
   *
   * @param config - Arbitrary stage config record
   * @param orgId - Organization UUID used to look up the credential
   * @returns A new config record with keycloak:// values replaced by tokens
   */
  async resolveKeycloakSecrets(
    config: Record<string, unknown>,
    orgId: string,
  ): Promise<Record<string, unknown>> {
    const resolved: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(config)) {
      if (typeof value === "string" && value.startsWith("keycloak://")) {
        try {
          resolved[key] = await this.resolveKeycloakSecret(value, orgId);
        } catch (err) {
          this.logger.warn(
            `Failed to resolve keycloak:// URI "${value}" — using raw value`,
            err,
          );
          resolved[key] = value;
        }
      } else {
        resolved[key] = value;
      }
    }

    return resolved;
  }

  async resolveKeycloakSecret(uri: string, orgId: string): Promise<string> {
    return this.keycloakResolver.resolveKeycloakSecret(uri, orgId);
  }
}
