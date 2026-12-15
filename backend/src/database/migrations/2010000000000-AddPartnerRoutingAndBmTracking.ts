import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPartnerRoutingAndBmTracking2010000000000 implements MigrationInterface {
  name = 'AddPartnerRoutingAndBmTracking2010000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hasColumn = async (table: string, column: string): Promise<boolean> => {
      const rows = await queryRunner.query(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [table, column],
      );
      return rows.length > 0;
    };

    if (!(await hasColumn('applications', 'sent_to_partner_id'))) {
      await queryRunner.query(
        `ALTER TABLE applications ADD COLUMN sent_to_partner_id BIGINT UNSIGNED NULL AFTER product_id`,
      );
      await queryRunner.query(
        `CREATE INDEX IDX_applications_sent_to_partner_id ON applications (sent_to_partner_id)`,
      );
    }
    if (!(await hasColumn('applications', 'sent_to_partner_at'))) {
      await queryRunner.query(
        `ALTER TABLE applications ADD COLUMN sent_to_partner_at DATETIME(6) NULL AFTER sent_to_partner_id`,
      );
    }
    if (!(await hasColumn('applications', 'sent_to_partner_by'))) {
      await queryRunner.query(
        `ALTER TABLE applications ADD COLUMN sent_to_partner_by BIGINT UNSIGNED NULL AFTER sent_to_partner_at`,
      );
    }
    if (!(await hasColumn('applications', 'partner_remarks'))) {
      await queryRunner.query(
        `ALTER TABLE applications ADD COLUMN partner_remarks TEXT NULL AFTER sent_to_partner_by`,
      );
    }
    if (!(await hasColumn('applications', 'bm_remarks'))) {
      await queryRunner.query(
        `ALTER TABLE applications ADD COLUMN bm_remarks TEXT NULL AFTER partner_remarks`,
      );
    }
    if (!(await hasColumn('applications', 'bm_decided_at'))) {
      await queryRunner.query(
        `ALTER TABLE applications ADD COLUMN bm_decided_at DATETIME(6) NULL AFTER bm_remarks`,
      );
    }
    if (!(await hasColumn('applications', 'bm_decided_by'))) {
      await queryRunner.query(
        `ALTER TABLE applications ADD COLUMN bm_decided_by BIGINT UNSIGNED NULL AFTER bm_decided_at`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const dropIfExists = async (column: string) => {
      const rows = await queryRunner.query(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'applications' AND COLUMN_NAME = ?`,
        [column],
      );
      if (rows.length > 0) {
        await queryRunner.query(`ALTER TABLE applications DROP COLUMN ${column}`);
      }
    };

    await dropIfExists('bm_decided_by');
    await dropIfExists('bm_decided_at');
    await dropIfExists('bm_remarks');
    await dropIfExists('partner_remarks');
    await dropIfExists('sent_to_partner_by');
    await dropIfExists('sent_to_partner_at');
    await dropIfExists('sent_to_partner_id');
  }
}
