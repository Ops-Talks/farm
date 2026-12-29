import { vi } from "vitest";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { WinstonModule } from "nest-winston";
import { WorkerModule } from "./worker.module.ts";
import { bootstrapWorker } from "./worker-bootstrap.ts";

function buildFakeApp() {
  const fakeLogger = {
    log: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
    verbose: vi.fn(),
  };
  const fakeConfig = {
    get: vi.fn((key: string) => {
      if (key === "env") return "production";
      if (key === "log.level") return "info";
      if (key === "backgroundJobs.enabled") return true;
      return undefined;
    }),
  };
  const fakeApp = {
    get: vi.fn((token: unknown) =>
      token === ConfigService ? fakeConfig : undefined,
    ),
    useLogger: vi.fn(),
    close: vi.fn().mockResolvedValue(undefined),
  };
  return { fakeLogger, fakeApp };
}

describe("WorkerModule and bootstrapWorker", () => {
  afterEach(() => vi.restoreAllMocks());

  it("defines the worker application module", () => {
    expect(WorkerModule).toBeDefined();
  });

  it("creates a standalone application context with logging and graceful shutdown support", async () => {
    const { fakeLogger, fakeApp } = buildFakeApp();
    const createSpy = vi
      .spyOn(NestFactory, "createApplicationContext")
      .mockResolvedValue(fakeApp as never);
    vi.spyOn(WinstonModule, "createLogger").mockReturnValue(fakeLogger);

    const app = await bootstrapWorker({ registerSignalHandlers: false });

    expect(createSpy).toHaveBeenCalledWith(WorkerModule, { bufferLogs: true });
    expect(fakeApp.useLogger).toHaveBeenCalledWith(fakeLogger);
    expect(fakeLogger.log).toHaveBeenCalledWith(
      expect.stringContaining("Farm worker started"),
      "WorkerBootstrap",
    );
    expect(app).toBe(fakeApp);
  });

  it("registers SIGTERM/SIGINT handlers that close the context once and exit 0", async () => {
    const { fakeLogger, fakeApp } = buildFakeApp();
    vi.spyOn(NestFactory, "createApplicationContext").mockResolvedValue(
      fakeApp as never,
    );
    vi.spyOn(WinstonModule, "createLogger").mockReturnValue(fakeLogger);

    const handlers: Record<string, () => void> = {};
    vi.spyOn(process, "once").mockImplementation(((
      event: string,
      listener: () => void,
    ) => {
      handlers[event] = listener;
      return process;
    }) as typeof process.once);
    const exitSpy = vi
      .spyOn(process, "exit")
      .mockImplementation((() => undefined) as never);

    await bootstrapWorker();
    expect(typeof handlers.SIGTERM).toBe("function");
    expect(typeof handlers.SIGINT).toBe("function");

    handlers.SIGTERM();
    await vi.waitFor(() => expect(exitSpy).toHaveBeenCalledWith(0));
    expect(fakeApp.close).toHaveBeenCalledTimes(1);

    handlers.SIGINT();
    await Promise.resolve();
    expect(fakeApp.close).toHaveBeenCalledTimes(1);
    expect(exitSpy).toHaveBeenCalledTimes(1);
  });
});
