import { Injectable, Logger, Optional } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { FindOptionsWhere, Repository } from "typeorm";
import { AuditLog } from "./entities/audit-log.entity.ts";
import { CreateAuditLogDto } from "./dto/create-audit-log.dto.ts";
import { EventsGateway } from "../../common/events/events.gateway.ts";
import { FarmEvent } from "../../common/events/events.interfaces.ts";
import { EventEmitter2 } from "@nestjs/event-emitter";

/**
 * Options for filtering audit log queries.
 */
export interface FindAuditLogsOptions {
  resourceType?: string;
  resourceId?: string;
  actorId?: string;
  limit?: number;
  organizationId?: string;
}

/**
 * Service responsible for persisting and querying audit log entries.
 */
@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);

  constructor(
    @InjectRepository(AuditLog)
    private readonly auditLogRepository: Repository<AuditLog>,
    @Optional() private readonly eventsGateway?: EventsGateway,
    @Optional() private readonly eventEmitter?: EventEmitter2,
  ) {}

  /**
   * Persists a new audit log entry.
   * @param entry - The data for the new audit log entry
   * @returns The saved audit log entity
   */
  async log(entry: CreateAuditLogDto): Promise<AuditLog> {
    const auditLog = this.auditLogRepository.create(entry);
    this.logger.log(
      `Audit: ${entry.action} on ${entry.resourceType}(${entry.resourceId}) by ${entry.actorUsername}`,
    );
    const saved = await this.auditLogRepository.save(auditLog);
    this.eventsGateway?.server?.emit(FarmEvent.AUDIT_LOG_CREATED, saved);
    this.eventEmitter?.emit("audit.log.created", {
      actor: entry.actorUsername,
      action: entry.action,
      resource: `${entry.resourceType}/${entry.resourceId}`,
    });
    return saved;
  }

  /**
   * Retrieves audit log entries with optional filtering.
   * Results are ordered by creation date descending, newest first.
   * @param options - Optional filters: resourceType, resourceId, actorId, limit
   * @returns An array of matching audit log entries
   */
  async findAll(options: FindAuditLogsOptions = {}): Promise<AuditLog[]> {
    const {
      resourceType,
      resourceId,
      actorId,
      limit = 100,
      organizationId,
    } = options;

    const where: FindOptionsWhere<AuditLog> = {};

    if (resourceType !== undefined) {
      where.resourceType = resourceType;
    }
    if (resourceId !== undefined) {
      where.resourceId = resourceId;
    }
    if (actorId !== undefined) {
      where.actorId = actorId;
    }
    if (organizationId !== undefined) {
      where.organizationId = organizationId;
    }

    return await this.auditLogRepository.find({
      where,
      order: { createdAt: "DESC" },
      take: limit,
    });
  }
}
