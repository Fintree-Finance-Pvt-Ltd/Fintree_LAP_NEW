import { MigrationInterface, QueryRunner } from 'typeorm';

export class SalesHierarchyAndMobileLogin1990000000000 implements MigrationInterface {
  name = 'SalesHierarchyAndMobileLogin1990000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS countries (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(120) NOT NULL UNIQUE,
        code VARCHAR(10) NOT NULL UNIQUE,
        is_active TINYINT NOT NULL DEFAULT 1,
        created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
        updated_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS states (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        country_id BIGINT UNSIGNED NOT NULL,
        name VARCHAR(120) NOT NULL,
        code VARCHAR(20) NULL,
        is_active TINYINT NOT NULL DEFAULT 1,
        created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
        updated_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        UNIQUE KEY UQ_states_country_name (country_id, name),
        CONSTRAINT FK_states_country FOREIGN KEY (country_id) REFERENCES countries(id) ON DELETE RESTRICT
      )
    `);

    const hasColumn = async (column: string): Promise<boolean> => {
      const rows = await queryRunner.query(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = ?`,
        [column],
      );
      return rows.length > 0;
    };

    if (!(await hasColumn('mobile'))) {
      await queryRunner.query(`ALTER TABLE users ADD COLUMN mobile VARCHAR(20) NULL AFTER email`);
    }

    await queryRunner.query(`
      UPDATE users
      SET mobile = CONCAT('900000', LPAD(id, 4, '0'))
      WHERE mobile IS NULL OR TRIM(mobile) = ''
    `);

    await queryRunner.query(`ALTER TABLE users MODIFY COLUMN mobile VARCHAR(20) NOT NULL`);

    const mobileIndexes = await queryRunner.query(
      `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'mobile' AND NON_UNIQUE = 0`,
    );
    if (!mobileIndexes.length) {
      await queryRunner.query(`ALTER TABLE users ADD UNIQUE INDEX UQ_users_mobile (mobile)`);
    }

    await queryRunner.query(`ALTER TABLE users MODIFY COLUMN email VARCHAR(180) NULL`);

    if (!(await hasColumn('location'))) {
      await queryRunner.query(`ALTER TABLE users ADD COLUMN location VARCHAR(120) NULL AFTER password_hash`);
    } else {
      await queryRunner.query(`ALTER TABLE users MODIFY COLUMN location VARCHAR(120) NULL`);
    }

    if (!(await hasColumn('country_id'))) {
      await queryRunner.query(`ALTER TABLE users ADD COLUMN country_id BIGINT UNSIGNED NULL AFTER location`);
      await queryRunner.query(`CREATE INDEX IDX_users_country_id ON users (country_id)`);
      await queryRunner.query(`ALTER TABLE users ADD CONSTRAINT FK_users_country FOREIGN KEY (country_id) REFERENCES countries(id) ON DELETE SET NULL`);
    }

    if (!(await hasColumn('state_id'))) {
      await queryRunner.query(`ALTER TABLE users ADD COLUMN state_id BIGINT UNSIGNED NULL AFTER country_id`);
      await queryRunner.query(`CREATE INDEX IDX_users_state_id ON users (state_id)`);
      await queryRunner.query(`ALTER TABLE users ADD CONSTRAINT FK_users_state FOREIGN KEY (state_id) REFERENCES states(id) ON DELETE SET NULL`);
    }

    if (!(await hasColumn('reporting_to'))) {
      await queryRunner.query(`ALTER TABLE users ADD COLUMN reporting_to BIGINT UNSIGNED NULL AFTER state_id`);
      await queryRunner.query(`CREATE INDEX IDX_users_reporting_to ON users (reporting_to)`);
      await queryRunner.query(`ALTER TABLE users ADD CONSTRAINT FK_users_reporting_to FOREIGN KEY (reporting_to) REFERENCES users(id) ON DELETE SET NULL`);
    }

    await queryRunner.query(`
      INSERT IGNORE INTO roles (code, name)
      VALUES
        ('STATE_HEAD', 'STATE HEAD'),
        ('CLUSTER_MANAGER', 'CLUSTER MANAGER')
    `);

    await queryRunner.query(`INSERT IGNORE INTO countries (id, name, code, is_active) VALUES (1, 'India', 'IN', 1)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const dropFkIfExists = async (fkName: string) => {
      const rows = await queryRunner.query(
        `SELECT CONSTRAINT_NAME FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND CONSTRAINT_NAME = ?`,
        [fkName],
      );
      if (rows.length) {
        await queryRunner.query(`ALTER TABLE users DROP FOREIGN KEY ${fkName}`);
      }
    };

    await dropFkIfExists('FK_users_reporting_to');
    await dropFkIfExists('FK_users_state');
    await dropFkIfExists('FK_users_country');

    for (const col of ['reporting_to', 'state_id', 'country_id', 'mobile']) {
      const rows = await queryRunner.query(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = ?`,
        [col],
      );
      if (rows.length) {
        await queryRunner.query(`ALTER TABLE users DROP COLUMN ${col}`);
      }
    }

    await queryRunner.query(`DROP TABLE IF EXISTS states`);
    await queryRunner.query(`DROP TABLE IF EXISTS countries`);
  }
}
