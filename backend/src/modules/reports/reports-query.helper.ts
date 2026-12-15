import type { SelectQueryBuilder } from 'typeorm';
import { Application } from '../applications/entities/application.entity';

export interface NormalizedReportQuery {
  fromDate: string | null;
  toDate: string | null;
  fromBound: string | null;
  toBound: string | null;
  hubId: number | null;
  spokeId: number | null;
  userId: number | null;
  productId: number | null;
  partnerId: number | null;
  statusFilter: string;
  lockStatus: string;
  search: string;
  page: number;
  limit: number;
  offset: number;
}

export type ScopedUser = {
  id: number;
  name: string;
  mobile: string;
  email: string | null;
  location: string | null;
  hubId: number | null;
  hubName: string;
  spokeId: number | null;
  spokeName: string;
  managerId: number | null;
  managerName: string;
  roles: string[];
  products: string[];
  isActive: boolean;
  isLoginLocked: boolean;
  lockedReason: string | null;
  lockedAt: Date | null;
  lockedAttendanceId: number | null;
};

export function normalizeReportQuery(query: Record<string, any> = {}): NormalizedReportQuery {
  const toPositiveInt = (val: unknown): number | null => {
    const n = Number(val);
    return Number.isInteger(n) && n > 0 ? n : null;
  };
  const cleanText = (val: unknown) => (typeof val === 'string' ? val.trim() : '');

  const fromDate = cleanText(query.fromDate) || null;
  const toDate = cleanText(query.toDate) || null;
  const pageRaw = Number.parseInt(String(query.page ?? '1'), 10);
  const limitRaw = Number.parseInt(String(query.limit ?? '25'), 10);
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 100) : 25;

  return {
    fromDate,
    toDate,
    fromBound: fromDate ? `${fromDate} 00:00:00.000000` : null,
    toBound: toDate ? `${toDate} 23:59:59.999999` : null,
    hubId: toPositiveInt(query.hubId),
    spokeId: toPositiveInt(query.spokeId),
    userId: toPositiveInt(query.userId),
    productId: toPositiveInt(query.productId),
    partnerId: toPositiveInt(query.partnerId),
    statusFilter: cleanText(query.statusFilter || query.status).toUpperCase() || 'ALL',
    lockStatus: cleanText(query.lockStatus).toUpperCase() || 'ALL',
    search: cleanText(query.search),
    page,
    limit,
    offset: (page - 1) * limit,
  };
}

export function applyApplicationScopeAndFilters(
  qb: SelectQueryBuilder<Application>,
  targetUserIds: number[],
  filters: NormalizedReportQuery,
  options: { applyStatusFilter?: boolean } = {},
) {
  qb.where(
    '(app.created_by IN (:...targetUserIds) OR app.assigned_to IN (:...targetUserIds))',
    { targetUserIds },
  );

  if (filters.fromBound) {
    qb.andWhere('app.created_at >= :fromBound', { fromBound: filters.fromBound });
  }
  if (filters.toBound) {
    qb.andWhere('app.created_at <= :toBound', { toBound: filters.toBound });
  }
  if (filters.productId) {
    qb.andWhere('app.product_id = :productId', { productId: filters.productId });
  }
  if (filters.partnerId) {
    qb.andWhere('app.sent_to_partner_id = :partnerId', {
      partnerId: filters.partnerId,
    });
  }
  if (filters.search) {
    qb.andWhere(
      `(
        app.application_number LIKE :search OR
        app.customer_name LIKE :search OR
        app.mobile LIKE :search OR
        app.pan LIKE :search OR
        product.name LIKE :search OR
        partner.name LIKE :search
      )`,
      { search: `%${filters.search}%` },
    );
  }

  if (options.applyStatusFilter && filters.statusFilter !== 'ALL') {
    const sf = filters.statusFilter;
    if (sf === 'RM_WORKING') {
      qb.andWhere("UPPER(app.status) IN ('DRAFT','LEAD_CREATED','IN_PROGRESS')");
    } else if (sf === 'BM_PENDING') {
      qb.andWhere("UPPER(app.status) IN ('BM_PENDING','SUBMITTED_TO_BM')");
    } else if (sf === 'ROUTED') {
      qb.andWhere(
        "(UPPER(app.status) = 'BM_APPROVED' OR app.sent_to_partner_id IS NOT NULL)",
      );
    } else if (sf === 'STALE') {
      qb.andWhere(
        "UPPER(app.status) IN ('DRAFT','LEAD_CREATED','IN_PROGRESS','BM_QUERY') AND app.updated_at < DATE_SUB(NOW(), INTERVAL 48 HOUR)",
      );
    } else {
      qb.andWhere('UPPER(app.status) = :sf', { sf });
    }
  }
}

export function buildPaginationMeta(page: number, limit: number, total: number) {
  return {
    page,
    limit,
    total,
    totalPages: total > 0 ? Math.ceil(total / limit) : 0,
  };
}

export function serializeCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows]
    .map((row) =>
      row
        .map((cell) => `"${String(cell ?? '').replaceAll('"', '""')}"`)
        .join(','),
    )
    .join('\n');
}

export function formatMinutesToHours(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${m}m`;
}
