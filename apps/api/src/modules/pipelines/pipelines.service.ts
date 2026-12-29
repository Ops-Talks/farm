import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
  Optional,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";
import { InjectMetric } from "@willsoto/nestjs-prometheus";
import { Counter } from "@prometheus-io/client";
import { QUEUE_NAMES } from "../../common/queues/queue-names.ts";
import { EventsGateway } from "../../common/events/events.gateway.ts";
import { Pipeline } from "./entities/pipeline.entity.ts";
import {
  PipelineRun,
  PipelineRunStatus,
} from "./entities/pipeline-run.entity.ts";
import { CreatePipelineDto } from "./dto/create-pipeline.dto.ts";
import { UpdatePipelineDto } from "./dto/update-pipeline.dto.ts";
import { ListRunsQueryDto } from "./dto/list-runs-query.dto.ts";
import { PipelineRunManager } from "./pipeline-run-manager.ts";
export type {
  CompareRunSnapshot,
  StageDiffEntry,
} from "./pipeline-run-manager.ts";

/**
 * Service responsible for pipeline CRUD and execution management.
 */
@Injectable()
export class PipelinesService {
  private readonly logger = new Logger(PipelinesService.name);
  private readonly runManager: PipelineRunManager;

  constructor(
    @InjectRepository(Pipeline)
    private readonly pipelineRepository: Repository<Pipeline>,
    @InjectRepository(PipelineRun)
    private readonly runRepository: Repository<PipelineRun>,
    @Optional()
    @InjectQueue(QUEUE_NAMES.PIPELINE_EXECUTION)
    private readonly executionQueue?: Queue,
    @Optional()
    private readonly eventsGateway?: EventsGateway,
    @Optional()
    @InjectMetric("pipeline_executions_total")
    private readonly pipelineExecutionsTotal?: Counter<string>,
  ) {
    this.runManager = new PipelineRunManager(
      pipelineRepository,
      runRepository,
      executionQueue,
      eventsGateway,
      pipelineExecutionsTotal,
    );
  }

  /**
   * Creates a new pipeline definition.
   * @param dto - Pipeline creation data
   * @param createdBy - UUID of the user creating the pipeline
   * @param organizationId - Optional organization UUID to scope the pipeline
   * @returns The newly created pipeline
   * @throws ConflictException if a pipeline with the same name already exists in the org
   */
  async create(
    dto: CreatePipelineDto,
    createdBy: string,
    organizationId?: string,
  ): Promise<Pipeline> {
    const where: Record<string, unknown> = { name: dto.name };
    if (organizationId) where["organizationId"] = organizationId;
    const existing = await this.pipelineRepository.findOne({ where });
    if (existing) {
      throw new ConflictException(
        `Pipeline with name "${dto.name}" already exists`,
      );
    }

    const pipeline = this.pipelineRepository.create({
      ...dto,
      stages: dto.stages ?? [],
      createdBy,
      ...(organizationId ? { organizationId } : {}),
    });

    this.logger.log(`Creating pipeline: ${dto.name}`);
    return this.pipelineRepository.save(pipeline);
  }

  /**
   * Retrieves all pipelines, optionally scoped to an organization and/or component.
   * @param skip - Number of records to skip
   * @param take - Number of records to return
   * @param organizationId - Optional organization UUID filter
   * @param componentId - Optional component UUID filter
   * @returns A tuple of [pipelines, total count]
   */
  async findAll(
    skip = 0,
    take = 20,
    organizationId?: string,
    componentId?: string,
  ): Promise<[Pipeline[], number]> {
    const where: Record<string, unknown> = {};
    if (organizationId) where["organizationId"] = organizationId;
    if (componentId) where["componentId"] = componentId;
    return this.pipelineRepository.findAndCount({
      where,
      order: { name: "ASC" },
      skip,
      take,
    });
  }

  /**
   * Retrieves a single pipeline by ID, optionally scoped to an organization.
   * @param id - Pipeline UUID
   * @param organizationId - Optional organization UUID to scope the lookup
   * @returns The pipeline
   * @throws NotFoundException if the pipeline does not exist (or belongs to another org)
   */
  async findOne(id: string, organizationId?: string): Promise<Pipeline> {
    const where: Record<string, unknown> = { id };
    if (organizationId) where["organizationId"] = organizationId;
    const pipeline = await this.pipelineRepository.findOne({ where });
    if (!pipeline) {
      throw new NotFoundException(`Pipeline with ID "${id}" not found`);
    }
    return pipeline;
  }

