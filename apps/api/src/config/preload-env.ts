import { config as loadDotenv } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Loads `.env` before feature modules evaluate env-dependent provider lists
 * and cron expressions. Nest's ConfigModule.forRoot() loads `.env` later
 * (when AppModule is decorated), which is too late for module-level gating.
 *
 * Matches @nestjs/config's default behaviour: existing process environment
 * variables take precedence (override: false). Checks cwd, apps/api and the
 * monorepo root so dev commands and compiled entrypoints find the same file.
 */
export function preloadEnv(): void {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(process.cwd(), ".env"),
    resolve(here, "../../.env"),
    resolve(here, "../../../.env"),
  ];

  for (const path of candidates) {
    loadDotenv({ path, override: false, quiet: true });
  }
}

preloadEnv();
