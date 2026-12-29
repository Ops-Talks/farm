import { vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Verifies that `.env` is preloaded before feature modules evaluate
 * RUN_BACKGROUND_JOBS and Kubernetes cron configuration.
 */
describe(".env preload before module-level background job configuration", () => {
  const originalCwd = process.cwd();
  const originalEnv = { ...process.env };
  let tempDir = "";

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "farm-env-"));
    writeFileSync(
      join(tempDir, ".env"),
      [
        "RUN_BACKGROUND_JOBS=false",
        "KUBERNETES_ANNOTATION_SYNC_CRON=*/11 * * * *",
        "KUBERNETES_ROLLOUT_POLL_CRON=*/2 * * * * *",
        "KUBERNETES_FLUX_POLL_CRON=*/3 * * * *",
      ].join("\n"),
    );
    process.chdir(tempDir);
    delete process.env.RUN_BACKGROUND_JOBS;
    delete process.env.KUBERNETES_ANNOTATION_SYNC_CRON;
    delete process.env.KUBERNETES_ROLLOUT_POLL_CRON;
    delete process.env.KUBERNETES_FLUX_POLL_CRON;
    process.env.NODE_ENV = "development";
    vi.resetModules();
  });

  afterEach(() => {
    process.chdir(originalCwd);
    process.env = { ...originalEnv };
    vi.resetModules();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("applies .env RUN_BACKGROUND_JOBS=false before feature module gating and configuration()", async () => {
    const { isBackgroundJobsEnabled, shouldRegisterBackgroundJobs } =
      await import("./background-jobs.config.ts");
    const { configuration } = await import("../../config/configuration.ts");
    const { CatalogModule } =
      await import("../../modules/catalog/catalog.module.ts");

    expect(isBackgroundJobsEnabled()).toBe(false);
    expect(shouldRegisterBackgroundJobs()).toBe(false);
    expect(configuration().backgroundJobs.enabled).toBe(false);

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

  it("applies .env Kubernetes cron overrides before KubernetesService is evaluated", async () => {
    const { getKubernetesCronExpressions } =
      await import("./kubernetes-cron.config.ts");
    const { configuration } = await import("../../config/configuration.ts");
    const { KubernetesService } =
      await import("../../modules/kubernetes/kubernetes.service.ts");

    expect(getKubernetesCronExpressions()).toEqual({
      annotationSync: "*/11 * * * *",
      rolloutPoll: "*/2 * * * * *",
      fluxReconciliationPoll: "*/3 * * * *",
    });
    expect(configuration().kubernetes.cron).toEqual({
      annotationSync: "*/11 * * * *",
      rolloutPoll: "*/2 * * * * *",
      fluxReconciliationPoll: "*/3 * * * *",
    });

    const cronOptions = (method: unknown): { cronTime?: string } | undefined =>
      Reflect.getMetadata("SCHEDULE_CRON_OPTIONS", method) as
        { cronTime?: string } | undefined;
    expect(
      cronOptions(KubernetesService.prototype.syncAnnotatedWorkloads)?.cronTime,
    ).toBe("*/11 * * * *");
    expect(
      cronOptions(KubernetesService.prototype.pollRollouts)?.cronTime,
    ).toBe("*/2 * * * * *");
    expect(
      cronOptions(KubernetesService.prototype.pollFluxReconciliation)?.cronTime,
    ).toBe("*/3 * * * *");
  }, 30000);
});
