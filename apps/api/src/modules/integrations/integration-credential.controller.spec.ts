import { vi } from "vitest";
import type { Mock } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { OrgRequiredGuard } from "../../common/guards/org-required.guard.ts";
import { IntegrationCredentialController } from "./integration-credential.controller.ts";
import { IntegrationCredentialService } from "./integration-credential.service.ts";
import { IntegrationType } from "./entities/integration-credential.entity.ts";
import type { RequestWithOrg } from "../../common/interfaces/request-with-org.interface.ts";

describe("IntegrationCredentialController", () => {
  let controller: IntegrationCredentialController;
  let credentialService: {
    create: Mock;
    findAll: Mock;
    findOne: Mock;
    update: Mock;
    remove: Mock;
  };

  const mockCredential = {
    id: "cred-uuid-1",
    orgId: "org-uuid-1",
    type: IntegrationType.JENKINS,
    name: "my-jenkins",
    encryptedValue: "encrypted",
    metadata: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockRequest: RequestWithOrg = { organizationId: "org-uuid-1" };

  beforeEach(async () => {
    credentialService = {
      create: vi.fn().mockResolvedValue(mockCredential),
      findAll: vi.fn().mockResolvedValue([mockCredential]),
      findOne: vi.fn().mockResolvedValue(mockCredential),
      update: vi.fn().mockResolvedValue(mockCredential),
      remove: vi.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [IntegrationCredentialController],
      providers: [
        { provide: IntegrationCredentialService, useValue: credentialService },
      ],
    })
      .overrideGuard(OrgRequiredGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<IntegrationCredentialController>(
      IntegrationCredentialController,
    );
  });

  afterEach(() => vi.clearAllMocks());

  it("should be defined", () => {
    expect(controller).toBeDefined();
  });

  describe("create", () => {
    it("should create a credential scoped to the request organization", async () => {
      const dto = {
        type: IntegrationType.JENKINS,
        name: "my-jenkins",
        plainValue: "secret",
      };
      const result = await controller.create(dto, mockRequest);
      expect(result).toEqual(mockCredential);
      expect(credentialService.create).toHaveBeenCalledWith(dto, "org-uuid-1");
    });
  });

  describe("findAll", () => {
    it("should return credentials scoped to the request organization", async () => {
      const result = await controller.findAll(mockRequest);
      expect(result).toEqual([mockCredential]);
      expect(credentialService.findAll).toHaveBeenCalledWith("org-uuid-1");
    });
  });

  describe("findOne", () => {
    it("should return a single credential by id scoped to the request org", async () => {
      const result = await controller.findOne("cred-uuid-1", mockRequest);
      expect(result).toEqual(mockCredential);
      expect(credentialService.findOne).toHaveBeenCalledWith(
        "cred-uuid-1",
        "org-uuid-1",
      );
    });
  });

  describe("update", () => {
    it("should update a credential scoped to the request organization", async () => {
      const dto = { name: "updated-jenkins" };
      const result = await controller.update("cred-uuid-1", dto, mockRequest);
      expect(result).toEqual(mockCredential);
      expect(credentialService.update).toHaveBeenCalledWith(
        "cred-uuid-1",
        "org-uuid-1",
        dto,
      );
    });
  });

  describe("remove", () => {
    it("should delete a credential scoped to the request organization", async () => {
      await controller.remove("cred-uuid-1", mockRequest);
      expect(credentialService.remove).toHaveBeenCalledWith(
        "cred-uuid-1",
        "org-uuid-1",
      );
    });
  });
});
