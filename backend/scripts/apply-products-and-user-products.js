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

  await conn.query(`
    CREATE TABLE IF NOT EXISTS products (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(120) NOT NULL UNIQUE,
      code VARCHAR(30) NOT NULL,
      description VARCHAR(500) NULL,
      is_active TINYINT NOT NULL DEFAULT 1,
      created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
      updated_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      UNIQUE KEY UQ_products_code (code)
    )
  `);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS user_products (
      user_id BIGINT UNSIGNED NOT NULL,
      product_id BIGINT UNSIGNED NOT NULL,
      PRIMARY KEY (user_id, product_id),
      CONSTRAINT FK_user_products_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT FK_user_products_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    )
  `);

  const [cols] = await conn.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'applications' AND COLUMN_NAME = 'product_id'`,
  );
  if (!cols.length) {
    await conn.query(
      `ALTER TABLE applications ADD COLUMN product_id BIGINT UNSIGNED NULL AFTER pan_verified`,
    );
    await conn.query(
      `CREATE INDEX IDX_applications_product_id ON applications (product_id)`,
    );
    await conn.query(
      `ALTER TABLE applications ADD CONSTRAINT FK_applications_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL`,
    );
  }

  await conn.query(`
    INSERT IGNORE INTO products (name, code, description, is_active)
    VALUES
      ('Loan Against Property', 'LAP', 'Secured loan backed by residential, commercial, or industrial property.', 1),
      ('Unsecured Business Loan', 'UBL', 'Collateral-free business loan for working capital and expansion.', 1)
  `);

  // Assign default LAP & UBL to existing RM users who have no product mappings yet
  const [urCols] = await conn.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_roles'`,
  );
  const urNames = urCols.map((c) => c.COLUMN_NAME);
  const userCol = urNames.find((n) => n.toLowerCase().includes('user')) || 'usersId';
  const roleCol = urNames.find((n) => n.toLowerCase().includes('role')) || 'rolesId';

  await conn.query(`
    INSERT IGNORE INTO user_products (user_id, product_id)
    SELECT u.id, p.id
    FROM users u
    INNER JOIN user_roles ur ON ur.\`${userCol}\` = u.id
    INNER JOIN roles r ON r.id = ur.\`${roleCol}\` AND UPPER(r.code) = 'RM'
    CROSS JOIN products p
    WHERE p.code IN ('LAP', 'UBL')
      AND NOT EXISTS (
        SELECT 1 FROM user_products up WHERE up.user_id = u.id
      )
  `);

  console.log('Applied products, user_products, and applications.product_id migration.');
  await conn.end();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
