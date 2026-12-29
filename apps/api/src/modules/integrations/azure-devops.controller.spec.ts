import { vi } from "vitest";
import type { Mocked } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { OrgRequiredGuard } from "../../common/guards/org-required.guard.ts";
import { AzureDevOpsController } from "./azure-devops.controller.ts";
import { AzureDevOpsService } from "./azure-devops.service.ts";
import type { RequestWithOrg } from "../../common/interfaces/request-with-org.interface.ts";
import type { AzureDevOpsPipelineRun } from "./azure-devops.service.ts";

describe("AzureDevOpsController", () => {
  let controller: AzureDevOpsController;
  let service: Mocked<Pick<AzureDevOpsService, "listPipelines">>;

  const mockPipelines: AzureDevOpsPipelineRun[] = [
    {
      id: 10,
      name: "Build Pipeline",
      state: "completed",
      result: "succeeded",
      createdDate: "2024-01-01T00:00:00Z",
      finishedDate: "2024-01-01T01:00:00Z",
      pipeline: { id: 10, name: "Build Pipeline" },
    },
  ];

  beforeEach(async () => {
    service = {
      listPipelines: vi.fn().mockResolvedValue(mockPipelines),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AzureDevOpsController],
      providers: [{ provide: AzureDevOpsService, useValue: service }],
    })
      .overrideGuard(OrgRequiredGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<AzureDevOpsController>(AzureDevOpsController);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("should be defined", () => {
    expect(controller).toBeDefined();
  });

  describe("listPipelines()", () => {
    it("returns pipeline runs for the resolved organization", async () => {
      const req = { organizationId: "org-1" } as RequestWithOrg;
      const result = await controller.listPipelines(req);
      expect(service.listPipelines).toHaveBeenCalledWith("org-1");
      expect(result).toEqual(mockPipelines);
    });

    it("forwards service errors to the caller", async () => {
      const req = { organizationId: "org-2" } as RequestWithOrg;
      service.listPipelines.mockRejectedValue(
        new Error("Azure DevOps credential not found"),
      );
      await expect(controller.listPipelines(req)).rejects.toThrow(
        "Azure DevOps credential not found",
      );
    });
  });
});
