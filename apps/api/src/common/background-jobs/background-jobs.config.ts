import "../../config/preload-env.ts";

/**
 * Background job runtime switches.
 *
 * BullMQ processors and cron jobs are enabled by default for local
 * development, tests and the dedicated worker process. The HTTP API
 * deployment sets RUN_BACKGROUND_JOBS=false so only the worker processes
 * background work.
 */
export function isBackgroundJobsEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const raw = (env.RUN_BACKGROUND_JOBS ?? "").trim().toLowerCase();
  if (raw === "") {
    return true;
  }
  return raw !== "false" && raw !== "0";
}

/**
 * Returns true when background job providers (BullMQ processors and
 * dedicated cron scheduler providers) should be registered.
 *
 * NODE_ENV=test keeps the existing Redis-free behaviour: processors and
 * schedulers are not registered so unit and e2e tests never require Redis.
 */
export function shouldRegisterBackgroundJobs(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return env.NODE_ENV !== "test" && isBackgroundJobsEnabled(env);
}

/**
 * Returns the provider list when background jobs are enabled, otherwise
 * an empty array. Centralises the conditional provider registration used
 * by feature modules.
 */
export function backgroundJobProviders<T>(
  providers: T[],
  env: NodeJS.ProcessEnv = process.env,
): T[] {
  return shouldRegisterBackgroundJobs(env) ? providers : [];
}
