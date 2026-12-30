import { vi } from "vitest";
/**
 * Tests for configuration factory and validation schema.
 *
 * The `configuration` function is evaluated at call time, so env vars set
 * before calling it are reflected in the returned object. This allows us to
 * exercise both the fallback (right-hand side of `??`/`||`) and the env-var
 * (left-hand side) branches for every option.
 *
 * Each test resets the module registry with vi.resetModules() and re-imports
 * the module dynamically so environment variables are read fresh.
 */

// Store the original env so we can restore it after each test.
const originalEnv = { ...process.env };

afterEach(() => {
  // Restore env to its original state to avoid test pollution.
  Object.keys(process.env).forEach((key) => {
    if (!(key in originalEnv)) {
      delete process.env[key];
    }
  });
  Object.assign(process.env, originalEnv);
});

describe("configuration", () => {
  it("returns safe empty secret defaults when no environment variables are set", async () => {
    // Clear relevant env vars so the fallback branches are executed.
    const keysToDelete = [
      "NODE_ENV",
      "PORT",
      "LOG_LEVEL",
      "DATABASE_TYPE",
      "DATABASE_HOST",
      "DATABASE_PORT",
      "DATABASE_USER",
      "DATABASE_PASSWORD",
      "DATABASE_NAME",
      "DATABASE_SYNC",
      "DATABASE_POOL_SIZE",
      "JWT_SECRET",
      "JWT_EXPIRATION",
      "CREDENTIAL_ENCRYPTION_KEY",
      "CREDENTIAL_ENCRYPTION_KEYS",
      "CREDENTIAL_ENCRYPTION_ACTIVE_VERSION",
      "CREDENTIAL_LEGACY_JWT_SECRET",
      "ALLOWED_ORIGINS",
      "THROTTLE_TTL",
      "THROTTLE_LIMIT",
      "OTEL_ENABLED",
      "OTEL_EXPORTER_ENDPOINT",
      "OTEL_SERVICE_NAME",
      "REDIS_HOST",
      "REDIS_PORT",
      "CACHE_TTL",
      "SMTP_HOST",
      "SMTP_PORT",
      "SMTP_SECURE",
      "SMTP_USER",
      "SMTP_PASS",
      "SMTP_FROM",
      "GRAFANA_URL",
      "SWAGGER_ENABLED",
      "SWAGGER_USER",
      "SWAGGER_PASSWORD",
      "OPENCOST_URL",
    ];
    keysToDelete.forEach((key) => delete process.env[key]);

    vi.resetModules();
    const { configuration } = await import("./configuration.ts");
    const config = configuration();

    expect(config.env).toBe("development");
    expect(config.port).toBe(3000);
    expect(config.log.level).toBe("info");
    expect(config.database.type).toBe("postgres");
    expect(config.database.host).toBe("localhost");
    expect(config.database.port).toBe(5432);
    expect(config.database.username).toBe("postgres");
    expect(config.database.password).toBe("");
    expect(config.database.name).toBe("farm");
    expect(config.database.synchronize).toBe(false);
    expect(config.database.poolSize).toBe(10);
    expect(config.auth.jwtSecret).toBe("");
    expect(config.auth.jwtExpiresIn).toBe("3600s");
    expect(config.credentials.encryptionKey).toBe("");
    expect(config.credentials.encryptionKeys).toBe("");
    expect(config.credentials.activeVersion).toBe(1);
    expect(config.credentials.legacyJwtSecret).toBe("");
    expect(config.cors.allowedOrigins).toBe("");
    expect(config.swagger.enabled).toBe(false);
    expect(config.swagger.user).toBe("");
    expect(config.swagger.password).toBe("");
    expect(config.throttle.ttl).toBe(60000);
    expect(config.throttle.limit).toBe(10);
    expect(config.otel.enabled).toBe(false);
    expect(config.otel.exporterEndpoint).toBe(
      "http://localhost:4318/v1/traces",
    );
    expect(config.otel.serviceName).toBe("farm-api");
    expect(config.cache.redisHost).toBe("");
    expect(config.cache.redisPort).toBe(6379);
    expect(config.cache.ttl).toBe(30);
    expect(config.smtp.host).toBe("");
    expect(config.smtp.port).toBe(587);
    expect(config.smtp.secure).toBe(false);
    expect(config.smtp.user).toBe("");
    expect(config.smtp.pass).toBe("");
    expect(config.smtp.from).toBe("Farm <noreply@farm.local>");
    expect(config.grafana.url).toBe("");
    expect(config.opencost.url).toBe("");
  });

  it("uses environment variables when they are set (env-var branches)", async () => {
    process.env.NODE_ENV = "production";
    process.env.PORT = "8080";
    process.env.LOG_LEVEL = "warn";
    process.env.DATABASE_TYPE = "postgres";
    process.env.DATABASE_HOST = "db.example.com";
    process.env.DATABASE_PORT = "5433";
    process.env.DATABASE_USER = "myuser";
    process.env.DATABASE_PASSWORD = "mypassword";
    process.env.DATABASE_NAME = "mydb";
    process.env.DATABASE_SYNC = "true";
    process.env.DATABASE_POOL_SIZE = "5";
    process.env.JWT_SECRET = "my-super-secret-key-that-is-at-least-32-chars";
    process.env.JWT_EXPIRATION = "7200s";
    process.env.CREDENTIAL_ENCRYPTION_KEY = "11".repeat(32);
    process.env.CREDENTIAL_ENCRYPTION_KEYS = `1:${"11".repeat(32)}`;
    process.env.CREDENTIAL_ENCRYPTION_ACTIVE_VERSION = "2";
    process.env.CREDENTIAL_LEGACY_JWT_SECRET = "legacy-secret-value";
    process.env.ALLOWED_ORIGINS = "https://example.com";
    process.env.THROTTLE_TTL = "30000";
    process.env.THROTTLE_LIMIT = "50";
    process.env.OTEL_ENABLED = "true";
    process.env.OTEL_EXPORTER_ENDPOINT = "http://otel.example.com/traces";
    process.env.OTEL_SERVICE_NAME = "my-service";
    process.env.REDIS_HOST = "redis.example.com";
    process.env.REDIS_PORT = "6380";
    process.env.CACHE_TTL = "60";
    process.env.SMTP_HOST = "smtp.example.com";
    process.env.SMTP_PORT = "465";
    process.env.SMTP_SECURE = "true";
    process.env.SMTP_USER = "smtp-user";
    process.env.SMTP_PASS = "smtp-pass";
    process.env.SMTP_FROM = "no-reply@example.com";
    process.env.GRAFANA_URL = "https://grafana.example.com";
    process.env.OPENCOST_URL = "https://opencost.example.com";
    process.env.SWAGGER_ENABLED = "true";
    process.env.SWAGGER_USER = "docs-user";
    process.env.SWAGGER_PASSWORD = "docs-password";

    vi.resetModules();
    const { configuration } = await import("./configuration.ts");
    const config = configuration();

    expect(config.env).toBe("production");
    expect(config.port).toBe(8080);
    expect(config.log.level).toBe("warn");
    expect(config.database.type).toBe("postgres");
    expect(config.database.host).toBe("db.example.com");
    expect(config.database.port).toBe(5433);
    expect(config.database.username).toBe("myuser");
    expect(config.database.password).toBe("mypassword");
    expect(config.database.name).toBe("mydb");
    expect(config.database.synchronize).toBe(true);
    expect(config.database.poolSize).toBe(5);
    expect(config.auth.jwtSecret).toBe(
      "my-super-secret-key-that-is-at-least-32-chars",
    );
    expect(config.auth.jwtExpiresIn).toBe("7200s");
    expect(config.credentials.encryptionKey).toBe("11".repeat(32));
    expect(config.credentials.encryptionKeys).toBe(`1:${"11".repeat(32)}`);
    expect(config.credentials.activeVersion).toBe(2);
    expect(config.credentials.legacyJwtSecret).toBe("legacy-secret-value");
    expect(config.cors.allowedOrigins).toBe("https://example.com");
    expect(config.swagger.enabled).toBe(true);
    expect(config.swagger.user).toBe("docs-user");
    expect(config.swagger.password).toBe("docs-password");
    expect(config.throttle.ttl).toBe(30000);
    expect(config.throttle.limit).toBe(50);
    expect(config.otel.enabled).toBe(true);
    expect(config.otel.exporterEndpoint).toBe("http://otel.example.com/traces");
    expect(config.otel.serviceName).toBe("my-service");
    expect(config.cache.redisHost).toBe("redis.example.com");
    expect(config.cache.redisPort).toBe(6380);
    expect(config.cache.ttl).toBe(60);
    expect(config.smtp.host).toBe("smtp.example.com");
    expect(config.smtp.port).toBe(465);
    expect(config.smtp.secure).toBe(true);
    expect(config.smtp.user).toBe("smtp-user");
    expect(config.smtp.pass).toBe("smtp-pass");
    expect(config.smtp.from).toBe("no-reply@example.com");
    expect(config.grafana.url).toBe("https://grafana.example.com");
    expect(config.opencost.url).toBe("https://opencost.example.com");
  });

  it("DATABASE_SYNC is false when not set to 'true'", async () => {
    process.env.DATABASE_SYNC = "false";

    vi.resetModules();
    const { configuration } = await import("./configuration.ts");
    expect(configuration().database.synchronize).toBe(false);
  });

  it("SMTP_SECURE is false when not set to 'true'", async () => {
    process.env.SMTP_SECURE = "0";

    vi.resetModules();
    const { configuration } = await import("./configuration.ts");
    expect(configuration().smtp.secure).toBe(false);
  });

  it("OTEL_ENABLED is false when set to any value other than 'true'", async () => {
    process.env.OTEL_ENABLED = "1";

    vi.resetModules();
    const { configuration } = await import("./configuration.ts");
    expect(configuration().otel.enabled).toBe(false);
  });
});

