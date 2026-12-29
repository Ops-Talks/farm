import { vi } from "vitest";
import type { Mock } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { OrgRequiredGuard } from "../../common/guards/org-required.guard.ts";
import { ArgoCDController } from "./argocd.controller.ts";
import { ArgoCDService } from "./argocd.service.ts";
import type { RequestWithOrg } from "../../common/interfaces/request-with-org.interface.ts";

describe("ArgoCDController", () => {
  let controller: ArgoCDController;
  let argoCDService: {
    listApplications: Mock;
    getApplication: Mock;
    syncApplication: Mock;
  };

  const mockApp = {
    name: "my-app",
    namespace: "argocd",
    status: "Synced",
    health: "Healthy",
    syncStatus: "Synced",
  };
  const mockRequest: RequestWithOrg = { organizationId: "org-uuid-1" };

  beforeEach(async () => {
    argoCDService = {
      listApplications: vi.fn().mockResolvedValue([mockApp]),
      getApplication: vi.fn().mockResolvedValue(mockApp),
      syncApplication: vi.fn().mockResolvedValue({ operation: {} }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ArgoCDController],
      providers: [{ provide: ArgoCDService, useValue: argoCDService }],
    })
      .overrideGuard(OrgRequiredGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<ArgoCDController>(ArgoCDController);
  });

  afterEach(() => vi.clearAllMocks());

  it("should be defined", () => {
    expect(controller).toBeDefined();
  });

  describe("listApplications", () => {
    it("should list applications using the resolved request organization", async () => {
      const result = await controller.listApplications(mockRequest);
      expect(result).toEqual([mockApp]);
      expect(argoCDService.listApplications).toHaveBeenCalledWith("org-uuid-1");
    });
  });

  describe("getApplication", () => {
    it("should return an application by name using the resolved request org", async () => {
      const result = await controller.getApplication("my-app", mockRequest);
      expect(result).toEqual(mockApp);
      expect(argoCDService.getApplication).toHaveBeenCalledWith(
        "org-uuid-1",
        "my-app",
      );
    });
  });

  describe("syncApplication", () => {
    it("should sync application using the resolved request org", async () => {
      const result = await controller.syncApplication("my-app", mockRequest);
      expect(result).toEqual({ operation: {} });
      expect(argoCDService.syncApplication).toHaveBeenCalledWith(
        "org-uuid-1",
        "my-app",
      );
    });
  });
});
