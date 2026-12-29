import { vi } from "vitest";
import type { Mock } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { OrgRequiredGuard } from "../../common/guards/org-required.guard.ts";
import { TravisCIController } from "./travisci.controller.ts";
import { TravisCIService } from "./travisci.service.ts";
import type { RequestWithOrg } from "../../common/interfaces/request-with-org.interface.ts";

describe("TravisCIController", () => {
  let controller: TravisCIController;
  let travisCIService: { listBuilds: Mock; restartBuild: Mock };

  const mockBuild = {
    id: "123",
    number: 1,
    state: "passed",
    branch: "main",
    commit: "abc123",
    repository: { slug: "owner/repo" },
  };
  const mockRequest: RequestWithOrg = { organizationId: "org-uuid-1" };

  beforeEach(async () => {
    travisCIService = {
      listBuilds: vi.fn().mockResolvedValue([mockBuild]),
      restartBuild: vi.fn().mockResolvedValue({ ok: true }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [TravisCIController],
      providers: [{ provide: TravisCIService, useValue: travisCIService }],
    })
      .overrideGuard(OrgRequiredGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<TravisCIController>(TravisCIController);
  });

  afterEach(() => vi.clearAllMocks());

  it("should be defined", () => {
    expect(controller).toBeDefined();
  });

  describe("listBuilds", () => {
    it("should list builds using the resolved request org", async () => {
      const result = await controller.listBuilds(undefined, mockRequest);
      expect(result).toEqual([mockBuild]);
      expect(travisCIService.listBuilds).toHaveBeenCalledWith(
        "org-uuid-1",
        undefined,
      );
    });

    it("should pass repoSlug filter to the service", async () => {
      await controller.listBuilds("owner/repo", mockRequest);
      expect(travisCIService.listBuilds).toHaveBeenCalledWith(
        "org-uuid-1",
        "owner/repo",
      );
    });
  });

  describe("restartBuild", () => {
    it("should restart a build using the resolved request org", async () => {
      const result = await controller.restartBuild("123", mockRequest);
      expect(result).toEqual({ ok: true });
      expect(travisCIService.restartBuild).toHaveBeenCalledWith(
        "org-uuid-1",
        "123",
      );
    });
  });
});