  /**
   * Updates an existing pipeline definition.
   * @param id - Pipeline UUID
   * @param dto - Fields to update
   * @param organizationId - Optional organization UUID to scope the lookup
   * @returns The updated pipeline
   * @throws NotFoundException if the pipeline does not exist (or belongs to another org)
   * @throws ConflictException if the new name conflicts with an existing pipeline in the org
   */
  async update(
    id: string,
    dto: UpdatePipelineDto,
    organizationId?: string,
  ): Promise<Pipeline> {
    const pipeline = await this.findOne(id, organizationId);

    if (dto.name && dto.name !== pipeline.name) {
      const conflictWhere: Record<string, unknown> = { name: dto.name };
      if (organizationId) conflictWhere["organizationId"] = organizationId;
      const conflict = await this.pipelineRepository.findOne({
        where: conflictWhere,
      });
      if (conflict) {
        throw new ConflictException(
          `Pipeline with name "${dto.name}" already exists`,
        );
      }
    }

    const updated = this.pipelineRepository.merge(pipeline, dto);
    return this.pipelineRepository.save(updated);
  }

  /**
   * Removes a pipeline and its associated runs.
   * @param id - Pipeline UUID
   * @param organizationId - Optional organization UUID to scope the lookup
   * @throws NotFoundException if the pipeline does not exist (or belongs to another org)
   */
  async remove(id: string, organizationId?: string): Promise<void> {
    const pipeline = await this.findOne(id, organizationId);
    await this.pipelineRepository.remove(pipeline);
    this.logger.log(`Removed pipeline: ${pipeline.name}`);
  }

  /**
   * Creates a PipelineRun record with status 'queued' and enqueues
   * the job on the PIPELINE_EXECUTION queue.
   * @param pipelineId - Pipeline UUID
   * @param triggeredBy - UUID of the user triggering the run
   * @param organizationId - Optional organization UUID to scope the lookup
   * @returns The newly created PipelineRun
   * @throws NotFoundException if the pipeline does not exist (or belongs to another org)
   */
  async triggerRun(
    pipelineId: string,
    triggeredBy: string,
    organizationId?: string,
  ): Promise<PipelineRun> {
    await this.findOne(pipelineId, organizationId);

    const run = this.runRepository.create({
      pipelineId,
      triggeredBy,
      status: PipelineRunStatus.QUEUED,
      ...(organizationId ? { organizationId } : {}),
    });

    const savedRun = await this.runRepository.save(run);

    await this.executionQueue?.add(QUEUE_NAMES.PIPELINE_EXECUTION, {
      pipelineId,
      runId: savedRun.id,
      triggeredBy,
    });

    this.logger.log(
      `Triggered pipeline run ${savedRun.id} for pipeline ${pipelineId}`,
    );
    return savedRun;
  }

  /**
   * Returns a paginated list of pipelines bound to the given component.
   *
   * @param componentId - Component UUID
   * @param organizationId - Optional organization UUID to narrow the scope
   * @param skip - Number of records to skip (default 0)
   * @param take - Number of records to return (default 20)
   * @returns A tuple of [pipelines, total count]
   */
  async findByComponent(
    componentId: string,
    organizationId?: string,
    skip = 0,
    take = 20,
  ): Promise<[Pipeline[], number]> {
    const where: Record<string, unknown> = { componentId };
    if (organizationId) where["organizationId"] = organizationId;
    return this.pipelineRepository.findAndCount({
      where,
      order: { name: "ASC" },
      skip,
      take,
    });
  }

  findRuns(
    pipelineId: string,
    query: ListRunsQueryDto,
  ): Promise<[PipelineRun[], number]> {
    return this.runManager.findRuns(pipelineId, query);
  }

  updateStageFromExternalEvent(
    externalRunId: string,
    ciStatus: string,
    ciConclusion: string | null,
    externalRunUrl: string | null,
  ): Promise<void> {
    return this.runManager.updateStageFromExternalEvent(
      externalRunId,
      ciStatus,
      ciConclusion,
      externalRunUrl,
    );
  }

  getRunStats(pipelineId: string): Promise<{
    total: number;
    byStatus: Record<PipelineRunStatus, number>;
    successRate: number;
    avgDurationMs: number | null;
    lastRunAt: Date | null;
  }> {
    return this.runManager.getRunStats(pipelineId);
  }

  compareRuns(
    pipelineId: string,
    runIdA: string,
    runIdB: string,
  ): ReturnType<PipelineRunManager["compareRuns"]> {
    return this.runManager.compareRuns(pipelineId, runIdA, runIdB);
  }

  findRun(
    pipelineId: string,
    runId: string,
    organizationId?: string,
  ): Promise<PipelineRun> {
    return this.runManager.findRun(pipelineId, runId, organizationId);
  }

  approveRun(
    pipelineId: string,
    runId: string,
    userId: string,
    organizationId?: string,
  ): Promise<PipelineRun> {
    return this.runManager.approveRun(
      pipelineId,
      runId,
      userId,
      organizationId,
    );
  }

  rejectRun(
    pipelineId: string,
    runId: string,
    userId: string,
    organizationId?: string,
  ): Promise<PipelineRun> {
    return this.runManager.rejectRun(pipelineId, runId, userId, organizationId);
  }

  cancelRun(
    pipelineId: string,
    runId: string,
    userId: string,
    organizationId?: string,
  ): Promise<PipelineRun> {
    return this.runManager.cancelRun(pipelineId, runId, userId, organizationId);
  }
}
