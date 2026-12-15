import { MigrationInterface, QueryRunner } from 'typeorm';

type IndexSpec = {
  table: string;
  name: string;
  columns: string[];
};

const REPORTING_INDEXES: IndexSpec[] = [
  {
    table: 'applications',
    name: 'idx_rep_app_created_status',
    columns: ['created_at', 'status'],
  },
  {
    table: 'applications',
    name: 'idx_rep_app_creator_created',
    columns: ['created_by', 'created_at'],
  },
  {
    table: 'applications',
    name: 'idx_rep_app_assigned_status',
    columns: ['assigned_to', 'status'],
  },
  {
    table: 'applications',
    name: 'idx_rep_app_partner_created',
    columns: ['sent_to_partner_id', 'created_at'],
  },
  {
    table: 'applications',
    name: 'idx_rep_app_product_status',
    columns: ['product_id', 'status'],
  },
  {
    table: 'audit_logs',
    name: 'idx_rep_audit_creator_created',
    columns: ['created_by', 'created_at'],
  },
  {
    table: 'audit_logs',
    name: 'idx_rep_audit_action_created',
    columns: ['action', 'created_at'],
  },
  {
    table: 'lap_attendance',
    name: 'idx_rep_att_user_date',
    columns: ['user_id', 'date'],
  },
  {
    table: 'lap_attendance',
    name: 'idx_rep_att_date_status',
    columns: ['date', 'status'],
  },
  {
    table: 'documents',
    name: 'idx_rep_doc_app',
    columns: ['application_id'],
  },
  {
    table: 'documents',
    name: 'idx_rep_doc_uploader_created',
    columns: ['uploaded_by', 'created_at'],
  },
  {
    table: 'visits',
    name: 'idx_rep_visit_creator_created',
    columns: ['created_by', 'created_at'],
  },
  {
    table: 'lap_claims',
    name: 'idx_rep_claims_user_date_status',
    columns: ['user_id', 'expense_date', 'status'],
  },
  {
    table: 'lap_leaves',
    name: 'idx_rep_leaves_user_start_status',
    columns: ['user_id', 'start_date', 'status'],
  },
];

export class AddReportingPerformanceIndexes2020000000000
  implements MigrationInterface
{
  name = 'AddReportingPerformanceIndexes2020000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const spec of REPORTING_INDEXES) {
      const existing = await queryRunner.query(
        `SELECT INDEX_NAME
         FROM INFORMATION_SCHEMA.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = ?
           AND INDEX_NAME = ?
         LIMIT 1`,
        [spec.table, spec.name],
      );
      if (existing.length > 0) continue;

      const tableExists = await queryRunner.query(
        `SELECT TABLE_NAME
         FROM INFORMATION_SCHEMA.TABLES
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = ?
         LIMIT 1`,
        [spec.table],
      );
      if (!tableExists.length) continue;

      await queryRunner.query(
        `CREATE INDEX ${spec.name} ON ${spec.table} (${spec.columns.join(', ')})`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const spec of [...REPORTING_INDEXES].reverse()) {
      const existing = await queryRunner.query(
        `SELECT INDEX_NAME
         FROM INFORMATION_SCHEMA.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = ?
           AND INDEX_NAME = ?
         LIMIT 1`,
        [spec.table, spec.name],
      );
      if (!existing.length) continue;

      await queryRunner.query(`DROP INDEX ${spec.name} ON ${spec.table}`);
    }
  }
}
