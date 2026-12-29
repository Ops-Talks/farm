import { Logger } from "@nestjs/common";
import { FindManyOptions, MoreThan, Repository } from "typeorm";
import { IntegrationCredential } from "../../modules/integrations/entities/integration-credential.entity.ts";
import { CredentialCryptoService } from "./credential-crypto.service.ts";

export interface CredentialKeyRotationOptions {
  dryRun?: boolean;
  batchSize?: number;
}

export interface CredentialKeyRotationError {
  credentialId: string;
  error: string;
}

export interface CredentialKeyRotationSummary {
  dryRun: boolean;
  batchSize: number;
  scanned: number;
  rotated: number;
  skipped: number;
  failed: number;
  errors: CredentialKeyRotationError[];
}

export type CredentialRotationRepository = Pick<
  Repository<IntegrationCredential>,
  "find" | "update"
>;

/**
 * Re-encrypts stored integration credentials with the active key version.
 *
 * Rows are processed in keyset-paginated batches ordered by id. Rows already
 * encrypted with the active key and version column are verified and skipped,
 * making repeated runs idempotent. Plaintext is never logged.
 */
export class CredentialKeyRotation {
  private readonly logger = new Logger(CredentialKeyRotation.name);

  constructor(
    private readonly repository: CredentialRotationRepository,
    private readonly cryptoService: CredentialCryptoService,
  ) {}

  async rotate(
    options: CredentialKeyRotationOptions = {},
  ): Promise<CredentialKeyRotationSummary> {
    const dryRun = options.dryRun === true;
    const batchSize = options.batchSize ?? 100;
    if (!Number.isInteger(batchSize) || batchSize < 1) {
      throw new Error("batchSize must be a positive integer");
    }

    const summary: CredentialKeyRotationSummary = {
      dryRun,
      batchSize,
      scanned: 0,
      rotated: 0,
      skipped: 0,
      failed: 0,
      errors: [],
    };

    let lastId: string | null = null;
    let hasMore = true;

    while (hasMore) {
      const findOptions: FindManyOptions<IntegrationCredential> = {
        order: { id: "ASC" },
        take: batchSize,
      };
      if (lastId) {
        findOptions.where = { id: MoreThan(lastId) };
      }

      const rows = await this.repository.find(findOptions);
      if (rows.length === 0) {
        break;
      }

      for (const row of rows) {
        summary.scanned++;
        const storedVersion = row.encryptionKeyVersion ?? 0;
        const activeVersion = this.cryptoService.activeKeyVersion;

        try {
          if (
            storedVersion === activeVersion &&
            this.cryptoService.getPayloadVersion(row.encryptedValue) ===
              activeVersion
          ) {
            // Verify the active row still decrypts before skipping it.
            this.cryptoService.decrypt(row.encryptedValue, storedVersion);
            summary.skipped++;
            continue;
          }

          const plaintext = this.cryptoService.decrypt(
            row.encryptedValue,
            storedVersion,
          );
          const encrypted = this.cryptoService.encrypt(plaintext);

          if (!dryRun) {
            await this.repository.update(
              { id: row.id },
              {
                encryptedValue: encrypted.encryptedValue,
                encryptionKeyVersion: encrypted.keyVersion,
              },
            );
          }
          summary.rotated++;
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          summary.failed++;
          summary.errors.push({ credentialId: row.id, error: message });
          this.logger.error(
            `Failed to rotate integration credential id=${row.id}: ${message}`,
          );
        }
      }

      lastId = rows[rows.length - 1].id;
      hasMore = rows.length === batchSize;
    }

    return summary;
  }
}
