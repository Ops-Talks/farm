import { vi } from "vitest";

const { instances, RedisMock } = vi.hoisted(() => {
  class MockRedisClient {
    status = "wait";
    handlers: Record<string, (error: Error) => void> = {};
    set = vi.fn().mockResolvedValue("OK");
    eval = vi.fn().mockResolvedValue(1);
    disconnect = vi.fn();
    connect = vi.fn(() => {
      this.status = "ready";
      return Promise.resolve();
    });
    on = vi.fn((event: string, handler: (error: Error) => void) => {
      this.handlers[event] = handler;
      return this;
    });
  }
  const created: MockRedisClient[] = [];
  const Redis = vi.fn(function () {
    const client = new MockRedisClient();
    created.push(client);
    return client;
  });
  return { instances: created, RedisMock: Redis };
});

vi.mock("ioredis", () => ({ Redis: RedisMock }));

import {
  resetDistributedCronLockForTests,
  runWithDistributedLock,
} from "./distributed-cron-lock.ts";

describe("distributed cron lock Redis client lifecycle", () => {
  const env = { NODE_ENV: "development", REDIS_HOST: "redis" };
  let previousRedisHost: string | undefined;
  let previousRedisPort: string | undefined;

  beforeEach(() => {
    previousRedisHost = process.env.REDIS_HOST;
    previousRedisPort = process.env.REDIS_PORT;
    process.env.REDIS_HOST = "redis";
    process.env.REDIS_PORT = "6379";
    instances.length = 0;
    RedisMock.mockClear();
  });

  afterEach(() => {
    resetDistributedCronLockForTests();
    if (previousRedisHost === undefined) delete process.env.REDIS_HOST;
    else process.env.REDIS_HOST = previousRedisHost;
    if (previousRedisPort === undefined) delete process.env.REDIS_PORT;
    else process.env.REDIS_PORT = previousRedisPort;
  });

  it("creates and connects a shared Redis client, then reuses it when ready", async () => {
    const task = vi.fn().mockResolvedValue("done");

    await expect(
      runWithDistributedLock("client.job", task, { env }),
    ).resolves.toBe("done");
    expect(RedisMock).toHaveBeenCalledTimes(1);
    expect(instances[0].connect).toHaveBeenCalledTimes(1);
    expect(instances[0].set).toHaveBeenCalledTimes(1);
    expect(instances[0].eval).toHaveBeenCalledTimes(1);

    await expect(
      runWithDistributedLock("client.job", task, { env }),
    ).resolves.toBe("done");
    expect(RedisMock).toHaveBeenCalledTimes(1);
    expect(instances[0].connect).toHaveBeenCalledTimes(1);
    expect(instances[0].set).toHaveBeenCalledTimes(2);
  });

  it("logs Redis error events without throwing", async () => {
    await runWithDistributedLock("client.error", () => "ok", { env });
    const errorHandler = instances[0].handlers.error;
    expect(errorHandler).toBeDefined();
    expect(() => errorHandler?.(new Error("connection lost"))).not.toThrow();
  });

  it("returns undefined when the shared client cannot connect", async () => {
    RedisMock.mockImplementationOnce(function () {
      const client = {
        status: "wait",
        handlers: {} as Record<string, (error: Error) => void>,
        set: vi.fn(),
        eval: vi.fn(),
        disconnect: vi.fn(),
        connect: vi.fn().mockRejectedValue(new Error("connect failed")),
        on: vi.fn((event: string, handler: (error: Error) => void) => {
          client.handlers[event] = handler;
          return client;
        }),
      };
      instances.push(client);
      return client;
    });
    const task = vi.fn();

    await expect(
      runWithDistributedLock("client.connect-fail", task, { env }),
    ).resolves.toBeUndefined();
    expect(task).not.toHaveBeenCalled();
  });

  it("returns undefined when Redis client creation throws", async () => {
    RedisMock.mockImplementationOnce(function () {
      throw new Error("invalid redis config");
    });
    const task = vi.fn();

    await expect(
      runWithDistributedLock("client.construct-fail", task, { env }),
    ).resolves.toBeUndefined();
    expect(task).not.toHaveBeenCalled();
  });

  it("returns undefined when the client status remains non-ready after connect", async () => {
    RedisMock.mockImplementationOnce(function () {
      const client = {
        status: "wait",
        handlers: {} as Record<string, (error: Error) => void>,
        set: vi.fn(),
        eval: vi.fn(),
        disconnect: vi.fn(),
        connect: vi.fn(() => {
          client.status = "end";
          return Promise.resolve();
        }),
        on: vi.fn((event: string, handler: (error: Error) => void) => {
          client.handlers[event] = handler;
          return client;
        }),
      };
      instances.push(client);
      return client;
    });
    const task = vi.fn();

    await expect(
      runWithDistributedLock("client.not-ready", task, { env }),
    ).resolves.toBeUndefined();
    expect(task).not.toHaveBeenCalled();
  });
});
