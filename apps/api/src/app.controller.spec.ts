import { Test, TestingModule } from "@nestjs/testing";
import { AppController } from "./app.controller.ts";
import { AppService } from "./app.service.ts";

describe("AppController", () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe("getHello", () => {
    it('should return "Farm API is running..."', () => {
      expect(appController.getHello()).toContain("Farm API is running");
    });
  });
});
