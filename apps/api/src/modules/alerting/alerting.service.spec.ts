import { vi } from "vitest";
import type { Mock } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import { ConflictException, NotFoundException } from "@nestjs/common";
import { AlertingService } from "./alerting.service.ts";
import {
  AlertingRule,
  AlertingSeverity,
} from "./entities/alerting-rule.entity.ts";
import { CreateAlertingRuleDto } from "./dto/create-alerting-rule.dto.ts";
import { ListAlertingRulesQueryDto } from "./dto/list-alerting-rules-query.dto.ts";

const ORG_ID = "org-uuid-1";

describe("AlertingService", () => {
  let service: AlertingService;
  let repo: Record<string, Mock>;

  const mockRule: AlertingRule = {
    id: "rule-uuid-1",
    name: "high-error-rate",
    description: "Fires when error rate is high",
    query: "sum(rate(http_requests_total[5m])) > 0.05",
    duration: "5m",
    severity: AlertingSeverity.WARNING,
    componentId: "comp-uuid-1",
    environmentId: "env-uuid-1",
    labels: { team: "platform" },
    annotations: { summary: "High error rate" },
    enabled: true,
    organizationId: ORG_ID,
    createdAt: new Date("2024-01-01T00:00:00Z"),
    updatedAt: new Date("2024-01-01T00:00:00Z"),
  };

  const createDto: CreateAlertingRuleDto = {
    name: "high-error-rate",
    description: "Fires when error rate is high",
    query: "sum(rate(http_requests_total[5m])) > 0.05",
    duration: "5m",
    severity: AlertingSeverity.WARNING,
    componentId: "comp-uuid-1",
    environmentId: "env-uuid-1",
    labels: { team: "platform" },
    annotations: { summary: "High error rate" },
    enabled: true,
  };

  beforeEach(async () => {
    repo = {
      findOne: vi.fn(),
      findAndCount: vi.fn(),
      create: vi.fn(),
      save: vi.fn(),
      merge: vi.fn(),
      remove: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AlertingService,
        { provide: getRepositoryToken(AlertingRule), useValue: repo },
      ],
    }).compile();

    service = module.get<AlertingService>(AlertingService);
  });

  afterEach(() => vi.clearAllMocks());

  it("should be defined", () => {
    expect(service).toBeDefined();
  });

  describe("create", () => {
    it("should create and return an alerting rule scoped to the org", async () => {
      repo.findOne.mockResolvedValue(null);
      repo.create.mockReturnValue(mockRule);
      repo.save.mockResolvedValue(mockRule);

      const result = await service.create(createDto, ORG_ID);

      expect(repo.findOne).toHaveBeenCalledWith({
        where: { name: createDto.name, organizationId: ORG_ID },
      });
      expect(repo.create).toHaveBeenCalledWith({
        ...createDto,
        organizationId: ORG_ID,
      });
      expect(repo.save).toHaveBeenCalledWith(mockRule);
      expect(result).toEqual(mockRule);
    });

    it("should throw ConflictException if name already exists in the org", async () => {
      repo.findOne.mockResolvedValue(mockRule);

      await expect(service.create(createDto, ORG_ID)).rejects.toThrow(
        ConflictException,
      );
    });

    it("should allow the same rule name in a different organization", async () => {
      repo.findOne.mockResolvedValue(null);
      repo.create.mockReturnValue({ ...mockRule, organizationId: "org-2" });
      repo.save.mockResolvedValue({ ...mockRule, organizationId: "org-2" });

      const result = await service.create(createDto, "org-2");

      expect(repo.findOne).toHaveBeenCalledWith({
        where: { name: createDto.name, organizationId: "org-2" },
      });
      expect(result.organizationId).toBe("org-2");
    });
  });

  describe("findAll", () => {
    it("should always scope rules to the organization", async () => {
      repo.findAndCount.mockResolvedValue([[mockRule], 1]);

      const query = new ListAlertingRulesQueryDto();
      const result = await service.findAll(query, ORG_ID);

      expect(repo.findAndCount).toHaveBeenCalledWith({
        where: { organizationId: ORG_ID },
        order: { createdAt: "DESC" },
        skip: 0,
        take: 20,
      });
      expect(result).toEqual([[mockRule], 1]);
    });

    it("should apply componentId and severity filters within the org", async () => {
      repo.findAndCount.mockResolvedValue([[mockRule], 1]);

      const query = Object.assign(new ListAlertingRulesQueryDto(), {
        componentId: "comp-uuid-1",
        severity: AlertingSeverity.WARNING,
      });
      await service.findAll(query, ORG_ID);

      expect(repo.findAndCount).toHaveBeenCalledWith({
        where: {
          organizationId: ORG_ID,
          componentId: "comp-uuid-1",
          severity: AlertingSeverity.WARNING,
        },
        order: { createdAt: "DESC" },
        skip: 0,
        take: 20,
      });
    });

    it("should apply environmentId and enabled filters within the org", async () => {
      repo.findAndCount.mockResolvedValue([[mockRule], 1]);

      const query = Object.assign(new ListAlertingRulesQueryDto(), {
        environmentId: "env-uuid-1",
        enabled: true,
      });
      await service.findAll(query, ORG_ID);

      expect(repo.findAndCount).toHaveBeenCalledWith({
        where: {
          organizationId: ORG_ID,
          environmentId: "env-uuid-1",
          enabled: true,
        },
        order: { createdAt: "DESC" },
        skip: 0,
        take: 20,
      });
    });

    it("should return no rules from another organization", async () => {
      repo.findAndCount.mockResolvedValue([[], 0]);

      const result = await service.findAll(
        new ListAlertingRulesQueryDto(),
        "org-2",
      );

      expect(repo.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({ where: { organizationId: "org-2" } }),
      );
      expect(result).toEqual([[], 0]);
    });
  });

  describe("findOne", () => {
    it("should return a rule by id scoped to the org", async () => {
      repo.findOne.mockResolvedValue(mockRule);

      const result = await service.findOne("rule-uuid-1", ORG_ID);

      expect(repo.findOne).toHaveBeenCalledWith({
        where: { id: "rule-uuid-1", organizationId: ORG_ID },
      });
      expect(result).toEqual(mockRule);
    });

    it("should throw NotFoundException if rule not found in the org", async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.findOne("nonexistent", ORG_ID)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe("update", () => {
    it("should update and return the rule scoped to the org", async () => {
      repo.findOne.mockResolvedValue(mockRule);
      repo.merge.mockReturnValue({ ...mockRule, duration: "10m" });
      repo.save.mockResolvedValue({ ...mockRule, duration: "10m" });

      const result = await service.update("rule-uuid-1", ORG_ID, {
        duration: "10m",
      });

      expect(result.duration).toBe("10m");
      expect(repo.findOne).toHaveBeenCalledWith({
        where: { id: "rule-uuid-1", organizationId: ORG_ID },
      });
    });

    it("should skip name conflict check when the provided name equals the current name", async () => {
      repo.findOne.mockResolvedValue(mockRule);
      repo.merge.mockReturnValue({ ...mockRule });
      repo.save.mockResolvedValue(mockRule);

      await service.update("rule-uuid-1", ORG_ID, { name: mockRule.name });

      expect(repo.findOne).toHaveBeenCalledTimes(1);
    });

    it("should update with a new name when no conflicting rule exists in the org", async () => {
      repo.findOne.mockResolvedValueOnce(mockRule).mockResolvedValueOnce(null);
      repo.merge.mockReturnValue({ ...mockRule, name: "new-rule-name" });
      repo.save.mockResolvedValue({ ...mockRule, name: "new-rule-name" });

      const result = await service.update("rule-uuid-1", ORG_ID, {
        name: "new-rule-name",
      });

      expect(result.name).toBe("new-rule-name");
      expect(repo.findOne).toHaveBeenLastCalledWith({
        where: { name: "new-rule-name", organizationId: ORG_ID },
      });
    });

    it("should throw ConflictException if new name already exists in the org", async () => {
      const otherRule = { ...mockRule, id: "rule-uuid-2", name: "other-rule" };
      repo.findOne
        .mockResolvedValueOnce(mockRule)
        .mockResolvedValueOnce(otherRule);

      await expect(
        service.update("rule-uuid-1", ORG_ID, { name: "other-rule" }),
      ).rejects.toThrow(ConflictException);
    });

    it("should throw NotFoundException if rule to update does not exist in the org", async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(
        service.update("nonexistent", ORG_ID, { duration: "10m" }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe("remove", () => {
    it("should remove a rule scoped to the org", async () => {
      repo.findOne.mockResolvedValue(mockRule);
      repo.remove.mockResolvedValue(undefined);

      await expect(
        service.remove("rule-uuid-1", ORG_ID),
      ).resolves.toBeUndefined();
      expect(repo.findOne).toHaveBeenCalledWith({
        where: { id: "rule-uuid-1", organizationId: ORG_ID },
      });
      expect(repo.remove).toHaveBeenCalledWith(mockRule);
    });

    it("should throw NotFoundException if rule to remove does not exist in the org", async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.remove("nonexistent", ORG_ID)).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
