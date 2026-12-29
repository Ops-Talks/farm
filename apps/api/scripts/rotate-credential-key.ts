import { Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { config as loadEnv } from "dotenv";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { DataSource } from "typeorm";
import { SnakeNamingStrategy } from "../src/common/database/snake-naming.strategy.ts";
import { CredentialCryptoService } from "../src/common/crypto/credential-crypto.service.ts";
import { CredentialKeyRotation } from "../src/common/crypto/credential-key-rotation.ts";
import { resolveCredentialEncryptionKeys } from "../src/common/crypto/credential-key-utils.ts";
import { IntegrationCredential } from "../src/modules/integrations/entities/integration-credential.entity.ts";

export interface RotationCliOptions {
  dryRun: boolean;
  batchSize: number;
}

export interface RotationCliConfig {
  credentials: {
    encryptionKey: string;
    encryptionKeys: string;
    activeVersion: number;
    legacyJwtSecret: string;
  };
  database: {
    host: string;
    port: number;
    username: string;
    password: string;
    database: string;
  };
}

/**
 * Parses CLI flags for the credential key rotation script.
 */
export function parseRotationCliOptions(argv: string[]): RotationCliOptions {
  const options: RotationCliOptions = { dryRun: false, batchSize: 100 };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") {
      options.dryRun = true;
      continue;
    }
    if (arg === "--batch-size" || arg.startsWith("--batch-size=")) {
      const raw =
        arg === "--batch-size" ? argv[++i] : arg.slice("--batch-size=".length);
      const parsed = Number(raw);
      if (!Number.isInteger(parsed) || parsed < 1) {
        throw new Error("--batch-size must be a positive integer");
      }
      options.batchSize = parsed;
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }

  return options;
}

/**
 * Resolves only the configuration needed for rotation: database connection
 * settings and credential encryption keys. Does not require unrelated app
 * secrets such as JWT_SECRET.
 */
export function resolveRotationCliConfig(
  env: NodeJS.ProcessEnv,
): RotationCliConfig {
  const encryptionKey = env.CREDENTIAL_ENCRYPTION_KEY ?? "";
  const encryptionKeys = env.CREDENTIAL_ENCRYPTION_KEYS ?? "";
  const activeVersion = Number(env.CREDENTIAL_ENCRYPTION_ACTIVE_VERSION ?? "1");

  resolveCredentialEncryptionKeys({
    encryptionKey,
    encryptionKeys,
    activeVersion,
  });

  const port = Number(env.DATABASE_PORT ?? "5432");
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("DATABASE_PORT must be a valid TCP port");
  }

  const isProduction =
    env.NODE_ENV === "production" || env.NODE_ENV === "provision";
  const password = env.DATABASE_PASSWORD ?? (isProduction ? "" : "postgres");
  if (!password) {
    throw new Error("DATABASE_PASSWORD is required");
  }

  return {
    credentials: {
      encryptionKey,
      encryptionKeys,
      activeVersion,
      legacyJwtSecret: env.CREDENTIAL_LEGACY_JWT_SECRET ?? "",
    },
    database: {
      host: env.DATABASE_HOST ?? "localhost",
      port,
      username: env.DATABASE_USER ?? "postgres",
      password,
      database: env.DATABASE_NAME ?? "farm",
    },
  };
}

async function main(): Promise<void> {
  loadEnv();
  const logger = new Logger("rotate-credential-key");
  const options = parseRotationCliOptions(process.argv.slice(2));
  const resolved = resolveRotationCliConfig(process.env);

  const configService = new ConfigService({
    credentials: resolved.credentials,
  });
  const cryptoService = new CredentialCryptoService(configService);

  const dataSource = new DataSource({
    type: "postgres",
    ...resolved.database,
    entities: [IntegrationCredential],
    synchronize: false,
    namingStrategy: new SnakeNamingStrategy(),
  });

  await dataSource.initialize();
  try {
    const rotation = new CredentialKeyRotation(
      dataSource.getRepository(IntegrationCredential),
      cryptoService,
    );
    const summary = await rotation.rotate(options);
    logger.log(
      `Credential key rotation complete: dryRun=${summary.dryRun} scanned=${summary.scanned} rotated=${summary.rotated} skipped=${summary.skipped} failed=${summary.failed} activeVersion=${cryptoService.activeKeyVersion}`,
    );
    if (summary.failed > 0) {
      for (const failure of summary.errors) {
        logger.error(
          `Credential id=${failure.credentialId} could not be rotated: ${failure.error}`,
        );
      }
      process.exitCode = 1;
    }
  } finally {
    await dataSource.destroy();
  }
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  main().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    // Use console.error before Nest logger is available.
    console.error(`rotate-credential-key failed: ${message}`);
    process.exit(1);
  });
}
