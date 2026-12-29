import { vi } from "vitest";

const PROCESSOR_NAMES = [
  "NotificationProcessor",
  "CatalogDiscoveryProcessor",
  "ContainerImageSyncProcessor",
  "DocsBuildProcessor",
  "KeycloakSyncProcessor",
  "ActualCostSyncProcessor",
  "PipelineProcessor",
  "VulnerabilitySyncProcessor",
  "ComplianceAuditProcessor",
];

const SCHEDULER_NAMES = [
  "ContainerImageSyncScheduler",
  "FinOpsScheduler",
  "GatewayScheduler",
  "VulnerabilitySyncScheduler",
  "ScorecardSchedulerService",
];

const OWNING_MODULE_NAMES = [
  "CatalogModule",
  "DocumentationModule",
  "AuthModule",
  "FinOpsModule",
  "PipelinesModule",
  "RegistryModule",
  "TagPolicyModule",
  "GatewayModule",
  "ScorecardsModule",
  "KubernetesModule",
  "OrganizationModule",
];

function providerNames(moduleClass: unknown): string[] {
  const providers: unknown[] =
    Reflect.getMetadata("providers", moduleClass) ?? [];
  return providers.map((provider: unknown) =>
    typeof provider === "function"
      ? (provider as { name: string }).name
      : ((provider as { name?: string })?.name ?? ""),
  );
}

function collectModuleClasses(
  entries: unknown[],
  out = new Set<unknown>(),
): Set<unknown> {
  for (const entry of entries) {
    if (typeof entry === "function") {
      out.add(entry);
      continue;
    }
    if (entry && typeof entry === "object") {
      const dynamicModule = entry as {
        module?: unknown;
        imports?: unknown[];
      };
      if (dynamicModule.module) {
        out.add(dynamicModule.module);
      }
      if (Array.isArray(dynamicModule.imports)) {
        collectModuleClasses(dynamicModule.imports, out);
      }
    }
  }
  return out;
}

/**
 * Verifies module-level conditional provider registration based on
 * RUN_BACKGROUND_JOBS across all feature modules, plus WorkerModule wiring.
 * Uses isolated module imports because feature modules evaluate the
 * background-jobs flag when their decorators execute.
 */
