import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddEmployeeSelfieAndLeadPhoto2030000000000
  implements MigrationInterface
{
  name = 'AddEmployeeSelfieAndLeadPhoto2030000000000';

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

    if (!(await hasColumn('users', 'selfie_url'))) {
      await queryRunner.query(
        `ALTER TABLE users ADD COLUMN selfie_url VARCHAR(500) NULL AFTER location`,
      );
    }
    if (!(await hasColumn('users', 'selfie_captured_at'))) {
      await queryRunner.query(
        `ALTER TABLE users ADD COLUMN selfie_captured_at DATETIME(6) NULL AFTER selfie_url`,
      );
    }

    if (!(await hasColumn('applications', 'rm_with_customer_photo_url'))) {
      await queryRunner.query(
        `ALTER TABLE applications ADD COLUMN rm_with_customer_photo_url VARCHAR(500) NULL AFTER bm_decided_by`,
      );
    }
    if (!(await hasColumn('applications', 'rm_with_customer_photo_at'))) {
      await queryRunner.query(
        `ALTER TABLE applications ADD COLUMN rm_with_customer_photo_at DATETIME(6) NULL AFTER rm_with_customer_photo_url`,
      );
    }
    if (!(await hasColumn('applications', 'rm_with_customer_lat'))) {
      await queryRunner.query(
        `ALTER TABLE applications ADD COLUMN rm_with_customer_lat DECIMAL(10, 7) NULL AFTER rm_with_customer_photo_at`,
      );
    }
    if (!(await hasColumn('applications', 'rm_with_customer_lng'))) {
      await queryRunner.query(
        `ALTER TABLE applications ADD COLUMN rm_with_customer_lng DECIMAL(10, 7) NULL AFTER rm_with_customer_lat`,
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

    await dropIfExists('applications', 'rm_with_customer_lng');
    await dropIfExists('applications', 'rm_with_customer_lat');
    await dropIfExists('applications', 'rm_with_customer_photo_at');
    await dropIfExists('applications', 'rm_with_customer_photo_url');
    await dropIfExists('users', 'selfie_captured_at');
    await dropIfExists('users', 'selfie_url');
  }
}
