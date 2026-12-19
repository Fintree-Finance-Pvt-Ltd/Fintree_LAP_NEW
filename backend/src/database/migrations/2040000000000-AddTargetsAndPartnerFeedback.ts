import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTargetsAndPartnerFeedback2040000000000
  implements MigrationInterface
{
  name = 'AddTargetsAndPartnerFeedback2040000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hasColumn = async (
      table: string,
      column: string,
    ): Promise<boolean> => {
      const rows = await queryRunner.query(
        `SELECT COLUMN_NAME
         FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = ?
           AND COLUMN_NAME = ?
         LIMIT 1`,
        [table, column],
      );
      return rows.length > 0;
    };

    const hasTable = async (table: string): Promise<boolean> => {
      const rows = await queryRunner.query(
        `SELECT TABLE_NAME
         FROM INFORMATION_SCHEMA.TABLES
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = ?
         LIMIT 1`,
        [table],
      );
      return rows.length > 0;
    };

    if (!(await hasTable('user_monthly_targets'))) {
      await queryRunner.query(`
        CREATE TABLE user_monthly_targets (
          id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
          user_id BIGINT UNSIGNED NOT NULL,
          month VARCHAR(7) NOT NULL,
          target_leads INT NOT NULL DEFAULT 15,
          target_partner_routed INT NOT NULL DEFAULT 5,
          target_volume DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
          updated_by BIGINT UNSIGNED NULL,
          created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
          updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
          PRIMARY KEY (id),
          UNIQUE KEY UQ_user_monthly_targets_user_month (user_id, month),
          KEY IDX_user_monthly_targets_user_id (user_id),
          KEY IDX_user_monthly_targets_month (month),
          CONSTRAINT FK_user_monthly_targets_user
            FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
    }

    if (!(await hasColumn('applications', 'partner_outcome'))) {
      await queryRunner.query(
        `ALTER TABLE applications ADD COLUMN partner_outcome VARCHAR(30) NULL DEFAULT NULL AFTER partner_remarks`,
      );
    }
    if (!(await hasColumn('applications', 'partner_outcome_notes'))) {
      await queryRunner.query(
        `ALTER TABLE applications ADD COLUMN partner_outcome_notes TEXT NULL AFTER partner_outcome`,
      );
    }
    if (!(await hasColumn('applications', 'partner_outcome_updated_at'))) {
      await queryRunner.query(
        `ALTER TABLE applications ADD COLUMN partner_outcome_updated_at DATETIME(6) NULL AFTER partner_outcome_notes`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const dropIfExists = async (table: string, column: string) => {
      const rows = await queryRunner.query(
        `SELECT COLUMN_NAME
         FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = ?
           AND COLUMN_NAME = ?
         LIMIT 1`,
        [table, column],
      );
      if (rows.length > 0) {
        await queryRunner.query(`ALTER TABLE ${table} DROP COLUMN ${column}`);
      }
    };

    await dropIfExists('applications', 'partner_outcome_updated_at');
    await dropIfExists('applications', 'partner_outcome_notes');
    await dropIfExists('applications', 'partner_outcome');
    await queryRunner.query(`DROP TABLE IF EXISTS user_monthly_targets`);
  }
}
