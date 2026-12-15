import { DataSource } from 'typeorm';

export async function seedHierarchy(dataSource: DataSource) {
  await dataSource.query(`
    INSERT IGNORE INTO countries (id, name, code, is_active)
    VALUES (1, 'India', 'IN', 1)
  `);

  await dataSource.query(`
    INSERT IGNORE INTO states (country_id, name, code, is_active)
    VALUES
      (1, 'Maharashtra', 'MH', 1),
      (1, 'Delhi', 'DL', 1),
      (1, 'Uttar Pradesh', 'UP', 1),
      (1, 'Karnataka', 'KA', 1),
      (1, 'Gujarat', 'GJ', 1)
  `);
}
