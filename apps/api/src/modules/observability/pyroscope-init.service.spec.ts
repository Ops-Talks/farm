import { vi } from "vitest";
import type { Mock } from "vitest";
import { createRequire } from "node:module";
import { ConfigService } from "@nestjs/config";
import { PyroscopeInitService } from "./pyroscope-init.service.ts";

const nodeRequire = createRequire(import.meta.url);
const Pyroscope = nodeRequire("@pyroscope/nodejs") as {
  init: Mock;
  start: Mock;
};

const mockPyroscope = {
  init: vi.fn(),
  start: vi.fn(),
};

Pyroscope.init = mockPyroscope.init;
Pyroscope.start = mockPyroscope.start;

describe("PyroscopeInitService", () => {
  let configService: ConfigService;

  const createConfig = (overrides: Record<string, string>) =>
    ({
      get: vi.fn((key: string) => overrides[key] ?? undefined),
    }) as unknown as ConfigService;

  beforeEach(() => {
    mockPyroscope.init.mockReset();
    mockPyroscope.start.mockReset();
  });

  it("does not initialize pyroscope when pyroscope.enabled is not true", () => {
    configService = createConfig({ "pyroscope.enabled": "false" });
    const service = new PyroscopeInitService(configService);

    service.onModuleInit();

    expect(mockPyroscope.init).not.toHaveBeenCalled();
    expect(mockPyroscope.start).not.toHaveBeenCalled();
  });

  it("does not initialize pyroscope when pyroscope.enabled is undefined", () => {
    configService = createConfig({});
    const service = new PyroscopeInitService(configService);

    service.onModuleInit();

    expect(mockPyroscope.init).not.toHaveBeenCalled();
    expect(mockPyroscope.start).not.toHaveBeenCalled();
  });

  it("initializes pyroscope with configured values", () => {
    configService = createConfig({
      "pyroscope.enabled": "true",
      "pyroscope.url": "http://pyro:4040",
      env: "staging",
    });
    const service = new PyroscopeInitService(configService);

    service.onModuleInit();

    expect(mockPyroscope.init).toHaveBeenCalledWith({
      serverAddress: "http://pyro:4040",
      appName: "farm-api",
      tags: { environment: "staging" },
    });
    expect(mockPyroscope.start).toHaveBeenCalled();
  });

  it("uses defaults for pyroscope.url and env when not configured", () => {
    configService = createConfig({
      "pyroscope.enabled": "true",
    });
    const service = new PyroscopeInitService(configService);

    service.onModuleInit();

    expect(mockPyroscope.init).toHaveBeenCalledWith({
      serverAddress: "http://pyroscope:4040",
      appName: "farm-api",
      tags: { environment: "development" },
    });
  });

  it("does not throw when pyroscope init throws", () => {
    mockPyroscope.init.mockImplementation(() => {
      throw new Error("native module error");
    });

    configService = createConfig({ "pyroscope.enabled": "true" });
    const service = new PyroscopeInitService(configService);

    expect(() => service.onModuleInit()).not.toThrow();
  });
});
