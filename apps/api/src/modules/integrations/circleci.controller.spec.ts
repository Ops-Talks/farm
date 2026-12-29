import { vi } from "vitest";
import type { Mock } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { OrgRequiredGuard } from "../../common/guards/org-required.guard.ts";
import { CircleCIController } from "./circleci.controller.ts";
import { CircleCIService } from "./circleci.service.ts";
import type { RequestWithOrg } from "../../common/interfaces/request-with-org.interface.ts";

describe("CircleCIController", () => {
  let controller: CircleCIController;
  let circleCIService: { listPipelines: Mock; triggerPipeline: Mock };

  const mockPipeline = {
    id: "pipe-1",
    state: "created",
    trigger_parameters: {},
    vcs: {},
  };
  const mockRequest: RequestWithOrg = { organizationId: "org-uuid-1" };

  beforeEach(async () => {
    circleCIService = {
      listPipelines: vi.fn().mockResolvedValue([mockPipeline]),
      triggerPipeline: vi
        .fn()
        .mockResolvedValue({ id: "pipe-new", state: "pending" }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CircleCIController],
      providers: [{ provide: CircleCIService, useValue: circleCIService }],
    })
      .overrideGuard(OrgRequiredGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<CircleCIController>(CircleCIController);
  });

  afterEach(() => vi.clearAllMocks());

  it("should be defined", () => {
    expect(controller).toBeDefined();
  });

  describe("listPipelines", () => {
    it("should list pipelines using the resolved request org", async () => {
      const result = await controller.listPipelines(undefined, mockRequest);
      expect(result).toEqual([mockPipeline]);
      expect(circleCIService.listPipelines).toHaveBeenCalledWith(
        "org-uuid-1",
        undefined,
      );
    });

    it("should pass vcsUrl filter to the service", async () => {
      await controller.listPipelines("vcs-url", mockRequest);
      expect(circleCIService.listPipelines).toHaveBeenCalledWith(
        "org-uuid-1",
        "vcs-url",
      );
    });
  });

  describe("triggerPipeline", () => {
    it("should trigger pipeline using the resolved request org", async () => {
      const result = await controller.triggerPipeline(
        "my-slug",
        undefined,
        mockRequest,
      );
      expect(result).toEqual({ id: "pipe-new", state: "pending" });
      expect(circleCIService.triggerPipeline).toHaveBeenCalledWith(
        "org-uuid-1",
        "my-slug",
        undefined,
      );
    });

    it("should pass branch to the service", async () => {
      await controller.triggerPipeline("my-slug", "main", mockRequest);
      expect(circleCIService.triggerPipeline).toHaveBeenCalledWith(
        "org-uuid-1",
        "my-slug",
        "main",
      );
    });
  });
});
