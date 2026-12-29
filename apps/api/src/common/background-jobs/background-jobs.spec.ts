import { vi } from "vitest";
import {
  backgroundJobProviders,
  isBackgroundJobsEnabled,
  shouldRegisterBackgroundJobs,
} from "./background-jobs.config.ts";
import {
  getKubernetesCronExpressions,
  KUBERNETES_CRON_DEFAULTS,
} from "./kubernetes-cron.config.ts";
import {
  buildCronLockRedisOptions,
  isDistributedCronLockEnabled,
  resetDistributedCronLockForTests,
  runWithDistributedLock,
  setCronLockRedisClientForTests,
  type CronLockRedisClient,
} from "./distributed-cron-lock.ts";
import { BackgroundCron } from "./background-cron.decorator.ts";
import { configuration } from "../../config/configuration.ts";

describe("background jobs configuration helpers", () => {
  it("is enabled by default when RUN_BACKGROUND_JOBS is unset", () => {
    expect(isBackgroundJobsEnabled({})).toBe(true);
    expect(isBackgroundJobsEnabled({ RUN_BACKGROUND_JOBS: "" })).toBe(true);
  });

  it("is disabled for false/0 values (case-insensitive)", () => {
    expect(isBackgroundJobsEnabled({ RUN_BACKGROUND_JOBS: "false" })).toBe(
      false,
    );
    expect(isBackgroundJobsEnabled({ RUN_BACKGROUND_JOBS: "FALSE" })).toBe(
      false,
    );
    expect(isBackgroundJobsEnabled({ RUN_BACKGROUND_JOBS: "0" })).toBe(false);
  });

  it("keeps test environments free of background providers", () => {
    expect(
      shouldRegisterBackgroundJobs({
        NODE_ENV: "test",
        RUN_BACKGROUND_JOBS: "true",
      }),
    ).toBe(false);
  });

  it("registers providers only when background jobs are enabled", () => {
    const provider = { token: "processor" };
    expect(
      backgroundJobProviders([provider], {
        NODE_ENV: "development",
        RUN_BACKGROUND_JOBS: "true",
      }),
    ).toEqual([provider]);
    expect(
      backgroundJobProviders([provider], {
        NODE_ENV: "development",
        RUN_BACKGROUND_JOBS: "false",
      }),
    ).toEqual([]);
    expect(
      backgroundJobProviders([provider], {
        NODE_ENV: "test",
        RUN_BACKGROUND_JOBS: "true",
      }),
    ).toEqual([]);
  });

  it("exposes backgroundJobs.enabled and cron config from configuration()", () => {
    const previous = process.env.RUN_BACKGROUND_JOBS;
    process.env.RUN_BACKGROUND_JOBS = "false";
    try {
      const config = configuration();
      expect(config.backgroundJobs.enabled).toBe(false);
    } finally {
      if (previous === undefined) delete process.env.RUN_BACKGROUND_JOBS;
      else process.env.RUN_BACKGROUND_JOBS = previous;
    }
  });
});

describe("Kubernetes cron configuration", () => {
  it("uses safer defaults when env vars are unset", () => {
    const expressions = getKubernetesCronExpressions({});
    expect(expressions).toEqual(KUBERNETES_CRON_DEFAULTS);
    expect(expressions.annotationSync).toBe("*/5 * * * *");
    expect(expressions.rolloutPoll).toBe("*/60 * * * * *");
    expect(expressions.fluxReconciliationPoll).toBe("*/5 * * * *");
  });

  it("honours environment overrides", () => {
    const expressions = getKubernetesCronExpressions({
      KUBERNETES_ANNOTATION_SYNC_CRON: "*/10 * * * *",
      KUBERNETES_ROLLOUT_POLL_CRON: "*/2 * * * * *",
      KUBERNETES_FLUX_POLL_CRON: "*/3 * * * *",
    });
    expect(expressions).toEqual({
      annotationSync: "*/10 * * * *",
      rolloutPoll: "*/2 * * * * *",
      fluxReconciliationPoll: "*/3 * * * *",
    });
  });
});

