import { timingSafeEqual } from "node:crypto";

import type { INestApplication } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { SwaggerModule } from "@nestjs/swagger";
import type { NextFunction, Request, Response } from "express";
import { createSwaggerConfig } from "../swagger/swagger-config.ts";

const CORS_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];

const SWAGGER_PROTECTED_PATHS = [
  "/api/docs",
  "/api/docs-json",
  "/api/docs-yaml",
  "/api/docs/swagger-ui-bundle.js",
  "/api/docs/swagger-ui-init.js",
  "/api/docs/swagger-ui.css",
];

/**
 * Parses a comma-separated ALLOWED_ORIGINS value into an explicit origin list.
 * Blank entries are ignored. Wildcards are rejected so CORS never reflects
 * arbitrary origins with credentials.
 */
export function parseAllowedOrigins(raw: string | undefined): string[] {
  if (!raw) {
    return [];
  }
  const origins = raw
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  if (origins.some((origin) => origin === "*")) {
    throw new Error(
      "ALLOWED_ORIGINS must not contain wildcard '*'; configure explicit http(s) origins",
    );
  }
  return origins;
}

/**
 * Enables CORS only when explicit origins are configured. CORS stays disabled
 * for an empty/blank allowlist, and credentials are only paired with an
 * explicit origin list (never a reflected origin).
 */
export function configureCors(
  app: INestApplication,
  allowedOrigins: string | undefined,
): void {
  const origins = parseAllowedOrigins(allowedOrigins);
  if (origins.length === 0) {
    return;
  }
  app.enableCors({
    origin: origins,
    methods: CORS_METHODS,
    credentials: true,
  });
}

/**
 * Constant-time string comparison that guards against length mismatches.
 */
export function timingSafeStringEqual(
  provided: string,
  expected: string,
): boolean {
  const providedBuffer = Buffer.from(provided, "utf8");
  const expectedBuffer = Buffer.from(expected, "utf8");
  if (providedBuffer.length !== expectedBuffer.length) {
    return false;
  }
  return timingSafeEqual(providedBuffer, expectedBuffer);
}

/**
 * Builds HTTP Basic Auth middleware for Swagger endpoints. Empty configured
 * credentials reject every request (fail closed); there is no fallback pair.
 */
export function createSwaggerAuthMiddleware(
  username: string,
  password: string,
): (req: Request, res: Response, next: NextFunction) => void {
  return (req, res, next) => {
    const authorization = req.headers["authorization"];
    if (authorization) {
      const [scheme, encoded] = authorization.split(" ");
      if (scheme?.toLowerCase() === "basic" && encoded) {
        const decoded = Buffer.from(encoded, "base64").toString("utf8");
        const separator = decoded.indexOf(":");
        if (separator >= 0) {
          const providedUser = decoded.slice(0, separator);
          const providedPassword = decoded.slice(separator + 1);
          if (
            username.length > 0 &&
            password.length > 0 &&
            timingSafeStringEqual(providedUser, username) &&
            timingSafeStringEqual(providedPassword, password)
          ) {
            return next();
          }
        }
      }
    }
    res.setHeader("WWW-Authenticate", 'Basic realm="Farm API Docs"');
    res.status(401).send("Unauthorized");
  };
}

/**
 * Mounts Swagger UI and its JSON spec only when swagger.enabled is true.
 * Routes are absent when disabled; when enabled they are always protected by
 * HTTP Basic Auth with configured credentials.
 */
export function configureSwagger(
  app: INestApplication,
  configService: ConfigService,
): void {
  if (configService.get<boolean>("swagger.enabled") !== true) {
    return;
  }

  const swaggerUser = configService.get<string>("swagger.user") ?? "";
  const swaggerPassword = configService.get<string>("swagger.password") ?? "";

  app.use(
    SWAGGER_PROTECTED_PATHS,
    createSwaggerAuthMiddleware(swaggerUser, swaggerPassword),
  );
  const swaggerConfig = createSwaggerConfig();
  SwaggerModule.setup("api/docs", app, () =>
    SwaggerModule.createDocument(app, swaggerConfig),
  );
}
