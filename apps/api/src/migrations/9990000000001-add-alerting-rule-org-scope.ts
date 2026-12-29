import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Makes alerting rules organization-scoped: organization_id becomes NOT NULL
 * and rule names become unique per organization instead of globally.
 *
 * This migration intentionally runs after SnakeCaseColumns9990000000000 so
 * the database columns are already snake_case on both legacy and fresh
 * installs. It fails loudly when existing rows have no organization_id rather
 * than silently assigning them to an arbitrary organization.
 */
export class AddAlertingRuleOrgScope9990000000001 implements MigrationInterface {
  name = "AddAlertingRuleOrgScope9990000000001";

  public async up(queryRunner: QueryRunner): Promise<void> {
    const rows = (await queryRunner.query(
      `SELECT COUNT(*)::int AS "count"
       FROM "alerting_rules"
       WHERE "organization_id" IS NULL`,
    )) as { count: number }[];

    const orphanCount = rows[0]?.count ?? 0;
    if (orphanCount > 0) {
      throw new Error(
        `Cannot enforce alerting_rules.organization_id NOT NULL: ` +
          `${orphanCount} existing alerting rule(s) have no organization_id. ` +
          `Backfill organization_id explicitly before running this migration.`,
      );
    }

    await queryRunner.query(
      `ALTER TABLE "alerting_rules" DROP CONSTRAINT IF EXISTS "UQ_alerting_rules_name"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_alerting_rules_name_unique"`,
    );
    await queryRunner.query(
      `ALTER TABLE "alerting_rules" ALTER COLUMN "organization_id" SET NOT NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_alerting_rules_organization_id_name"
       ON "alerting_rules" ("organization_id", "name")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_alerting_rules_organization_id_name"`,
    );
    await queryRunner.query(
      `ALTER TABLE "alerting_rules" ALTER COLUMN "organization_id" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "alerting_rules" ADD CONSTRAINT "UQ_alerting_rules_name" UNIQUE ("name")`,
    );
  }
}
