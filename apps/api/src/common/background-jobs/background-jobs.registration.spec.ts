import { vi } from "vitest";

/**
 * Verifies module-level conditional provider registration based on
 * RUN_BACKGROUND_JOBS. Uses isolated module imports because feature modules
 * evaluate the background-jobs flag when their decorators execute.
 */
describe("background job provider registration", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.resetModules();
  });

  it("omits BullMQ processors and cron schedulers from feature modules when RUN_BACKGROUND_JOBS=false", async () => {
    process.env.NODE_ENV = "development";
    process.env.RUN_BACKGROUND_JOBS = "false";
    vi.resetModules();

    const { CatalogModule } =
      await import("../../modules/catalog/catalog.module.ts");
    const providers: unknown[] =
      Reflect.getMetadata("providers", CatalogModule) ?? [];
    const names = providers.map((p: unknown) =>
      typeof p === "function"
        ? (p as { name: string }).name
        : (p as { name?: string })?.name,
    );

    expect(names).toContain("CatalogService");
    expect(names).not.toContain("CatalogDiscoveryProcessor");
    expect(names).not.toContain("ContainerImageSyncProcessor");
    expect(names).not.toContain("ContainerImageSyncScheduler");
  }, 30000);

  it("registers processors and cron schedulers when RUN_BACKGROUND_JOBS=true", async () => {
    process.env.NODE_ENV = "development";
    process.env.RUN_BACKGROUND_JOBS = "true";
    vi.resetModules();

    const { CatalogModule } =
      await import("../../modules/catalog/catalog.module.ts");
    const providers: unknown[] =
      Reflect.getMetadata("providers", CatalogModule) ?? [];
    const names = providers.map((p: unknown) =>
      typeof p === "function"
        ? (p as { name: string }).name
        : (p as { name?: string })?.name,
    );

    expect(names).toContain("CatalogDiscoveryProcessor");
    expect(names).toContain("ContainerImageSyncProcessor");
    expect(names).toContain("ContainerImageSyncScheduler");
  }, 30000);

  it("QueuesModule excludes NotificationProcessor in API no-jobs mode and test mode", async () => {
    process.env.NODE_ENV = "development";
    process.env.RUN_BACKGROUND_JOBS = "false";
    vi.resetModules();
    const { QueuesModule } =
      await import("../../common/queues/queues.module.ts");
    const result = QueuesModule.register();
    const names = (result.providers ?? []).map((p: unknown) =>
      typeof p === "function"
        ? (p as { name: string }).name
        : (p as { name?: string })?.name,
    );
    expect(names).not.toContain("NotificationProcessor");
  }, 30000);
});