describe("validationSchema", () => {
  const validProductionEnv = {
    NODE_ENV: "production",
    JWT_SECRET: "production-secret-key-0123456789abcdef",
    DATABASE_PASSWORD: "strong-database-password",
    CREDENTIAL_ENCRYPTION_KEY: "11".repeat(32),
  };

  it("is defined and is a Joi object schema", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    expect(validationSchema).toBeDefined();
    expect(typeof validationSchema.validate).toBe("function");
  });

  it("validates successfully with development defaults", async () => {
    vi.resetModules();
    const { DEV_TEST_ONLY_DEFAULTS, validationSchema } =
      await import("./configuration.ts");
    const { error, value } = validationSchema.validate({});
    expect(error).toBeUndefined();
    expect(value.NODE_ENV).toBe("development");
    expect(value.DATABASE_PASSWORD).toBe(
      DEV_TEST_ONLY_DEFAULTS.databasePassword,
    );
    expect(value.JWT_SECRET).toBe(DEV_TEST_ONLY_DEFAULTS.jwtSecret);
    expect(value.CREDENTIAL_ENCRYPTION_KEY).toBe(
      DEV_TEST_ONLY_DEFAULTS.credentialEncryptionKey,
    );
    expect(value.CREDENTIAL_ENCRYPTION_ACTIVE_VERSION).toBe(1);
    expect(value.ALLOWED_ORIGINS).toBe("");
    expect(value.SWAGGER_ENABLED).toBe(false);
    expect(value.SWAGGER_USER).toBe("");
    expect(value.SWAGGER_PASSWORD).toBe("");
  });

  it("allows explicit test environment with dev/test-only defaults", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const { error } = validationSchema.validate({ NODE_ENV: "test" });
    expect(error).toBeUndefined();
  });

  it("rejects unknown NODE_ENV values", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const { error } = validationSchema.validate({ NODE_ENV: "unknown" });
    expect(error).toBeDefined();
  });

  it("rejects DATABASE_TYPE values other than postgres", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const { error: e1 } = validationSchema.validate({
      DATABASE_TYPE: "sqlite",
    });
    expect(e1).toBeDefined();
    const { error: e2 } = validationSchema.validate({
      DATABASE_TYPE: "better-sqlite3",
    });
    expect(e2).toBeDefined();
  });

  it("allows OPENCOST_URL to be unset or empty", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    expect(validationSchema.validate({}).error).toBeUndefined();
    expect(
      validationSchema.validate({ OPENCOST_URL: "" }).error,
    ).toBeUndefined();
  });

  it("rejects a non-URL OPENCOST_URL", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    expect(
      validationSchema.validate({ OPENCOST_URL: "not-a-url" }).error,
    ).toBeDefined();
  });

  it("accepts a complete production configuration", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const { error } = validationSchema.validate(validProductionEnv);
    expect(error).toBeUndefined();
  });

  it("rejects production config without JWT_SECRET", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const { error } = validationSchema.validate({
      NODE_ENV: "production",
      DATABASE_PASSWORD: "strong-database-password",
      CREDENTIAL_ENCRYPTION_KEY: validProductionEnv.CREDENTIAL_ENCRYPTION_KEY,
    });
    expect(error).toBeDefined();
    expect(error?.message).toContain("JWT_SECRET");
  });

  it("rejects production config with short JWT_SECRET", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const { error } = validationSchema.validate({
      ...validProductionEnv,
      JWT_SECRET: "too-short-secret-value",
    });
    expect(error).toBeDefined();
  });

  it("rejects known placeholder JWT_SECRET values", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    for (const placeholder of [
      "super-secret-key-change-me-in-production",
      "change-me-this-must-be-at-least-32-characters-long",
    ]) {
      const { error } = validationSchema.validate({
        ...validProductionEnv,
        JWT_SECRET: placeholder,
      });
      expect(error).toBeDefined();
    }
  });

  it("requires JWT_SECRET and DATABASE_PASSWORD in provision", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const { error: missingJwt } = validationSchema.validate({
      NODE_ENV: "provision",
      DATABASE_PASSWORD: "strong-database-password",
      CREDENTIAL_ENCRYPTION_KEY: validProductionEnv.CREDENTIAL_ENCRYPTION_KEY,
    });
    expect(missingJwt).toBeDefined();
    expect(missingJwt?.message).toContain("JWT_SECRET");
    const { error: missingDb } = validationSchema.validate({
      NODE_ENV: "provision",
      JWT_SECRET: validProductionEnv.JWT_SECRET,
      CREDENTIAL_ENCRYPTION_KEY: validProductionEnv.CREDENTIAL_ENCRYPTION_KEY,
    });
    expect(missingDb).toBeDefined();
    expect(missingDb?.message).toContain("DATABASE_PASSWORD");
  });

  it("rejects production config without DATABASE_PASSWORD", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const { error } = validationSchema.validate({
      NODE_ENV: "production",
      JWT_SECRET: validProductionEnv.JWT_SECRET,
      CREDENTIAL_ENCRYPTION_KEY: validProductionEnv.CREDENTIAL_ENCRYPTION_KEY,
    });
    expect(error).toBeDefined();
    expect(error?.message).toContain("DATABASE_PASSWORD");
  });

  it("rejects wildcard ALLOWED_ORIGINS in production", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const { error } = validationSchema.validate({
      ...validProductionEnv,
      ALLOWED_ORIGINS: "*",
    });
    expect(error).toBeDefined();
    const { error: mixed } = validationSchema.validate({
      ...validProductionEnv,
      ALLOWED_ORIGINS: "https://example.com,*",
    });
    expect(mixed).toBeDefined();
  });

  it("rejects invalid ALLOWED_ORIGINS entries", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    for (const invalid of [
      "ftp://example.com",
      "example.com",
      "https://example.com/path",
      "not a uri",
    ]) {
      const { error } = validationSchema.validate({
        ...validProductionEnv,
        ALLOWED_ORIGINS: invalid,
      });
      expect(error).toBeDefined();
    }
  });

  it("accepts comma-separated http(s) ALLOWED_ORIGINS with whitespace", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const { error, value } = validationSchema.validate({
      ...validProductionEnv,
      ALLOWED_ORIGINS:
        "https://example.com, http://localhost:3000 ,https://app.example.com:8443",
    });
    expect(error).toBeUndefined();
    expect(value.ALLOWED_ORIGINS).toBe(
      "https://example.com, http://localhost:3000 ,https://app.example.com:8443",
    );
  });

  it("rejects Swagger enabled in production without credentials", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const { error: missingBoth } = validationSchema.validate({
      ...validProductionEnv,
      SWAGGER_ENABLED: true,
    });
    expect(missingBoth).toBeDefined();
    const { error: missingUser } = validationSchema.validate({
      ...validProductionEnv,
      SWAGGER_ENABLED: true,
      SWAGGER_PASSWORD: "strong-swagger-password",
    });
    expect(missingUser).toBeDefined();
    const { error: missingPassword } = validationSchema.validate({
      ...validProductionEnv,
      SWAGGER_ENABLED: true,
      SWAGGER_USER: "ops",
    });
    expect(missingPassword).toBeDefined();
  });

  it("rejects short Swagger password in production", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const { error } = validationSchema.validate({
      ...validProductionEnv,
      SWAGGER_ENABLED: true,
      SWAGGER_USER: "ops",
      SWAGGER_PASSWORD: "short",
    });
    expect(error).toBeDefined();
  });

  it("accepts Swagger disabled in production without credentials", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const { error, value } = validationSchema.validate({
      ...validProductionEnv,
      SWAGGER_ENABLED: false,
    });
    expect(error).toBeUndefined();
    expect(value.SWAGGER_ENABLED).toBe(false);
  });

  it("accepts Swagger enabled in production with valid credentials", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const { error } = validationSchema.validate({
      ...validProductionEnv,
      SWAGGER_ENABLED: true,
      SWAGGER_USER: "ops",
      SWAGGER_PASSWORD: "strong-swagger-password",
    });
    expect(error).toBeUndefined();
  });

  it("accepts production config without SMTP_HOST (SMTP is optional)", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const { error } = validationSchema.validate(validProductionEnv);
    expect(error).toBeUndefined();
  });

  it("accepts production config with SMTP_HOST configured", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const { error } = validationSchema.validate({
      ...validProductionEnv,
      SMTP_HOST: "smtp.example.com",
    });
    expect(error).toBeUndefined();
  });

  it("requires CREDENTIAL_ENCRYPTION_KEY in production and provision", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const { error: productionError } = validationSchema.validate({
      NODE_ENV: "production",
      JWT_SECRET: validProductionEnv.JWT_SECRET,
      DATABASE_PASSWORD: validProductionEnv.DATABASE_PASSWORD,
    });
    expect(productionError).toBeDefined();
    expect(productionError?.message).toContain("CREDENTIAL_ENCRYPTION_KEY");
    const { error: provisionError } = validationSchema.validate({
      NODE_ENV: "provision",
      JWT_SECRET: validProductionEnv.JWT_SECRET,
      DATABASE_PASSWORD: validProductionEnv.DATABASE_PASSWORD,
    });
    expect(provisionError).toBeDefined();
    expect(provisionError?.message).toContain("CREDENTIAL_ENCRYPTION_KEY");
  });

  it("rejects invalid CREDENTIAL_ENCRYPTION_KEY formats", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    for (const invalid of [
      "short",
      "g".repeat(64),
      Buffer.alloc(16).toString("base64"),
      "11".repeat(31),
    ]) {
      const { error } = validationSchema.validate({
        ...validProductionEnv,
        CREDENTIAL_ENCRYPTION_KEY: invalid,
      });
      expect(error).toBeDefined();
    }
  });

  it("accepts base64 CREDENTIAL_ENCRYPTION_KEY and validates key maps", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const base64Key = Buffer.from("22".repeat(32), "hex").toString("base64");
    const { error } = validationSchema.validate({
      ...validProductionEnv,
      CREDENTIAL_ENCRYPTION_KEY: base64Key,
      CREDENTIAL_ENCRYPTION_KEYS: `1:${"11".repeat(32)},2:${"22".repeat(32)}`,
      CREDENTIAL_ENCRYPTION_ACTIVE_VERSION: 2,
    });
    expect(error).toBeUndefined();
  });

  it("rejects conflicting active keys between CREDENTIAL_ENCRYPTION_KEY and CREDENTIAL_ENCRYPTION_KEYS", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const { error } = validationSchema.validate({
      ...validProductionEnv,
      CREDENTIAL_ENCRYPTION_KEY: "11".repeat(32),
      CREDENTIAL_ENCRYPTION_KEYS: `1:${"11".repeat(32)},2:${"22".repeat(32)}`,
      CREDENTIAL_ENCRYPTION_ACTIVE_VERSION: 2,
    });
    expect(error).toBeDefined();
    expect(error?.message).toContain("conflicts");
  });

  it("rejects non-canonical base64 CREDENTIAL_ENCRYPTION_KEY", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const nonCanonical = `${"A".repeat(42)}B=`;
    const { error } = validationSchema.validate({
      ...validProductionEnv,
      CREDENTIAL_ENCRYPTION_KEY: nonCanonical,
    });
    expect(error).toBeDefined();
  });

  it("rejects invalid CREDENTIAL_ENCRYPTION_KEYS entries and allows active version supplied by CREDENTIAL_ENCRYPTION_KEY", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const invalidMap = validationSchema.validate({
      ...validProductionEnv,
      CREDENTIAL_ENCRYPTION_KEYS: "not-a-map",
    });
    expect(invalidMap.error).toBeDefined();

    const duplicate = validationSchema.validate({
      ...validProductionEnv,
      CREDENTIAL_ENCRYPTION_KEYS: `1:${"11".repeat(32)},1:${"22".repeat(32)}`,
    });
    expect(duplicate.error).toBeDefined();

    const shortKey = validationSchema.validate({
      ...validProductionEnv,
      CREDENTIAL_ENCRYPTION_KEYS: "1:short",
    });
    expect(shortKey.error).toBeDefined();

    const activeFromSingleKey = validationSchema.validate({
      ...validProductionEnv,
      CREDENTIAL_ENCRYPTION_KEYS: `1:${"11".repeat(32)}`,
      CREDENTIAL_ENCRYPTION_ACTIVE_VERSION: 2,
    });
    expect(activeFromSingleKey.error).toBeUndefined();
  });

  it("rejects non-positive CREDENTIAL_ENCRYPTION_ACTIVE_VERSION", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    for (const invalid of [0, -1, 1.5]) {
      const { error } = validationSchema.validate({
        ...validProductionEnv,
        CREDENTIAL_ENCRYPTION_ACTIVE_VERSION: invalid,
      });
      expect(error).toBeDefined();
    }
  });

  it("accepts empty CREDENTIAL_ENCRYPTION_KEYS values", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const { error, value } = validationSchema.validate({
      ...validProductionEnv,
      CREDENTIAL_ENCRYPTION_KEYS: "   ",
    });
    expect(error).toBeUndefined();
    expect(value.CREDENTIAL_ENCRYPTION_KEYS).toBe("   ");
  });

  it("accepts CREDENTIAL_LEGACY_JWT_SECRET as an optional value", async () => {
    vi.resetModules();
    const { validationSchema } = await import("./configuration.ts");
    const { error, value } = validationSchema.validate({
      ...validProductionEnv,
      CREDENTIAL_LEGACY_JWT_SECRET: "legacy-jwt-secret",
    });
    expect(error).toBeUndefined();
    expect(value.CREDENTIAL_LEGACY_JWT_SECRET).toBe("legacy-jwt-secret");
  });
});
