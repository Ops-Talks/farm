import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { FindOptionsWhere, Repository } from "typeorm";
import { AlertingRule } from "./entities/alerting-rule.entity.ts";
import { CreateAlertingRuleDto } from "./dto/create-alerting-rule.dto.ts";
import { UpdateAlertingRuleDto } from "./dto/update-alerting-rule.dto.ts";
import { ListAlertingRulesQueryDto } from "./dto/list-alerting-rules-query.dto.ts";

/**
 * Service responsible for managing organization-scoped PromQL alerting rules.
 */
@Injectable()
export class AlertingService {
  private readonly logger = new Logger(AlertingService.name);

  constructor(
    @InjectRepository(AlertingRule)
    private readonly alertingRuleRepository: Repository<AlertingRule>,
  ) {}

  /**
   * Creates a new alerting rule in the given organization.
   * @throws ConflictException if a rule with the same name exists in the organization
   */
  async create(
    createAlertingRuleDto: CreateAlertingRuleDto,
    organizationId: string,
  ): Promise<AlertingRule> {
    const existing = await this.alertingRuleRepository.findOne({
      where: { name: createAlertingRuleDto.name, organizationId },
    });
    if (existing) {
      throw new ConflictException(
        `Alerting rule with name "${createAlertingRuleDto.name}" already exists`,
      );
    }

    const rule = this.alertingRuleRepository.create({
      ...createAlertingRuleDto,
      organizationId,
    });
    this.logger.log(`Creating alerting rule: ${createAlertingRuleDto.name}`);
    return await this.alertingRuleRepository.save(rule);
  }

  /**
   * Retrieves alerting rules for the given organization with optional filters.
   * @returns A tuple of [rules, total count]
   */
  async findAll(
    query: ListAlertingRulesQueryDto,
    organizationId: string,
  ): Promise<[AlertingRule[], number]> {
    const {
      componentId,
      environmentId,
      severity,
      enabled,
      skip = 0,
      take = 20,
    } = query;

    const where: FindOptionsWhere<AlertingRule> = { organizationId };

    if (componentId !== undefined) where.componentId = componentId;
    if (environmentId !== undefined) where.environmentId = environmentId;
    if (severity !== undefined) where.severity = severity;
    if (enabled !== undefined) where.enabled = enabled;

    return await this.alertingRuleRepository.findAndCount({
      where,
      order: { createdAt: "DESC" },
      skip,
      take,
    });
  }

  /**
   * Retrieves a single alerting rule by ID within the given organization.
   * @throws NotFoundException if no rule exists in the organization
   */
  async findOne(id: string, organizationId: string): Promise<AlertingRule> {
    const rule = await this.alertingRuleRepository.findOne({
      where: { id, organizationId },
    });
    if (!rule) {
      throw new NotFoundException(`Alerting rule with ID "${id}" not found`);
    }
    return rule;
  }

  /**
   * Updates an existing alerting rule within the given organization.
   * @throws NotFoundException if no rule exists in the organization
   * @throws ConflictException if the new name conflicts within the organization
   */
  async update(
    id: string,
    organizationId: string,
    updateAlertingRuleDto: UpdateAlertingRuleDto,
  ): Promise<AlertingRule> {
    const rule = await this.findOne(id, organizationId);

    if (
      updateAlertingRuleDto.name &&
      updateAlertingRuleDto.name !== rule.name
    ) {
      const existing = await this.alertingRuleRepository.findOne({
        where: { name: updateAlertingRuleDto.name, organizationId },
      });
      if (existing) {
        throw new ConflictException(
          `Alerting rule with name "${updateAlertingRuleDto.name}" already exists`,
        );
      }
    }

    const updated = this.alertingRuleRepository.merge(
      rule,
      updateAlertingRuleDto,
    );
    this.logger.log(`Updating alerting rule: ${rule.name}`);
    return await this.alertingRuleRepository.save(updated);
  }

  /**
   * Removes an alerting rule within the given organization.
   * @throws NotFoundException if no rule exists in the organization
   */
  async remove(id: string, organizationId: string): Promise<void> {
    const rule = await this.findOne(id, organizationId);
    await this.alertingRuleRepository.remove(rule);
    this.logger.log(`Removed alerting rule: ${rule.name}`);
  }
}
