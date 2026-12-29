import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import {
  ScorecardResult,
  ScorecardCriterionResult,
} from "./entities/scorecard-result.entity.ts";
import { Component } from "../catalog/entities/component.entity.ts";
import { Documentation } from "../documentation/entities/documentation.entity.ts";
import { ApiSpec } from "../api-specs/entities/api-spec.entity.ts";
import { ApiHealthCheck } from "../gateway/entities/api-health-check.entity.ts";
import { Slo } from "../slo/entities/slo.entity.ts";
import { Deployment } from "../environments/entities/deployment.entity.ts";
import { ContainerVulnerability } from "../registry/entities/container-vulnerability.entity.ts";
import { ResourceViolation } from "../tag-policy/entities/resource-violation.entity.ts";
import { OpaResult } from "../opa/entities/opa-result.entity.ts";
import { IacModule } from "../iac/entities/iac-module.entity.ts";
import { IacStack } from "../iac/entities/iac-stack.entity.ts";
import { FluxBinding } from "../kubernetes/entities/flux-binding.entity.ts";
import { ActualCost } from "../finops/entities/actual-cost.entity.ts";
import { OwnershipDocsEvaluator } from "./scorecard-rules-ownership-docs.ts";
import { ReliabilityEvaluator } from "./scorecard-rules-reliability.ts";
import { SecurityEvaluator } from "./scorecard-rules-security.ts";
import { InfrastructureEvaluator } from "./scorecard-rules-infrastructure.ts";
import { CostEvaluator } from "./scorecard-rules-cost.ts";
import {
  computeCategoryScores,
  computeOverallScore,
  deriveLevel,
} from "./scorecard-scoring.ts";

/**
 * Orchestrates rule-based scorecard evaluation for catalog components.
 *
 * Each of the 16 criteria is evaluated independently by category-specific
 * evaluators. Failures in individual criterion queries are caught and logged;
 * the criterion is then marked as notApplicable so a single data-source outage
 * cannot block the whole run.
 */
@Injectable()
export class ScorecardEvaluatorService {
  private readonly logger = new Logger(ScorecardEvaluatorService.name);
  private readonly ownershipDocs: OwnershipDocsEvaluator;
  private readonly reliability: ReliabilityEvaluator;
  private readonly security: SecurityEvaluator;
  private readonly infrastructure: InfrastructureEvaluator;
  private readonly cost: CostEvaluator;

  constructor(
    @InjectRepository(Component)
    private readonly componentRepository: Repository<Component>,

    @InjectRepository(Documentation)
    documentationRepository: Repository<Documentation>,

    @InjectRepository(ApiSpec)
    apiSpecRepository: Repository<ApiSpec>,

    @InjectRepository(ApiHealthCheck)
    apiHealthCheckRepository: Repository<ApiHealthCheck>,

    @InjectRepository(Slo)
    sloRepository: Repository<Slo>,

    @InjectRepository(Deployment)
    deploymentRepository: Repository<Deployment>,

    @InjectRepository(ContainerVulnerability)
    containerVulnerabilityRepository: Repository<ContainerVulnerability>,

    @InjectRepository(ResourceViolation)
    resourceViolationRepository: Repository<ResourceViolation>,

    @InjectRepository(OpaResult)
    opaResultRepository: Repository<OpaResult>,

    @InjectRepository(IacModule)
    iacModuleRepository: Repository<IacModule>,

    @InjectRepository(IacStack)
    iacStackRepository: Repository<IacStack>,

    @InjectRepository(FluxBinding)
    fluxBindingRepository: Repository<FluxBinding>,

    @InjectRepository(ActualCost)
    actualCostRepository: Repository<ActualCost>,
  ) {
    this.ownershipDocs = new OwnershipDocsEvaluator(
      documentationRepository,
      apiSpecRepository,
    );
    this.reliability = new ReliabilityEvaluator(
      sloRepository,
      deploymentRepository,
      apiSpecRepository,
      apiHealthCheckRepository,
    );
    this.security = new SecurityEvaluator(
      containerVulnerabilityRepository,
      resourceViolationRepository,
      opaResultRepository,
    );
    this.infrastructure = new InfrastructureEvaluator(
      iacModuleRepository,
      iacStackRepository,
      fluxBindingRepository,
    );
    this.cost = new CostEvaluator(actualCostRepository);
    void this.logger;
  }

  /**
   * Evaluates all 16 scorecard criteria for the given component and returns a
   * Partial<ScorecardResult> ready to be persisted by ScorecardsService.
   *
   * @param componentId - UUID of the component to evaluate.
   * @param organizationId - Optional organization UUID for scoping.
   * @throws NotFoundException when the component does not exist.
   */
  async evaluate(
    componentId: string,
    organizationId?: string,
  ): Promise<Partial<ScorecardResult>> {
    const component = await this.componentRepository.findOne({
      where: { id: componentId },
    });

    if (!component) {
      throw new NotFoundException(
        `Component with id "${componentId}" not found`,
      );
    }

    const criteria: ScorecardCriterionResult[] = await Promise.all([
      Promise.resolve(this.ownershipDocs.evaluateHasOwner(component)),
      Promise.resolve(this.ownershipDocs.evaluateHasDescription(component)),
      this.ownershipDocs.evaluateHasDocumentation(component),
      this.ownershipDocs.evaluateHasApiSpec(component),
      Promise.resolve(this.ownershipDocs.evaluateHasLinks(component)),
      this.reliability.evaluateHasSlo(component),
      this.reliability.evaluateDeploymentSuccessRate(component),
      this.reliability.evaluateHasHealthCheck(component),
      this.security.evaluateNoCriticalVulnerabilities(component),
      this.security.evaluateNoHighVulnerabilities(component),
      this.security.evaluateNoPolicyViolations(component),
      this.infrastructure.evaluateHasIac(component),
      this.infrastructure.evaluateHasGitops(component),
      Promise.resolve(
        this.infrastructure.evaluateProductionLifecycle(component),
      ),
      Promise.resolve(this.cost.evaluateHasCostBudget(component)),
      this.cost.evaluateWithinCostBudget(component),
    ]);

    const categoryScores = computeCategoryScores(criteria);
    const overallScore = computeOverallScore(categoryScores);
    const level = deriveLevel(overallScore);

    return {
      componentId,
      organizationId,
      overallScore,
      level,
      categoryScores,
      criteria,
      evaluatedAt: new Date(),
    };
  }
}
