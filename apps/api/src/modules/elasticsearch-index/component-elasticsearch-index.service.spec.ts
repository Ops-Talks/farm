import { vi } from "vitest";
import type { Mock } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import { ConflictException, NotFoundException } from "@nestjs/common";
import { QueryFailedError } from "typeorm";
import { ComponentElasticsearchIndexService } from "./component-elasticsearch-index.service.ts";
import { ComponentElasticsearchIndex } from "./entities/component-elasticsearch-index.entity.ts";

describe("ComponentElasticsearchIndexService", () => {
  let service: ComponentElasticsearchIndexService;
  let repo: Record<string, Mock>;

  const componentId = "11111111-1111-1111-1111-111111111111";
  const indexId = "22222222-2222-2222-2222-222222222222";

  const mockEntity: ComponentElasticsearchIndex = {
    id: indexId,
    componentId,
    indexPattern: "logs-app-*",
    esUrl: null,
    description: null,
    organizationId: null,
    createdAt: new Date("2024-01-01T00:00:00Z"),
    updatedAt: new Date("2024-01-01T00:00:00Z"),
  };

  beforeEach(async () => {
    repo = {
      find: vi.fn().mockResolvedValue([mockEntity]),
      findOne: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockImplementation((data: unknown) => data),
      save: vi.fn().mockResolvedValue(mockEntity),
      remove: vi.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ComponentElasticsearchIndexService,
        {
          provide: getRepositoryToken(ComponentElasticsearchIndex),
          useValue: repo,
        },
      ],
    }).compile();

    service = module.get(ComponentElasticsearchIndexService);
  });

  afterEach(() => vi.clearAllMocks());

  describe("findByComponent", () => {
    it("returns linked entries ordered by indexPattern", async () => {
      const result = await service.findByComponent(componentId);
      expect(repo.find).toHaveBeenCalledWith({
        where: { componentId },
        order: { indexPattern: "ASC" },
      });
      expect(result).toEqual([mockEntity]);
    });

    // Org-scope: when an organizationId is provided the where clause includes it.
    it("scopes the lookup to the active tenant when organizationId is provided", async () => {
      const orgId = "33333333-3333-3333-3333-333333333333";
      await service.findByComponent(componentId, orgId);
      expect(repo.find).toHaveBeenCalledWith({
        where: { componentId, organizationId: orgId },
        order: { indexPattern: "ASC" },
      });
    });
  });

  describe("create", () => {
    it("persists a new link when no duplicate exists", async () => {
      const result = await service.create(componentId, {
        indexPattern: "logs-app-*",
      });
      expect(repo.findOne).toHaveBeenCalledWith({
        where: { componentId, indexPattern: "logs-app-*" },
      });
      expect(repo.save).toHaveBeenCalled();
      expect(result).toEqual(mockEntity);
    });

    // FARM-ST410: duplicate (componentId, indexPattern) returns 409 Conflict
    it("throws ConflictException when an identical link already exists", async () => {
      repo.findOne.mockResolvedValueOnce(mockEntity);
      await expect(
        service.create(componentId, { indexPattern: "logs-app-*" }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repo.save).not.toHaveBeenCalled();
    });

    it("translates a unique-constraint QueryFailedError into ConflictException", async () => {
      repo.findOne.mockResolvedValueOnce(null);
      repo.save.mockRejectedValueOnce(
        new QueryFailedError(
          "INSERT",
          [],
          new Error("UNIQUE constraint failed"),
        ),
      );
      await expect(
        service.create(componentId, { indexPattern: "logs-app-*" }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    // Org-scope: organizationId is persisted on the new entity and included
    // in the duplicate pre-check.
    it("persists organizationId and scopes the duplicate check when provided", async () => {
      const orgId = "33333333-3333-3333-3333-333333333333";
      await service.create(componentId, { indexPattern: "logs-app-*" }, orgId);
      expect(repo.findOne).toHaveBeenCalledWith({
        where: {
          componentId,
          indexPattern: "logs-app-*",
          organizationId: orgId,
        },
      });
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: orgId }),
      );
    });
  });

  describe("remove", () => {
    it("removes an existing link", async () => {
      repo.findOne.mockResolvedValueOnce(mockEntity);
      await service.remove(componentId, indexId);
      expect(repo.findOne).toHaveBeenCalledWith({
        where: { id: indexId, componentId },
      });
      expect(repo.remove).toHaveBeenCalledWith(mockEntity);
    });

    // FARM-ST411: delete with non-existent id returns 404 Not Found
    it("throws NotFoundException when the id does not exist for the component", async () => {
      repo.findOne.mockResolvedValueOnce(null);
      await expect(service.remove(componentId, indexId)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(repo.remove).not.toHaveBeenCalled();
    });

    // Org-scope: lookup is restricted to the active tenant when provided.
    it("scopes the lookup to organizationId when provided", async () => {
      const orgId = "33333333-3333-3333-3333-333333333333";
      repo.findOne.mockResolvedValueOnce(mockEntity);
      await service.remove(componentId, indexId, orgId);
      expect(repo.findOne).toHaveBeenCalledWith({
        where: { id: indexId, componentId, organizationId: orgId },
      });
    });
  });
});
