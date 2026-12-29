import { bootstrapWorker } from "./worker-bootstrap.ts";
import { initTracing, shutdownTracing } from "./common/telemetry/tracing.ts";

// Initialize OpenTelemetry before NestJS bootstraps so auto-instrumentations
// can patch database, outbound HTTP and queue modules at import time.
initTracing();

process.on("unhandledRejection", (reason: unknown) => {
  const message =
    reason instanceof Error ? (reason.stack ?? reason.message) : String(reason);
  console.error("[FatalError] Unhandled promise rejection", {
    reason: message,
  });
  void shutdownTracing().finally(() => process.exit(1));
});

process.on("uncaughtException", (error: Error) => {
  console.error("[FatalError] Uncaught exception", {
    message: error.message,
    stack: error.stack,
  });
  void shutdownTracing().finally(() => process.exit(1));
});

void bootstrapWorker().catch(async (error: unknown) => {
  const message =
    error instanceof Error ? (error.stack ?? error.message) : String(error);
  console.error("[FatalError] Worker bootstrap failed", { error: message });
  await shutdownTracing();
  process.exit(1);
});
