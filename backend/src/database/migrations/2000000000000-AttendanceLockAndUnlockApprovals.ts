import { MigrationInterface, QueryRunner } from 'typeorm';

export class AttendanceLockAndUnlockApprovals2000000000000 implements MigrationInterface {
  name = 'AttendanceLockAndUnlockApprovals2000000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hasColumn = async (table: string, column: string): Promise<boolean> => {
      const rows = await queryRunner.query(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [table, column],
      );
      return rows.length > 0;
    };

    if (!(await hasColumn('users', 'is_login_locked'))) {
      await queryRunner.query(`ALTER TABLE users ADD COLUMN is_login_locked TINYINT NOT NULL DEFAULT 0 AFTER isActive`);
    }
    if (!(await hasColumn('users', 'locked_reason'))) {
      await queryRunner.query(`ALTER TABLE users ADD COLUMN locked_reason VARCHAR(255) NULL AFTER is_login_locked`);
    }
    if (!(await hasColumn('users', 'locked_at'))) {
      await queryRunner.query(`ALTER TABLE users ADD COLUMN locked_at DATETIME(6) NULL AFTER locked_reason`);
    }
    if (!(await hasColumn('users', 'locked_attendance_id'))) {
      await queryRunner.query(`ALTER TABLE users ADD COLUMN locked_attendance_id BIGINT UNSIGNED NULL AFTER locked_at`);
    }

    if (!(await hasColumn('lap_attendance', 'lock_resolved'))) {
      await queryRunner.query(`ALTER TABLE lap_attendance ADD COLUMN lock_resolved TINYINT NOT NULL DEFAULT 0 AFTER status`);
    }

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS user_unlock_requests (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        user_id BIGINT UNSIGNED NOT NULL,
        attendance_id BIGINT UNSIGNED NULL,
        missed_date VARCHAR(10) NOT NULL,
        approver_id BIGINT UNSIGNED NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
        request_reason TEXT NULL,
        approved_by BIGINT UNSIGNED NULL,
        approved_at DATETIME(6) NULL,
        approval_remarks TEXT NULL,
        created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
        updated_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        INDEX IDX_unlock_requests_user_id (user_id),
        INDEX IDX_unlock_requests_approver_id (approver_id),
        INDEX IDX_unlock_requests_status (status),
        CONSTRAINT FK_unlock_requests_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        CONSTRAINT FK_unlock_requests_approver FOREIGN KEY (approver_id) REFERENCES users(id) ON DELETE SET NULL,
        CONSTRAINT FK_unlock_requests_approved_by FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS user_unlock_requests`);
  }
}
