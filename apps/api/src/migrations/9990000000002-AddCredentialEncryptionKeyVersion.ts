import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Adds the credential encryption key version column used to decrypt
 * prefixed integration credential payloads. Existing rows default to 0,
 * meaning legacy unprefixed payloads encrypted from JWT_SECRET.
 */
export class AddCredentialEncryptionKeyVersion9990000000002 implements MigrationInterface {
  name = "AddCredentialEncryptionKeyVersion9990000000002";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "integration_credentials" ADD COLUMN IF NOT EXISTS "encryption_key_version" integer NOT NULL DEFAULT 0`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "integration_credentials" DROP COLUMN IF EXISTS "encryption_key_version"`,
    );
  }
}
