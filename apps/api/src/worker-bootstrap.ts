import { INestApplicationContext, LoggerService } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ConfigService } from "@nestjs/config";
import { WinstonModule } from "nest-winston";
import { WorkerModule } from "./worker.module.ts";
import { loggerConfigFactory } from "./common/logger/logger.config.ts";
import { shutdownTracing } from "./common/telemetry/tracing.ts";

export interface WorkerBootstrapOptions {
  /**
   * When true (default), installs SIGINT/SIGTERM handlers that close the Nest
   * application context and flush tracing before exiting.
   */
  registerSignalHandlers?: boolean;
}

/**
 * Bootstraps the standalone worker application context (no HTTP listener).
 *
 * Initializes structured logging and graceful shutdown. OpenTelemetry is
 * initialized by the worker entrypoint before this function is called so
 * auto-instrumentations patch modules at import time.
 */
export async function bootstrapWorker(
  options: WorkerBootstrapOptions = {},
): Promise<INestApplicationContext> {
  const app = await NestFactory.createApplicationContext(WorkerModule, {
    bufferLogs: true,
  });

  const configService = app.get(ConfigService);
  const env = configService.get<string>("env") || "development";
  const logLevel = configService.get<string>("log.level") || "info";
  const logger: LoggerService = WinstonModule.createLogger(
    loggerConfigFactory(env, logLevel),
  );
  app.useLogger(logger);

  logger.log(
    `Farm worker started (env=${env}, backgroundJobs=${
      configService.get<boolean>("backgroundJobs.enabled") ?? true
    })`,
    "WorkerBootstrap",
  );

  if (options.registerSignalHandlers !== false) {
    let shuttingDown = false;
    const shutdown = async (signal: string): Promise<void> => {
      if (shuttingDown) return;
      shuttingDown = true;
      logger.log(`Received ${signal}; shutting down worker`, "WorkerBootstrap");
      try {
        await app.close();
      } finally {
        await shutdownTracing();
        process.exit(0);
      }
    };
    process.once("SIGTERM", () => void shutdown("SIGTERM"));
    process.once("SIGINT", () => void shutdown("SIGINT"));
  }

  return app;
}
