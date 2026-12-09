import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { RoleCode } from '../../common/enums/role.enum';
import { HierarchyService } from '../hierarchy/hierarchy.service';
import { AuditLog } from './entities/audit-log.entity';

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditLogs: Repository<AuditLog>,
    private readonly hierarchyService: HierarchyService,
    private readonly dataSource: DataSource,
  ) {}

  async listLogs(
    actor: { id: number; roles?: string[] },
    options?: { action?: string; limit?: number; page?: number },
  ) {
    const page = Math.max(1, Number(options?.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(options?.limit) || 50));
    const offset = (page - 1) * limit;

    const roles = (actor?.roles ?? []).map((r) => String(r).toUpperCase());
    const isAdmin = roles.includes(RoleCode.ADMIN);

    const conditions: string[] = ['1 = 1'];
    const params: any[] = [];

    if (!isAdmin) {
      const teamIds = await this.hierarchyService.getSubordinateIds(
        Number(actor.id),
        true,
      );
      const ph = teamIds.map(() => '?').join(', ');
      conditions.push(`(al.created_by IN (${ph}) OR al.entity_id IN (${ph}))`);
      params.push(...teamIds, ...teamIds);
    }

    if (options?.action && options.action !== 'ALL') {
      conditions.push('al.action = ?');
      params.push(options.action.trim().toUpperCase());
    }

    const whereSql = conditions.join(' AND ');

    const rows: Array<Record<string, any>> = await this.dataSource.query(
      `
      SELECT
        al.id,
        al.action,
        al.entity_name AS entityName,
        al.entity_id AS entityId,
        al.snapshot,
        al.created_by AS createdBy,
        al.created_at AS createdAt,
        u.name AS actorName,
        u.mobile AS actorMobile
      FROM audit_logs al
      LEFT JOIN users u ON u.id = al.created_by
      WHERE ${whereSql}
      ORDER BY al.id DESC
      LIMIT ? OFFSET ?
      `,
      [...params, limit, offset],
    );

    const countRows: Array<{ total: number | string }> = await this.dataSource.query(
      `SELECT COUNT(*) AS total FROM audit_logs al WHERE ${whereSql}`,
      params,
    );

    const total = Number(countRows[0]?.total ?? 0);

    return {
      data: rows.map((row) => ({
        id: Number(row.id),
        action: row.action,
        entityName: row.entityName,
        entityId: row.entityId ? Number(row.entityId) : null,
        snapshot:
          typeof row.snapshot === 'string'
            ? (() => {
                try {
                  return JSON.parse(row.snapshot);
                } catch {
                  return row.snapshot;
                }
              })()
            : row.snapshot ?? null,
        createdBy: row.createdBy ? Number(row.createdBy) : null,
        actorName: row.actorName ?? null,
        actorMobile: row.actorMobile ?? null,
        createdAt: row.createdAt,
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }
}
