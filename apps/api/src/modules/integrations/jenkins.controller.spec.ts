import { vi } from "vitest";
import type { Mock } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { OrgRequiredGuard } from "../../common/guards/org-required.guard.ts";
import { JenkinsController } from "./jenkins.controller.ts";
import { JenkinsService } from "./jenkins.service.ts";
import type { RequestWithOrg } from "../../common/interfaces/request-with-org.interface.ts";

describe("JenkinsController", () => {
  let controller: JenkinsController;
  let jenkinsService: {
    listJobs: Mock;
    getBuildHistory: Mock;
    triggerBuild: Mock;
  };

  const mockJob = {
    name: "my-job",
    url: "http://jenkins/job/my-job",
    lastBuild: null,
  };
  const mockBuild = {
    number: 1,
    result: "SUCCESS",
    timestamp: 1700000000,
    duration: 5000,
    url: "http://jenkins/job/my-job/1/",
  };
  const mockRequest: RequestWithOrg = { organizationId: "org-uuid-1" };

  beforeEach(async () => {
    jenkinsService = {
      listJobs: vi.fn().mockResolvedValue([mockJob]),
      getBuildHistory: vi.fn().mockResolvedValue([mockBuild]),
      triggerBuild: vi.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [JenkinsController],
      providers: [{ provide: JenkinsService, useValue: jenkinsService }],
    })
      .overrideGuard(OrgRequiredGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<JenkinsController>(JenkinsController);
  });

  afterEach(() => vi.clearAllMocks());

  it("should be defined", () => {
    expect(controller).toBeDefined();
  });

  describe("listJobs", () => {
    it("should return jobs using the resolved request org", async () => {
      const result = await controller.listJobs(mockRequest);
      expect(result).toEqual([mockJob]);
      expect(jenkinsService.listJobs).toHaveBeenCalledWith("org-uuid-1");
    });
  });

  describe("getBuildHistory", () => {
    it("should return builds using default limit and resolved request org", async () => {
      const result = await controller.getBuildHistory(
        "my-job",
        {},
        mockRequest,
      );
      expect(result).toEqual([mockBuild]);
      expect(jenkinsService.getBuildHistory).toHaveBeenCalledWith(
        "org-uuid-1",
        "my-job",
        10,
      );
    });

    it("should pass the validated limit from the query DTO", async () => {
      await controller.getBuildHistory("my-job", { limit: 5 }, mockRequest);
      expect(jenkinsService.getBuildHistory).toHaveBeenCalledWith(
        "org-uuid-1",
        "my-job",
        5,
      );
    });
  });

  describe("triggerBuild", () => {
    it("should trigger a build using the resolved request org", async () => {
      await controller.triggerBuild("my-job", mockRequest);
      expect(jenkinsService.triggerBuild).toHaveBeenCalledWith(
        "org-uuid-1",
        "my-job",
      );
    });
  });
});
