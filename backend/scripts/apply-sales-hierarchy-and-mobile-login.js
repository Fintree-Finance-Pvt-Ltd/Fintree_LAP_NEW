const mysql = require('mysql2/promise');
const dotenv = require('dotenv');

dotenv.config();

(async () => {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE,
  });

  const hasColumn = async (column) => {
    const [rows] = await conn.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = ?`,
      [column],
    );
    return rows.length > 0;
  };

  await conn.query(`
    CREATE TABLE IF NOT EXISTS countries (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(120) NOT NULL UNIQUE,
      code VARCHAR(10) NOT NULL UNIQUE,
      is_active TINYINT NOT NULL DEFAULT 1,
      created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
      updated_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)
    )
  `);

  await conn.query(`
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

  if (!(await hasColumn('mobile'))) {
    await conn.query(`ALTER TABLE users ADD COLUMN mobile VARCHAR(20) NULL AFTER email`);
  }

  await conn.query(`
    UPDATE users
    SET mobile = CONCAT('900000', LPAD(id, 4, '0'))
    WHERE mobile IS NULL OR TRIM(mobile) = ''
  `);

  await conn.query(`ALTER TABLE users MODIFY COLUMN mobile VARCHAR(20) NOT NULL`);

  const [mobileIndexes] = await conn.query(
    `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'mobile' AND NON_UNIQUE = 0`,
  );
  if (!mobileIndexes.length) {
    await conn.query(`ALTER TABLE users ADD UNIQUE INDEX UQ_users_mobile (mobile)`);
  }

  await conn.query(`ALTER TABLE users MODIFY COLUMN email VARCHAR(180) NULL`);

  if (!(await hasColumn('location'))) {
    await conn.query(`ALTER TABLE users ADD COLUMN location VARCHAR(120) NULL AFTER password_hash`);
  } else {
    await conn.query(`ALTER TABLE users MODIFY COLUMN location VARCHAR(120) NULL`);
  }

  if (!(await hasColumn('country_id'))) {
    await conn.query(`ALTER TABLE users ADD COLUMN country_id BIGINT UNSIGNED NULL AFTER location`);
    await conn.query(`CREATE INDEX IDX_users_country_id ON users (country_id)`);
    await conn.query(`ALTER TABLE users ADD CONSTRAINT FK_users_country FOREIGN KEY (country_id) REFERENCES countries(id) ON DELETE SET NULL`);
  }

  if (!(await hasColumn('state_id'))) {
    await conn.query(`ALTER TABLE users ADD COLUMN state_id BIGINT UNSIGNED NULL AFTER country_id`);
    await conn.query(`CREATE INDEX IDX_users_state_id ON users (state_id)`);
    await conn.query(`ALTER TABLE users ADD CONSTRAINT FK_users_state FOREIGN KEY (state_id) REFERENCES states(id) ON DELETE SET NULL`);
  }

  if (!(await hasColumn('reporting_to'))) {
    await conn.query(`ALTER TABLE users ADD COLUMN reporting_to BIGINT UNSIGNED NULL AFTER state_id`);
    await conn.query(`CREATE INDEX IDX_users_reporting_to ON users (reporting_to)`);
    await conn.query(`ALTER TABLE users ADD CONSTRAINT FK_users_reporting_to FOREIGN KEY (reporting_to) REFERENCES users(id) ON DELETE SET NULL`);
  }

  await conn.query(`
    INSERT IGNORE INTO roles (code, name)
    VALUES
      ('STATE_HEAD', 'STATE HEAD'),
      ('CLUSTER_MANAGER', 'CLUSTER MANAGER')
  `);

  await conn.query(`INSERT IGNORE INTO countries (id, name, code, is_active) VALUES (1, 'India', 'IN', 1)`);
  await conn.query(`
    INSERT IGNORE INTO states (country_id, name, code, is_active)
    VALUES
      (1, 'Maharashtra', 'MH', 1),
      (1, 'Delhi', 'DL', 1),
      (1, 'Uttar Pradesh', 'UP', 1),
      (1, 'Karnataka', 'KA', 1),
      (1, 'Gujarat', 'GJ', 1)
  `);

  console.log('Sales hierarchy and mobile login migration applied successfully.');
  await conn.end();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
