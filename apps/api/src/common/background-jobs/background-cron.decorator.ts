import { Cron } from "@nestjs/schedule";
import { isBackgroundJobsEnabled } from "./background-jobs.config.ts";
import { runWithDistributedLock } from "./distributed-cron-lock.ts";

/**
 * Decorates a scheduled method with:
 * 1. Background-jobs gating (no-op when RUN_BACKGROUND_JOBS=false).
 * 2. A distributed Redis lock so multiple API/worker replicas do not execute
 *    the same cron tick concurrently.
 * 3. The standard NestJS @Cron registration.
 *
 * The wrapper is transparent for direct method calls in unit tests: in
 * NODE_ENV=test the distributed lock is bypassed and the method executes
 * normally.
 */
export function BackgroundCron(
  name: string,
  cronTime: string,
  options: { ttlMs?: number; renewIntervalMs?: number } = {},
): MethodDecorator {
  return (
    target: object,
    propertyKey: string | symbol,
    descriptor: PropertyDescriptor,
  ): PropertyDescriptor => {
    const original = descriptor.value as (...args: unknown[]) => unknown;

    descriptor.value = async function (
      this: unknown,
      ...args: unknown[]
    ): Promise<unknown> {
      if (!isBackgroundJobsEnabled()) {
        return undefined;
      }
      return runWithDistributedLock(name, () => original.apply(this, args), {
        ttlMs: options.ttlMs,
        renewIntervalMs: options.renewIntervalMs,
      });
    };

    Cron(cronTime)(target, propertyKey, descriptor);
    return descriptor;
  };
}