describe("background job provider registration", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.resetModules();
  });

  it("omits all 9 BullMQ processors and 5 cron schedulers when RUN_BACKGROUND_JOBS=false", async () => {
    process.env.NODE_ENV = "development";
    process.env.RUN_BACKGROUND_JOBS = "false";
    vi.resetModules();

    const { CORE_FEATURE_MODULES } = await import("../../feature-modules.ts");
    const allNames = CORE_FEATURE_MODULES.flatMap((moduleClass) =>
      providerNames(moduleClass),
    );
    for (const name of [...PROCESSOR_NAMES, ...SCHEDULER_NAMES]) {
      if (name === "NotificationProcessor") continue;
      expect(allNames).not.toContain(name);
    }

    const { QueuesModule } =
      await import("../../common/queues/queues.module.ts");
    const queueProviderNames = (QueuesModule.register().providers ?? []).map(
      (provider: unknown) =>
        typeof provider === "function"
          ? (provider as { name: string }).name
          : ((provider as { name?: string })?.name ?? ""),
    );
    expect(queueProviderNames).not.toContain("NotificationProcessor");
  }, 30000);

  it("registers all 9 processors and 5 cron schedulers when RUN_BACKGROUND_JOBS=true", async () => {
    process.env.NODE_ENV = "development";
    process.env.RUN_BACKGROUND_JOBS = "true";
    vi.resetModules();

    const { CORE_FEATURE_MODULES } = await import("../../feature-modules.ts");
    const allNames = CORE_FEATURE_MODULES.flatMap((moduleClass) =>
      providerNames(moduleClass),
    );
    const { QueuesModule } =
      await import("../../common/queues/queues.module.ts");
    const queueProviderNames = (QueuesModule.register().providers ?? []).map(
      (provider: unknown) =>
        typeof provider === "function"
          ? (provider as { name: string }).name
          : ((provider as { name?: string })?.name ?? ""),
    );
    const combined = [...allNames, ...queueProviderNames];

    for (const name of [...PROCESSOR_NAMES, ...SCHEDULER_NAMES]) {
      expect(combined).toContain(name);
    }
  }, 30000);

  it("WorkerModule imports every module that owns background jobs", async () => {
    process.env.NODE_ENV = "development";
    process.env.RUN_BACKGROUND_JOBS = "true";
    vi.resetModules();

    const [{ WorkerModule }, { WORKER_FEATURE_MODULES }] = await Promise.all([
      import("../../worker.module.ts"),
      import("../../feature-modules.ts"),
    ]);
    const workerModuleClasses = WORKER_FEATURE_MODULES.map(
      (moduleClass) => (moduleClass as { name: string }).name,
    );
    for (const name of OWNING_MODULE_NAMES) {
      expect(workerModuleClasses).toContain(name);
    }

    const imports = Reflect.getMetadata("imports", WorkerModule) ?? [];
    const importedClasses = collectModuleClasses(imports as unknown[]);
    for (const moduleClass of WORKER_FEATURE_MODULES) {
      expect(importedClasses.has(moduleClass)).toBe(true);
    }
  }, 30000);

  it("all 12 cron methods have schedule metadata", async () => {
    process.env.NODE_ENV = "development";
    process.env.RUN_BACKGROUND_JOBS = "true";
    vi.resetModules();

    const [
      { KeycloakSyncService },
      { ContainerImageSyncScheduler },
      { FinOpsScheduler },
      { GatewayScheduler },
      { KubernetesService },
      { InvitationService },
      { VulnerabilitySyncScheduler },
      { ScorecardSchedulerService },
      { ComplianceAuditService },
    ] = await Promise.all([
      import("../../modules/auth/keycloak-sync.service.ts"),
      import("../../modules/catalog/processors/container-image-sync.scheduler.ts"),
      import("../../modules/finops/finops-scheduler.service.ts"),
      import("../../modules/gateway/gateway.scheduler.ts"),
      import("../../modules/kubernetes/kubernetes.service.ts"),
      import("../../modules/organization/invitation.service.ts"),
      import("../../modules/registry/processors/vulnerability-sync.scheduler.ts"),
      import("../../modules/scorecards/scorecard-scheduler.service.ts"),
      import("../../modules/tag-policy/compliance-audit.service.ts"),
    ]);

    const cronMethods: Array<[object, string]> = [
      [KeycloakSyncService.prototype, "scheduleAllOrgs"],
      [ContainerImageSyncScheduler.prototype, "scheduleContainerImageSync"],
      [FinOpsScheduler.prototype, "scheduleCostSync"],
      [GatewayScheduler.prototype, "handleRoutesSync"],
      [GatewayScheduler.prototype, "handleHealthCheck"],
      [KubernetesService.prototype, "syncAnnotatedWorkloads"],
      [KubernetesService.prototype, "pollRollouts"],
      [KubernetesService.prototype, "pollFluxReconciliation"],
      [InvitationService.prototype, "cleanupExpired"],
      [VulnerabilitySyncScheduler.prototype, "scheduleVulnerabilitySync"],
      [ScorecardSchedulerService.prototype, "recomputeAll"],
      [ComplianceAuditService.prototype, "runScheduledAudits"],
    ];

    for (const [prototype, method] of cronMethods) {
      const fn = (prototype as Record<string, unknown>)[method];
      const metadata = Reflect.getMetadata("SCHEDULE_CRON_OPTIONS", fn) as
        { cronTime?: string } | undefined;
      expect(metadata?.cronTime, `${method} cron metadata`).toBeTruthy();
    }
  }, 30000);
});
