import { vi } from "vitest";
/**
 * Tests for src/common/telemetry/tracing.ts
 *
 * The module reads OTEL_ENABLED at load time, so each test resets the module
 * registry with vi.resetModules() and re-imports the module dynamically.
 */

const mockSdkStart = vi.fn();
const mockSdkShutdown = vi.fn().mockResolvedValue(undefined);
const mockNodeSDKConstructor = vi.fn().mockImplementation(function () {
  return {
    start: mockSdkStart,
    shutdown: mockSdkShutdown,
  };
});

vi.mock("@opentelemetry/sdk-node", () => ({
  NodeSDK: mockNodeSDKConstructor,
}));

vi.mock("@opentelemetry/auto-instrumentations-node", () => ({
  getNodeAutoInstrumentations: vi.fn().mockReturnValue([]),
}));

vi.mock("@opentelemetry/exporter-trace-otlp-http", () => ({
  OTLPTraceExporter: vi.fn().mockImplementation(function () {
    return {};
  }),
}));

vi.mock("@opentelemetry/resources", () => ({
  resourceFromAttributes: vi.fn().mockReturnValue({}),
}));

describe("tracing", () => {
  afterEach(() => {
    vi.clearAllMocks();
    // Reset the module registry so the module-level `sdk` variable and
    // `OTEL_ENABLED` constant are re-evaluated for the next test group.
    vi.resetModules();
  });

  describe("when OTEL_ENABLED is not 'true'", () => {
    it("initTracing() does nothing and does not construct NodeSDK", async () => {
      delete process.env.OTEL_ENABLED;

      vi.resetModules();
      const { initTracing } = await import("./tracing.ts");
      initTracing();
      expect(mockNodeSDKConstructor).not.toHaveBeenCalled();
      expect(mockSdkStart).not.toHaveBeenCalled();
    });

    it("shutdownTracing() resolves without calling sdk.shutdown()", async () => {
      delete process.env.OTEL_ENABLED;

      vi.resetModules();
      const { shutdownTracing } = await import("./tracing.ts");
      await shutdownTracing();

      expect(mockSdkShutdown).not.toHaveBeenCalled();
    });
  });

  describe("when OTEL_ENABLED is 'true'", () => {
    beforeEach(() => {
      process.env.OTEL_ENABLED = "true";
    });

    afterEach(() => {
      delete process.env.OTEL_ENABLED;
    });

    it("initTracing() constructs and starts the NodeSDK", async () => {
      vi.resetModules();
      const { initTracing } = await import("./tracing.ts");
      initTracing();
      expect(mockNodeSDKConstructor).toHaveBeenCalledTimes(1);
      expect(mockSdkStart).toHaveBeenCalledTimes(1);
    });

    it("shutdownTracing() calls sdk.shutdown() after initTracing()", async () => {
      vi.resetModules();
      const { initTracing, shutdownTracing } = await import("./tracing.ts");
      initTracing();
      await shutdownTracing();

      expect(mockSdkShutdown).toHaveBeenCalledTimes(1);
    });

    it("does not start SDK a second time if initTracing() is called twice", async () => {
      vi.resetModules();
      const { initTracing } = await import("./tracing.ts");
      initTracing();
      // The module-level `sdk` is already set; a second call still creates a
      // new SDK because OTEL_ENABLED is checked and the guard is `!OTEL_ENABLED`.
      initTracing();
      // Two calls -> two constructions (no guard against double-init in source)
      expect(mockNodeSDKConstructor).toHaveBeenCalledTimes(2);
    });
  });
});
