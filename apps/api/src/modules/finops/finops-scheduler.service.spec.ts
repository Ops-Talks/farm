import { vi } from "vitest";
import type { Mock } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { getQueueToken } from "@nestjs/bullmq";
import { FinOpsScheduler } from "./finops-scheduler.service.ts";
import { QUEUE_NAMES } from "../../common/queues/queue-names.ts";

describe("FinOpsScheduler", () => {
  let scheduler: FinOpsScheduler;
  let mockQueue: { add: Mock };

  beforeEach(async () => {
    mockQueue = { add: vi.fn().mockResolvedValue({}) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FinOpsScheduler,
        {
          provide: getQueueToken(QUEUE_NAMES.COST_SYNC),
          useValue: mockQueue,
        },
      ],
    }).compile();

    scheduler = module.get<FinOpsScheduler>(FinOpsScheduler);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("scheduleCostSync()", () => {
    it("enqueues a sync job on the cost-sync queue", async () => {
      await scheduler.scheduleCostSync();

      expect(mockQueue.add).toHaveBeenCalledTimes(1);
      expect(mockQueue.add).toHaveBeenCalledWith("sync", {});
    });

    it("enqueues a new job on each call", async () => {
      await scheduler.scheduleCostSync();
      await scheduler.scheduleCostSync();

      expect(mockQueue.add).toHaveBeenCalledTimes(2);
    });
  });
});