describe("distributed cron lock", () => {
  afterEach(() => {
    resetDistributedCronLockForTests();
    vi.restoreAllMocks();
  });

  it("is disabled in test environments and when Redis is not configured", () => {
    expect(isDistributedCronLockEnabled({ NODE_ENV: "test" })).toBe(false);
    expect(isDistributedCronLockEnabled({ NODE_ENV: "development" })).toBe(
      false,
    );
    expect(
      isDistributedCronLockEnabled({
        NODE_ENV: "development",
        REDIS_HOST: "redis",
      }),
    ).toBe(true);
  });

  it("enables the lock for Sentinel-only Redis deployments", () => {
    expect(
      isDistributedCronLockEnabled({
        NODE_ENV: "development",
        REDIS_SENTINEL_HOSTS: "redis-0:26379,redis-1:26379",
      }),
    ).toBe(true);
    expect(
      buildCronLockRedisOptions({
        REDIS_SENTINEL_HOSTS: "redis-0:26379,redis-1:26379",
        REDIS_SENTINEL_NAME: "farm-master",
        REDIS_PASSWORD: "secret",
      }),
    ).toEqual({
      sentinels: [
        { host: "redis-0", port: 26379 },
        { host: "redis-1", port: 26379 },
      ],
      name: "farm-master",
      password: "secret",
    });
    expect(buildCronLockRedisOptions({ REDIS_HOST: "redis" })).toEqual({
      host: "redis",
      port: 6379,
      password: undefined,
    });
    expect(buildCronLockRedisOptions({})).toBeNull();
  });

  it("runs the task directly when the lock is disabled", async () => {
    const task = vi.fn().mockResolvedValue("done");
    await expect(
      runWithDistributedLock("test.noop", task, {
        env: { NODE_ENV: "test" },
      }),
    ).resolves.toBe("done");
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("only the replica that acquires the lock executes the task", async () => {
    const mockClient: CronLockRedisClient = {
      set: vi.fn().mockResolvedValueOnce("OK").mockResolvedValueOnce(null),
      eval: vi.fn().mockResolvedValue(1),
    };
    setCronLockRedisClientForTests(mockClient);

    const task = vi.fn().mockResolvedValue("winner");
    const env = { NODE_ENV: "development", REDIS_HOST: "redis" };

    await expect(
      runWithDistributedLock("test.job", task, { env }),
    ).resolves.toBe("winner");
    await expect(
      runWithDistributedLock("test.job", task, { env }),
    ).resolves.toBeUndefined();

    expect(task).toHaveBeenCalledTimes(1);
    expect(mockClient.set).toHaveBeenCalledTimes(2);
    expect(mockClient.eval).toHaveBeenCalledTimes(1);
  });

  it("skips the tick when Redis fails to acquire the lock", async () => {
    const mockClient: CronLockRedisClient = {
      set: vi.fn().mockRejectedValue(new Error("redis down")),
      eval: vi.fn(),
    };
    setCronLockRedisClientForTests(mockClient);

    const task = vi.fn();
    await expect(
      runWithDistributedLock("test.job", task, {
        env: { NODE_ENV: "development", REDIS_HOST: "redis" },
      }),
    ).resolves.toBeUndefined();
    expect(task).not.toHaveBeenCalled();
  });

  it("renews the lock while a long-running task executes", async () => {
    const evalMock = vi.fn().mockResolvedValue(1);
    const mockClient: CronLockRedisClient = {
      set: vi.fn().mockResolvedValue("OK"),
      eval: evalMock,
    };
    setCronLockRedisClientForTests(mockClient);

    await expect(
      runWithDistributedLock(
        "test.long-job",
        async () => {
          await new Promise((resolve) => setTimeout(resolve, 35));
          return "done";
        },
        {
          env: { NODE_ENV: "development", REDIS_HOST: "redis" },
          ttlMs: 30,
          renewIntervalMs: 10,
        },
      ),
    ).resolves.toBe("done");

    expect(
      evalMock.mock.calls.some(
        ([script]) => typeof script === "string" && script.includes("pexpire"),
      ),
    ).toBe(true);
    expect(
      evalMock.mock.calls.some(
        ([script]) =>
          typeof script === "string" && script.includes('redis.call("del"'),
      ),
    ).toBe(true);
  });

  it("still returns the task result when lock release fails", async () => {
    const mockClient: CronLockRedisClient = {
      set: vi.fn().mockResolvedValue("OK"),
      eval: vi.fn().mockRejectedValue(new Error("release failed")),
    };
    setCronLockRedisClientForTests(mockClient);

    await expect(
      runWithDistributedLock("test.job", () => "result", {
        env: { NODE_ENV: "development", REDIS_HOST: "redis" },
      }),
    ).resolves.toBe("result");
  });

  it("logs renewal failures without failing the running task", async () => {
    const mockClient: CronLockRedisClient = {
      set: vi.fn().mockResolvedValue("OK"),
      eval: vi.fn().mockRejectedValue(new Error("renew failed")),
    };
    setCronLockRedisClientForTests(mockClient);

    await expect(
      runWithDistributedLock(
        "test.renew-fail",
        async () => {
          await new Promise((resolve) => setTimeout(resolve, 25));
          return "still-done";
        },
        {
          env: { NODE_ENV: "development", REDIS_HOST: "redis" },
          ttlMs: 30,
          renewIntervalMs: 10,
        },
      ),
    ).resolves.toBe("still-done");
  });
});

describe("BackgroundCron decorator", () => {
  class CronFixture {
    calls = 0;

    @BackgroundCron("test.decorator", "0 * * * *")
    async run(): Promise<string> {
      this.calls++;
      await Promise.resolve();
      return "ran";
    }
  }

  afterEach(() => {
    delete process.env.RUN_BACKGROUND_JOBS;
    resetDistributedCronLockForTests();
  });

  it("executes the method normally in test mode", async () => {
    const fixture = new CronFixture();
    await expect(fixture.run()).resolves.toBe("ran");
    expect(fixture.calls).toBe(1);
  });

  it("no-ops when RUN_BACKGROUND_JOBS=false", async () => {
    process.env.RUN_BACKGROUND_JOBS = "false";
    const fixture = new CronFixture();
    await expect(fixture.run()).resolves.toBeUndefined();
    expect(fixture.calls).toBe(0);
  });
});
