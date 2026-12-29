import { Logger } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Redis } from "ioredis";

const logger = new Logger("DistributedCronLock");

export interface CronLockRedisClient {
  set(
    key: string,
    value: string,
    px: "PX",
    ttlMs: number,
    nx: "NX",
  ): Promise<string | null>;
  eval(
    script: string,
    numKeys: number,
    key: string,
    token: string,
  ): Promise<unknown>;
}

let clientOverride: CronLockRedisClient | null | undefined;
let sharedClient: Redis | null = null;
let sharedConnectPromise: Promise<void> | null = null;

/**
 * Overrides the Redis client used by distributed cron locks. Intended for
 * unit tests so lock contention can be exercised without a live Redis.
 * Pass `undefined` to restore the real client factory.
 */
export function setCronLockRedisClientForTests(
  client: CronLockRedisClient | null | undefined,
): void {
  clientOverride = client;
}

export function resetDistributedCronLockForTests(): void {
  clientOverride = undefined;
  sharedClient?.disconnect();
  sharedClient = null;
  sharedConnectPromise = null;
}

/**
 * Distributed locking is active only when Redis is configured and we are not
 * running under NODE_ENV=test. Without Redis (local dev / tests) the lock is a
 * no-op and the task runs directly.
 */
export function isDistributedCronLockEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (env.NODE_ENV === "test") {
    return false;
  }
  return Boolean(env.REDIS_HOST?.trim());
}

async function getConnectedClient(): Promise<CronLockRedisClient | null> {
  if (clientOverride !== undefined) {
    return clientOverride;
  }

  const host = process.env.REDIS_HOST?.trim();
  if (!host) {
    return null;
  }

  if (!sharedClient) {
    const port = parseInt(process.env.REDIS_PORT ?? "6379", 10) || 6379;
    const password = process.env.REDIS_PASSWORD?.trim() || undefined;
    try {
      sharedClient = new Redis({
        host,
        port,
        password,
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        connectTimeout: 2000,
        retryStrategy: () => null,
      });
      sharedClient.on("error", (error: Error) => {
        logger.warn(`Cron lock Redis error: ${error.message}`);
      });
    } catch (error) {
      logger.warn(
        `Failed to create Redis client for cron lock: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      sharedClient = null;
      return null;
    }
  }

  if (sharedClient.status === "ready") {
    return sharedClient as unknown as CronLockRedisClient;
  }

  if (sharedClient.status === "wait" || sharedClient.status === "end") {
    if (!sharedConnectPromise) {
      const client = sharedClient;
      sharedConnectPromise = client
        .connect()
        .then(() => undefined)
        .catch((error: unknown) => {
          logger.warn(
            `Failed to connect cron lock Redis: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
          sharedConnectPromise = null;
          throw error;
        });
    }
    try {
      await sharedConnectPromise;
    } catch {
      return null;
    }
    const connected = sharedClient as Redis | null;
    return connected && (connected.status as string) === "ready"
      ? (connected as unknown as CronLockRedisClient)
      : null;
  }

  return null;
}

const RELEASE_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
end
return 0
`;

export interface DistributedLockOptions {
  /** Lock expiry in milliseconds. Defaults to 5 minutes. */
  ttlMs?: number;
  /** Environment override (used by tests). */
  env?: NodeJS.ProcessEnv;
}

/**
 * Executes a cron task while holding a best-effort distributed Redis lock.
 *
 * - Without Redis configured (or in tests), the task runs directly.
 * - When Redis is configured, only the replica that acquires the NX lock
 *   runs the task. Other replicas skip the tick.
 * - If Redis is unreachable, the tick is skipped (fail closed) to avoid
 *   duplicate execution across replicas.
 */
export async function runWithDistributedLock<T>(
  name: string,
  task: () => Promise<T> | T,
  options: DistributedLockOptions = {},
): Promise<T | undefined> {
  if (!isDistributedCronLockEnabled(options.env)) {
    return task();
  }

  const client = await getConnectedClient();
  if (!client) {
    logger.warn(`Cron lock "${name}" skipped: Redis client unavailable`);
    return undefined;
  }

  const key = `farm:cron:lock:${name}`;
  const token = randomUUID();
  const ttlMs = options.ttlMs ?? 5 * 60 * 1000;

  try {
    const acquired = await client.set(key, token, "PX", ttlMs, "NX");
    if (acquired !== "OK") {
      logger.debug(`Cron "${name}" skipped: lock held by another replica`);
      return undefined;
    }
  } catch (error) {
    logger.warn(
      `Cron lock "${name}" skipped: Redis error (${
        error instanceof Error ? error.message : String(error)
      })`,
    );
    return undefined;
  }

  try {
    return await task();
  } finally {
    try {
      await client.eval(RELEASE_SCRIPT, 1, key, token);
    } catch (error) {
      logger.warn(
        `Failed to release cron lock "${name}": ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
