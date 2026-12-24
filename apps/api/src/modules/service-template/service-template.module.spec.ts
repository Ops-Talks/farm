import { vi } from "vitest";
import { ServiceTemplateModule } from "./service-template.module.ts";
import { ServiceTemplateService } from "./service-template.service.ts";

describe("ServiceTemplateModule", () => {
  it("is defined as a NestJS module", () => {
    expect(ServiceTemplateModule).toBeDefined();
  });

  describe("OnModuleInit", () => {
    it("should call seedBuiltInTemplates on module init", async () => {
      const mockService = {
        seedBuiltInTemplates: vi.fn().mockResolvedValue(undefined),
      };

      const moduleInstance = new ServiceTemplateModule(
        mockService as unknown as ServiceTemplateService,
      );

      await moduleInstance.onModuleInit();

      expect(mockService.seedBuiltInTemplates).toHaveBeenCalledTimes(1);
    });
  });
});
