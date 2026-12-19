import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { RoleCode } from '../../common/enums/role.enum';
import { Application } from '../applications/entities/application.entity';
import type { Actor } from '../applications/applications.service';
import { LapAttendance } from '../attendance/entities/lap-attendance.entity';
import { UserUnlockRequest } from '../attendance/entities/user-unlock-request.entity';
import { AuditLog } from '../audit/entities/audit-log.entity';
import { LapClaim } from '../claims/entities/lap-claim.entity';
import { Document } from '../documents/entities/document.entity';
import { HierarchyService } from '../hierarchy/hierarchy.service';
import { LapLeave } from '../leaves/entities/lap-leave.entity';
import { Partner } from '../partners/entities/partner.entity';
import { Product } from '../products/entities/product.entity';
import { User } from '../users/entities/user.entity';
import { Visit } from '../visits/entities/visit.entity';
import { UserMonthlyTarget } from './entities/user-monthly-target.entity';
import {
  computeRmScorecardMetrics,
  parseMonthWindow,
} from './scorecard.helper';
import {
  applyApplicationScopeAndFilters,
  buildPaginationMeta,
  formatMinutesToHours,
  NormalizedReportQuery,
  normalizeReportQuery,
  ScopedUser,
  serializeCsv,
} from './reports-query.helper';

type HubRow = { id: number; name: string };
type SpokeRow = { id: number; name: string; hubId: number; hubName: string };

@Injectable()
export class ReportsService {
  constructor(
    @InjectRepository(Application)
    private readonly applicationsRepo: Repository<Application>,
    @InjectRepository(User)
    private readonly usersRepo: Repository<User>,
    @InjectRepository(LapAttendance)
    private readonly attendanceRepo: Repository<LapAttendance>,
    @InjectRepository(UserUnlockRequest)
    private readonly unlockRepo: Repository<UserUnlockRequest>,
    @InjectRepository(Visit)
    private readonly visitsRepo: Repository<Visit>,
    @InjectRepository(Document)
    private readonly documentsRepo: Repository<Document>,
    @InjectRepository(AuditLog)
    private readonly auditRepo: Repository<AuditLog>,
    @InjectRepository(Product)
    private readonly productsRepo: Repository<Product>,
    @InjectRepository(Partner)
    private readonly partnersRepo: Repository<Partner>,
    @InjectRepository(LapClaim)
    private readonly claimsRepo: Repository<LapClaim>,
    @InjectRepository(LapLeave)
    private readonly leavesRepo: Repository<LapLeave>,
    @InjectRepository(UserMonthlyTarget)
    private readonly targetsRepo: Repository<UserMonthlyTarget>,
    private readonly hierarchyService: HierarchyService,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Lightweight summary + filter options endpoint (fast SQL counts only).
   */
  async getSummaryReport(query: Record<string, any> = {}, actor?: Actor) {
    const filters = normalizeReportQuery(query);
    const { hubs, spokes, scopedUsers, filteredUsers, targetUserIds } =
      await this.resolveScopeContext(filters, actor);

    const [allProducts, allPartners] = await Promise.all([
      this.productsRepo.find({ order: { name: 'ASC' } }),
      this.partnersRepo.find({ order: { name: 'ASC' } }),
    ]);

    if (!targetUserIds.length) {
      return {
        success: true,
        data: {
          filterOptions: { hubs, spokes, users: [], products: [], partners: [] },
          summary: this.emptySummary(),
        },
      };
    }

    const todayStr = new Date().toISOString().slice(0, 10);

    const appSummaryQb = this.applicationsRepo
      .createQueryBuilder('app')
      .leftJoin('app.product', 'product')
      .leftJoin('app.sentToPartner', 'partner')
      .select('COUNT(app.id)', 'totalCases')
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) <> 'DRAFT' THEN 1 ELSE 0 END)",
        'loginsCases',
      )
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) IN ('DRAFT','LEAD_CREATED','IN_PROGRESS') THEN 1 ELSE 0 END)",
        'rmWorkingCases',
      )
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) IN ('BM_PENDING','SUBMITTED_TO_BM') THEN 1 ELSE 0 END)",
        'submittedToBmCases',
      )
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) = 'BM_QUERY' THEN 1 ELSE 0 END)",
        'bmQueryCases',
      )
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) = 'BM_APPROVED' OR app.sent_to_partner_id IS NOT NULL THEN 1 ELSE 0 END)",
        'sentToPartnerCases',
      )
      .addSelect(
        "COALESCE(SUM(CASE WHEN UPPER(app.status) = 'BM_APPROVED' OR app.sent_to_partner_id IS NOT NULL THEN app.requested_amount ELSE 0 END), 0)",
        'sentToPartnerAmount',
      )
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) = 'BM_REJECTED' THEN 1 ELSE 0 END)",
        'rejectedCases',
      )
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) IN ('DRAFT','LEAD_CREATED','IN_PROGRESS','BM_QUERY') AND app.updated_at < DATE_SUB(NOW(), INTERVAL 48 HOUR) THEN 1 ELSE 0 END)",
        'staleCases',
      );
    applyApplicationScopeAndFilters(appSummaryQb, targetUserIds, filters);

    const attQb = this.attendanceRepo
      .createQueryBuilder('att')
      .select('COUNT(att.id)', 'totalSessions')
      .addSelect(
        "SUM(CASE WHEN att.date = :todayStr AND UPPER(att.status) = 'IN_PROGRESS' THEN 1 ELSE 0 END)",
        'activeOnlineToday',
      )
      .addSelect(
        "SUM(CASE WHEN UPPER(att.status) = 'AUTO_END_WORK' THEN 1 ELSE 0 END)",
        'autoEndedSessions',
      )
      .where('att.userId IN (:...targetUserIds)', { targetUserIds, todayStr });
    if (filters.fromDate) attQb.andWhere('att.date >= :fromDate', { fromDate: filters.fromDate });
    if (filters.toDate) attQb.andWhere('att.date <= :toDate', { toDate: filters.toDate });

    const unlockQb = this.unlockRepo
      .createQueryBuilder('req')
      .select("SUM(CASE WHEN req.status = 'PENDING' THEN 1 ELSE 0 END)", 'pendingUnlocks')
      .addSelect("SUM(CASE WHEN req.status = 'APPROVED' THEN 1 ELSE 0 END)", 'approvedUnlocks')
      .addSelect("SUM(CASE WHEN req.status = 'REJECTED' THEN 1 ELSE 0 END)", 'rejectedUnlocks')
      .where('req.userId IN (:...targetUserIds)', { targetUserIds });
    if (filters.fromBound && filters.toBound) {
      unlockQb.andWhere(
        "(req.status = 'PENDING' OR (req.created_at >= :fromBound AND req.created_at <= :toBound))",
        { fromBound: filters.fromBound, toBound: filters.toBound },
      );
    }

    const claimsQb = this.claimsRepo
      .createQueryBuilder('c')
      .select("SUM(CASE WHEN c.status = 'PENDING' THEN 1 ELSE 0 END)", 'pendingClaimsCount')
      .addSelect('COALESCE(SUM(c.amount), 0)', 'totalClaimAmount')
      .where('c.userId IN (:...targetUserIds)', { targetUserIds });
    if (filters.fromDate) claimsQb.andWhere('c.expenseDate >= :fromDate', { fromDate: filters.fromDate });
    if (filters.toDate) claimsQb.andWhere('c.expenseDate <= :toDate', { toDate: filters.toDate });

    const [appRaw, attRaw, unlockRaw, claimRaw] = await Promise.all([
      appSummaryQb.getRawOne(),
      attQb.getRawOne(),
      unlockQb.getRawOne(),
      claimsQb.getRawOne(),
    ]);

    const submittedToBmCases = Number(appRaw?.submittedToBmCases) || 0;
    const bmQueryCases = Number(appRaw?.bmQueryCases) || 0;
    const sentToPartnerCases = Number(appRaw?.sentToPartnerCases) || 0;
    const rejectedCases = Number(appRaw?.rejectedCases) || 0;
    const decidedTotal =
      submittedToBmCases + bmQueryCases + sentToPartnerCases + rejectedCases;

    return {
      success: true,
      data: {
        filterOptions: {
          hubs,
          spokes,
          users: scopedUsers.map((u) => ({
            id: u.id,
            name: u.name,
            roles: u.roles,
            location: u.location,
            hubId: u.hubId,
            spokeId: u.spokeId,
          })),
          products: allProducts.map((p) => ({
            id: Number(p.id),
            name: p.name,
            code: p.code,
            isActive: Boolean(p.isActive),
          })),
          partners: allPartners.map((p) => ({
            id: Number(p.id),
            name: p.name,
            code: p.code,
            status: p.status,
          })),
        },
        summary: {
          totalCases: Number(appRaw?.totalCases) || 0,
          loginsCases: Number(appRaw?.loginsCases) || 0,
          rmWorkingCases: Number(appRaw?.rmWorkingCases) || 0,
          submittedToBmCases,
          bmQueryCases,
          sentToPartnerCases,
          sentToPartnerAmount: Number(appRaw?.sentToPartnerAmount) || 0,
          rejectedCases,
          staleCases: Number(appRaw?.staleCases) || 0,
          conversionRatePct:
            decidedTotal > 0
              ? Math.round((sentToPartnerCases / decidedTotal) * 100)
              : 0,
          totalSessions: Number(attRaw?.totalSessions) || 0,
          activeOnlineToday: Number(attRaw?.activeOnlineToday) || 0,
          autoEndedSessions: Number(attRaw?.autoEndedSessions) || 0,
          currentlyLockedUsers: filteredUsers.filter((u) => u.isLoginLocked).length,
          pendingUnlockRequests: Number(unlockRaw?.pendingUnlocks) || 0,
          approvedUnlockRequests: Number(unlockRaw?.approvedUnlocks) || 0,
          rejectedUnlockRequests: Number(unlockRaw?.rejectedUnlocks) || 0,
          pendingClaimsCount: Number(claimRaw?.pendingClaimsCount) || 0,
          totalClaimAmount: Number(claimRaw?.totalClaimAmount) || 0,
        },
      },
    };
  }

  /**
   * Tab 1: RM Cases & Logins (SQL GROUP BY RM summary + paginated Case Ledger).
   */
  async getCasesReport(query: Record<string, any> = {}, actor?: Actor) {
    const filters = normalizeReportQuery(query);
    const { filteredUsers, targetUserIds } = await this.resolveScopeContext(
      filters,
      actor,
    );

    if (!targetUserIds.length) {
      return {
        success: true,
        data: {
          rmCasesReport: [],
          caseLedger: [],
          pagination: buildPaginationMeta(filters.page, filters.limit, 0),
        },
      };
    }

    const userMap = new Map(filteredUsers.map((u) => [u.id, u]));

    const rmAggQb = this.applicationsRepo
      .createQueryBuilder('app')
      .leftJoin('app.product', 'product')
      .leftJoin('app.sentToPartner', 'partner')
      .select('COALESCE(app.created_by, app.assigned_to)', 'ownerId')
      .addSelect('COUNT(app.id)', 'leadsCreated')
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) <> 'DRAFT' THEN 1 ELSE 0 END)",
        'loginsCount',
      )
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) IN ('DRAFT','LEAD_CREATED','IN_PROGRESS') THEN 1 ELSE 0 END)",
        'rmWorking',
      )
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) IN ('BM_PENDING','SUBMITTED_TO_BM') THEN 1 ELSE 0 END)",
        'submittedToBm',
      )
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) = 'BM_QUERY' THEN 1 ELSE 0 END)",
        'bmQuery',
      )
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) = 'BM_APPROVED' OR app.sent_to_partner_id IS NOT NULL THEN 1 ELSE 0 END)",
        'sentToPartner',
      )
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) = 'BM_REJECTED' THEN 1 ELSE 0 END)",
        'rejected',
      )
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) IN ('DRAFT','LEAD_CREATED','IN_PROGRESS','BM_QUERY') AND app.updated_at < DATE_SUB(NOW(), INTERVAL 48 HOUR) THEN 1 ELSE 0 END)",
        'staleOver48h',
      )
      .addSelect('COALESCE(SUM(app.requested_amount), 0)', 'requestedVolume')
      .addSelect(
        "COALESCE(SUM(CASE WHEN UPPER(app.status) = 'BM_APPROVED' OR app.sent_to_partner_id IS NOT NULL THEN app.requested_amount ELSE 0 END), 0)",
        'approvedVolume',
      )
      .addSelect('MAX(app.created_at)', 'lastLeadAt')
      .groupBy('COALESCE(app.created_by, app.assigned_to)');
    applyApplicationScopeAndFilters(rmAggQb, targetUserIds, filters);

    const ledgerCountQb = this.applicationsRepo
      .createQueryBuilder('app')
      .leftJoin('app.product', 'product')
      .leftJoin('app.sentToPartner', 'partner');
    applyApplicationScopeAndFilters(ledgerCountQb, targetUserIds, filters, {
      applyStatusFilter: true,
    });

    const ledgerRowsQb = this.applicationsRepo
      .createQueryBuilder('app')
      .leftJoin('app.product', 'product')
      .leftJoin('app.sentToPartner', 'partner')
      .leftJoin('app.customerProfile', 'profile')
      .select([
        'app.id AS id',
        'app.application_number AS leadId',
        'app.customer_name AS applicant',
        'app.mobile AS mobile',
        'app.pan AS pan',
        'app.requested_amount AS amount',
        'app.stage AS stage',
        'app.status AS status',
        'app.created_by AS createdBy',
        'app.assigned_to AS assignedTo',
        'product.name AS productName',
        'product.code AS productCode',
        'app.sent_to_partner_id AS partnerId',
        'partner.name AS partnerName',
        'app.bm_remarks AS bmRemarks',
        'app.bm_decided_at AS bmDecidedAt',
        'app.created_at AS createdAt',
        'app.updated_at AS updatedAt',
        "COALESCE(profile.property_city, profile.current_city, 'Not Available') AS city",
      ])
      .orderBy('app.id', 'DESC')
      .offset(filters.offset)
      .limit(filters.limit);
    applyApplicationScopeAndFilters(ledgerRowsQb, targetUserIds, filters, {
      applyStatusFilter: true,
    });

    const [rmRawRows, totalCount, ledgerRawRows] = await Promise.all([
      rmAggQb.getRawMany(),
      ledgerCountQb.getCount(),
      ledgerRowsQb.getRawMany(),
    ]);

    const rmMap = new Map(rmRawRows.map((r) => [Number(r.ownerId), r]));
    const rmCasesReport = filteredUsers
      .map((u) => {
        const agg = rmMap.get(u.id);
        const leadsCreated = Number(agg?.leadsCreated) || 0;
        if (leadsCreated === 0 && !u.roles.includes('RM')) return null;

        const submittedToBm = Number(agg?.submittedToBm) || 0;
        const bmQuery = Number(agg?.bmQuery) || 0;
        const sentToPartner = Number(agg?.sentToPartner) || 0;
        const rejected = Number(agg?.rejected) || 0;
        const decidedBase = submittedToBm + bmQuery + sentToPartner + rejected;

        return {
          userId: u.id,
          name: u.name,
          mobile: u.mobile,
          roles: u.roles,
          hubName: u.hubName,
          spokeName: u.spokeName,
          managerName: u.managerName,
          isLoginLocked: u.isLoginLocked,
          leadsCreated,
          loginsCount: Number(agg?.loginsCount) || 0,
          rmWorking: Number(agg?.rmWorking) || 0,
          submittedToBm,
          bmQuery,
          sentToPartner,
          rejected,
          staleOver48h: Number(agg?.staleOver48h) || 0,
          requestedVolume: Number(agg?.requestedVolume) || 0,
          approvedVolume: Number(agg?.approvedVolume) || 0,
          conversionRatePct:
            decidedBase > 0 ? Math.round((sentToPartner / decidedBase) * 100) : 0,
          lastLeadAt: agg?.lastLeadAt || null,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort(
        (a, b) =>
          b.leadsCreated - a.leadsCreated || a.name.localeCompare(b.name),
      );

    const caseLedger = await this.hydrateCaseReadiness(ledgerRawRows, userMap);

    return {
      success: true,
      data: {
        rmCasesReport,
        caseLedger,
        pagination: buildPaginationMeta(filters.page, filters.limit, totalCount),
      },
    };
  }

  /**
   * Tab 2: User Work & Portal Activity (Paginated by user slice before running SQL stats).
   */
  async getUserWorkReport(query: Record<string, any> = {}, actor?: Actor) {
    const filters = normalizeReportQuery(query);
    const { filteredUsers } = await this.resolveScopeContext(filters, actor);

    const searchLower = filters.search.toLowerCase();
    const matchedUsers = searchLower
      ? filteredUsers.filter(
          (u) =>
            u.name.toLowerCase().includes(searchLower) ||
            u.mobile.toLowerCase().includes(searchLower) ||
            u.hubName.toLowerCase().includes(searchLower) ||
            u.spokeName.toLowerCase().includes(searchLower),
        )
      : filteredUsers;

    const total = matchedUsers.length;
    const pagedUsers = matchedUsers.slice(
      filters.offset,
      filters.offset + filters.limit,
    );
    const pageUserIds = pagedUsers.map((u) => u.id);

    if (!pageUserIds.length) {
      return {
        success: true,
        data: {
          userWorkReport: [],
          pagination: buildPaginationMeta(filters.page, filters.limit, total),
        },
      };
    }

    const todayStr = new Date().toISOString().slice(0, 10);

    const attQb = this.attendanceRepo
      .createQueryBuilder('att')
      .select('att.userId', 'userId')
      .addSelect('COUNT(DISTINCT att.date)', 'attendanceDays')
      .addSelect('COUNT(att.id)', 'totalSessions')
      .addSelect(
        "SUM(CASE WHEN att.date = :todayStr AND UPPER(att.status) = 'IN_PROGRESS' THEN 1 ELSE 0 END)",
        'liveTodayCount',
      )
      .addSelect(
        "SUM(CASE WHEN UPPER(att.status) = 'AUTO_END_WORK' THEN 1 ELSE 0 END)",
        'autoEndedCount',
      )
      .addSelect(
        'COALESCE(SUM(COALESCE(att.totalMinutes, TIMESTAMPDIFF(MINUTE, att.start_time, COALESCE(att.end_time, NOW())))), 0)',
        'totalMinutes',
      )
      .addSelect('COALESCE(SUM(att.totalDistanceKm), 0)', 'totalDistanceKm')
      .addSelect('MAX(att.startTime)', 'lastPunchInAt')
      .where('att.userId IN (:...pageUserIds)', { pageUserIds, todayStr })
      .groupBy('att.userId');
    if (filters.fromDate) attQb.andWhere('att.date >= :fromDate', { fromDate: filters.fromDate });
    if (filters.toDate) attQb.andWhere('att.date <= :toDate', { toDate: filters.toDate });

    const visitQb = this.visitsRepo
      .createQueryBuilder('v')
      .select('v.createdBy', 'userId')
      .addSelect(
        "SUM(CASE WHEN UPPER(COALESCE(v.visitStatus, '')) = 'COMPLETED' THEN 1 ELSE 0 END)",
        'completedVisitsCount',
      )
      .where('v.createdBy IN (:...pageUserIds)', { pageUserIds })
      .groupBy('v.createdBy');

    const docQb = this.documentsRepo
      .createQueryBuilder('d')
      .select('COALESCE(d.uploadedBy, d.createdBy)', 'userId')
      .addSelect('COUNT(d.id)', 'docsCount')
      .where('COALESCE(d.uploaded_by, d.created_by) IN (:...pageUserIds)', {
        pageUserIds,
      })
      .groupBy('COALESCE(d.uploaded_by, d.created_by)');

    const auditQb = this.auditRepo
      .createQueryBuilder('a')
      .select('a.createdBy', 'userId')
      .addSelect('COUNT(a.id)', 'actionsCount')
      .addSelect('MAX(a.createdAt)', 'lastActionAt')
      .where('a.createdBy IN (:...pageUserIds)', { pageUserIds })
      .groupBy('a.createdBy');

    const leadQb = this.applicationsRepo
      .createQueryBuilder('app')
      .select('app.createdBy', 'userId')
      .addSelect('COUNT(app.id)', 'leadsCount')
      .where('app.createdBy IN (:...pageUserIds)', { pageUserIds })
      .groupBy('app.createdBy');

    if (filters.fromBound) {
      visitQb.andWhere('v.created_at >= :fromBound', { fromBound: filters.fromBound });
      docQb.andWhere('d.created_at >= :fromBound', { fromBound: filters.fromBound });
      auditQb.andWhere('a.created_at >= :fromBound', { fromBound: filters.fromBound });
      leadQb.andWhere('app.created_at >= :fromBound', { fromBound: filters.fromBound });
    }
    if (filters.toBound) {
      visitQb.andWhere('v.created_at <= :toBound', { toBound: filters.toBound });
      docQb.andWhere('d.created_at <= :toBound', { toBound: filters.toBound });
      auditQb.andWhere('a.created_at <= :toBound', { toBound: filters.toBound });
      leadQb.andWhere('app.created_at <= :toBound', { toBound: filters.toBound });
    }

    const [attRows, visitRows, docRows, auditRows, leadRows] = await Promise.all([
      attQb.getRawMany(),
      visitQb.getRawMany(),
      docQb.getRawMany(),
      auditQb.getRawMany(),
      leadQb.getRawMany(),
    ]);

    const attMap = new Map(attRows.map((r) => [Number(r.userId), r]));
    const visitMap = new Map(visitRows.map((r) => [Number(r.userId), r]));
    const docMap = new Map(docRows.map((r) => [Number(r.userId), r]));
    const auditMap = new Map(auditRows.map((r) => [Number(r.userId), r]));
    const leadMap = new Map(leadRows.map((r) => [Number(r.userId), r]));

    const userWorkReport = pagedUsers.map((u) => {
      const att = attMap.get(u.id);
      const vis = visitMap.get(u.id);
      const doc = docMap.get(u.id);
      const aud = auditMap.get(u.id);
      const lead = leadMap.get(u.id);
      const totalMinutes = Math.max(0, Number(att?.totalMinutes) || 0);

      return {
        userId: u.id,
        name: u.name,
        mobile: u.mobile,
        roles: u.roles,
        hubName: u.hubName,
        spokeName: u.spokeName,
        managerName: u.managerName,
        isActive: u.isActive,
        isLoginLocked: u.isLoginLocked,
        attendanceDays: Number(att?.attendanceDays) || 0,
        totalSessions: Number(att?.totalSessions) || 0,
        liveNow: Number(att?.liveTodayCount) > 0,
        autoEndedCount: Number(att?.autoEndedCount) || 0,
        totalWorkMinutes: totalMinutes,
        totalWorkHoursDisplay: formatMinutesToHours(totalMinutes),
        totalDistanceKm: Number((Number(att?.totalDistanceKm) || 0).toFixed(2)),
        leadsCreated: Number(lead?.leadsCount) || 0,
        visitsLogged: Number(vis?.completedVisitsCount) || 0,
        documentsUploaded: Number(doc?.docsCount) || 0,
        portalActionsCount: Number(aud?.actionsCount) || 0,
        lastPortalActivityAt: aud?.lastActionAt || att?.lastPunchInAt || null,
      };
    });

    return {
      success: true,
      data: {
        userWorkReport,
        pagination: buildPaginationMeta(filters.page, filters.limit, total),
      },
    };
  }

  /**
   * Tab 3: Account Locks & Unlock Requests (SQL paginated unlock history).
   */
  async getLocksReport(query: Record<string, any> = {}, actor?: Actor) {
    const filters = normalizeReportQuery(query);
    const { scopedUsers, filteredUsers, targetUserIds } =
      await this.resolveScopeContext(filters, actor);

    if (!targetUserIds.length) {
      return {
        success: true,
        data: {
          currentlyLockedUsers: [],
          unlockRequests: [],
          totalLockEventsCount: 0,
          pagination: buildPaginationMeta(filters.page, filters.limit, 0),
        },
      };
    }

    const allUserMap = new Map(scopedUsers.map((u) => [u.id, u]));
    const lockedUsers = filteredUsers.filter((u) => u.isLoginLocked);
    const lockedUserIds = lockedUsers.map((u) => u.id);

    const pendingRequestsForLocked = lockedUserIds.length
      ? await this.unlockRepo
          .createQueryBuilder('req')
          .leftJoinAndSelect('req.approver', 'approver')
          .where('req.userId IN (:...lockedUserIds)', { lockedUserIds })
          .andWhere("req.status = 'PENDING'")
          .orderBy('req.createdAt', 'DESC')
          .getMany()
      : [];

    const pendingMap = new Map<number, UserUnlockRequest>();
    for (const r of pendingRequestsForLocked) {
      if (!pendingMap.has(Number(r.userId))) pendingMap.set(Number(r.userId), r);
    }

    const reqQb = this.unlockRepo
      .createQueryBuilder('req')
      .leftJoinAndSelect('req.user', 'user')
      .leftJoinAndSelect('req.approver', 'approver')
      .leftJoinAndSelect('req.approvedByUser', 'approvedByUser')
      .where('req.userId IN (:...targetUserIds)', { targetUserIds })
      .orderBy('req.createdAt', 'DESC');

    if (filters.lockStatus !== 'ALL') {
      reqQb.andWhere('req.status = :lockStatus', {
        lockStatus: filters.lockStatus,
      });
    }
    if (filters.fromBound && filters.toBound) {
      reqQb.andWhere(
        "(req.status = 'PENDING' OR (req.created_at >= :fromBound AND req.created_at <= :toBound))",
        { fromBound: filters.fromBound, toBound: filters.toBound },
      );
    }
    if (filters.search) {
      reqQb.andWhere(
        '(user.name LIKE :search OR req.missed_date LIKE :search OR approver.name LIKE :search)',
        { search: `%${filters.search}%` },
      );
    }

    const lockCountQb = this.auditRepo
      .createQueryBuilder('a')
      .select('COUNT(a.id)', 'cnt')
      .where("a.action = 'ACCOUNT_LOCKED_MISSED_PUNCH_OUT'")
      .andWhere('a.entityId IN (:...targetUserIds)', { targetUserIds });
    if (filters.fromBound) {
      lockCountQb.andWhere('a.created_at >= :fromBound', {
        fromBound: filters.fromBound,
      });
    }
    if (filters.toBound) {
      lockCountQb.andWhere('a.created_at <= :toBound', {
        toBound: filters.toBound,
      });
    }

    const [[pagedRequests, totalRequests], lockAuditRaw] = await Promise.all([
      reqQb.skip(filters.offset).take(filters.limit).getManyAndCount(),
      lockCountQb.getRawOne(),
    ]);

    const currentlyLockedUsers = lockedUsers.map((u) => {
      const pending = pendingMap.get(u.id);
      return {
        userId: u.id,
        name: u.name,
        mobile: u.mobile,
        hubName: u.hubName,
        spokeName: u.spokeName,
        managerName: u.managerName,
        lockedReason: u.lockedReason || 'Missed punch-out (End Work)',
        lockedAt: u.lockedAt,
        unlockRequestStatus: pending ? 'PENDING' : 'NOT_REQUESTED',
        pendingApproverName: pending?.approver?.name || u.managerName,
      };
    });

    const unlockRequests = pagedRequests.map((r) => {
      const scopedU = allUserMap.get(Number(r.userId));
      return {
        id: Number(r.id),
        userId: Number(r.userId),
        userName: r.user?.name || scopedU?.name || 'Unknown User',
        userMobile: r.user?.mobile || scopedU?.mobile || '—',
        hubName: scopedU?.hubName || 'Not Assigned',
        spokeName: scopedU?.spokeName || 'Not Assigned',
        missedDate: r.missedDate,
        status: r.status,
        requestReason: r.requestReason || '—',
        approverName: r.approver?.name || scopedU?.managerName || '—',
        approvedByName: r.approvedByUser?.name || null,
        approvedAt: r.approvedAt || null,
        approvalRemarks: r.approvalRemarks || null,
        createdAt: r.createdAt,
      };
    });

    return {
      success: true,
      data: {
        currentlyLockedUsers,
        unlockRequests,
        totalLockEventsCount: Math.max(
          Number(lockAuditRaw?.cnt) || 0,
          currentlyLockedUsers.length,
        ),
        pagination: buildPaginationMeta(filters.page, filters.limit, totalRequests),
      },
    };
  }

  /**
   * Tab 4: BM & Partner Routing MIS (SQL GROUP BY Partner & Product + Paginated Remarks Log).
   */
  async getBmPartnerReport(query: Record<string, any> = {}, actor?: Actor) {
    const filters = normalizeReportQuery(query);
    const { filteredUsers, targetUserIds } = await this.resolveScopeContext(
      filters,
      actor,
    );

    if (!targetUserIds.length) {
      return {
        success: true,
        data: {
          partnerDispatchReport: [],
          productBreakdown: [],
          bmRemarksReport: [],
          pagination: buildPaginationMeta(filters.page, filters.limit, 0),
        },
      };
    }

    const userMap = new Map(filteredUsers.map((u) => [u.id, u]));

    const partnerQb = this.applicationsRepo
      .createQueryBuilder('app')
      .leftJoin('app.product', 'product')
      .leftJoin('app.sentToPartner', 'partner')
      .select('app.sent_to_partner_id', 'partnerId')
      .addSelect(
        "COALESCE(partner.name, 'BM Approved (Partner Pending)')",
        'partnerName',
      )
      .addSelect("COALESCE(partner.code, '—')", 'partnerCode')
      .addSelect('COUNT(app.id)', 'casesRouted')
      .addSelect('COALESCE(SUM(app.requested_amount), 0)', 'totalVolume')
      .addSelect(
        'MAX(COALESCE(app.sent_to_partner_at, app.bm_decided_at))',
        'lastRoutedAt',
      )
      .groupBy('app.sent_to_partner_id')
      .addGroupBy('partner.name')
      .addGroupBy('partner.code')
      .orderBy('COUNT(app.id)', 'DESC');
    applyApplicationScopeAndFilters(partnerQb, targetUserIds, filters);
    partnerQb.andWhere(
      "(UPPER(app.status) = 'BM_APPROVED' OR app.sent_to_partner_id IS NOT NULL)",
    );

    const productQb = this.applicationsRepo
      .createQueryBuilder('app')
      .leftJoin('app.product', 'product')
      .leftJoin('app.sentToPartner', 'partner')
      .select('app.product_id', 'productId')
      .addSelect("COALESCE(product.name, 'Unassigned')", 'productName')
      .addSelect("COALESCE(product.code, '—')", 'productCode')
      .addSelect('COUNT(app.id)', 'totalLeads')
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) IN ('BM_PENDING','SUBMITTED_TO_BM') THEN 1 ELSE 0 END)",
        'bmPending',
      )
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) = 'BM_QUERY' THEN 1 ELSE 0 END)",
        'bmQuery',
      )
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) = 'BM_APPROVED' OR app.sent_to_partner_id IS NOT NULL THEN 1 ELSE 0 END)",
        'sentToPartner',
      )
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) = 'BM_REJECTED' THEN 1 ELSE 0 END)",
        'rejected',
      )
      .addSelect('COALESCE(SUM(app.requested_amount), 0)', 'totalVolume')
      .groupBy('app.product_id')
      .addGroupBy('product.name')
      .addGroupBy('product.code')
      .orderBy('COUNT(app.id)', 'DESC');
    applyApplicationScopeAndFilters(productQb, targetUserIds, filters);

    const remarksCountQb = this.applicationsRepo
      .createQueryBuilder('app')
      .leftJoin('app.product', 'product')
      .leftJoin('app.sentToPartner', 'partner');
    applyApplicationScopeAndFilters(remarksCountQb, targetUserIds, filters);
    remarksCountQb.andWhere("UPPER(app.status) IN ('BM_QUERY','BM_REJECTED')");

    const remarksRowsQb = this.applicationsRepo
      .createQueryBuilder('app')
      .leftJoin('app.product', 'product')
      .leftJoin('app.sentToPartner', 'partner')
      .select([
        'app.id AS id',
        'app.application_number AS leadId',
        'app.customer_name AS applicant',
        'app.requested_amount AS amount',
        'app.status AS status',
        'app.created_by AS createdBy',
        'app.assigned_to AS assignedTo',
        'app.bm_remarks AS bmRemarks',
        'app.bm_decided_at AS bmDecidedAt',
      ])
      .orderBy('app.bm_decided_at', 'DESC')
      .addOrderBy('app.id', 'DESC')
      .offset(filters.offset)
      .limit(filters.limit);
    applyApplicationScopeAndFilters(remarksRowsQb, targetUserIds, filters);
    remarksRowsQb.andWhere("UPPER(app.status) IN ('BM_QUERY','BM_REJECTED')");

    const [partnerRaw, productRaw, totalRemarks, remarksRaw] =
      await Promise.all([
        partnerQb.getRawMany(),
        productQb.getRawMany(),
        remarksCountQb.getCount(),
        remarksRowsQb.getRawMany(),
      ]);

    const partnerDispatchReport = partnerRaw.map((p) => {
      const casesRouted = Number(p.casesRouted) || 0;
      const totalVolume = Number(p.totalVolume) || 0;
      return {
        partnerId: p.partnerId ? Number(p.partnerId) : null,
        partnerName: p.partnerName,
        partnerCode: p.partnerCode,
        casesRouted,
        totalVolume,
        avgTicket: casesRouted > 0 ? Math.round(totalVolume / casesRouted) : 0,
        lastRoutedAt: p.lastRoutedAt || null,
      };
    });

    const productBreakdown = productRaw.map((prod) => ({
      productId: prod.productId ? Number(prod.productId) : null,
      productName: prod.productName,
      productCode: prod.productCode,
      totalLeads: Number(prod.totalLeads) || 0,
      bmPending: Number(prod.bmPending) || 0,
      bmQuery: Number(prod.bmQuery) || 0,
      sentToPartner: Number(prod.sentToPartner) || 0,
      rejected: Number(prod.rejected) || 0,
      totalVolume: Number(prod.totalVolume) || 0,
    }));

    const bmRemarksReport = remarksRaw.map((r) => {
      const owner =
        userMap.get(Number(r.createdBy)) || userMap.get(Number(r.assignedTo));
      return {
        id: Number(r.id),
        leadId: r.leadId,
        applicant: r.applicant || 'Not Available',
        amount: Number(r.amount) || 0,
        status: String(r.status || '').toUpperCase(),
        rmName: owner?.name || 'Unassigned',
        bmRemarks: r.bmRemarks || null,
        bmDecidedAt: r.bmDecidedAt || null,
      };
    });

    return {
      success: true,
      data: {
        partnerDispatchReport,
        productBreakdown,
        bmRemarksReport,
        pagination: buildPaginationMeta(
          filters.page,
          filters.limit,
          totalRemarks,
        ),
      },
    };
  }

  /**
   * Tab 5: Hub & Spoke Performance Report.
   */
  async getHubSpokeReport(query: Record<string, any> = {}, actor?: Actor) {
    const filters = normalizeReportQuery(query);
    const { filteredUsers, targetUserIds } = await this.resolveScopeContext(
      filters,
      actor,
    );

    if (!targetUserIds.length) {
      return { success: true, data: { hubSpokeReport: [] } };
    }

    const userMap = new Map(filteredUsers.map((u) => [u.id, u]));

    const appAggQb = this.applicationsRepo
      .createQueryBuilder('app')
      .leftJoin('app.product', 'product')
      .leftJoin('app.sentToPartner', 'partner')
      .select('COALESCE(app.created_by, app.assigned_to)', 'ownerId')
      .addSelect('COUNT(app.id)', 'leadsCreated')
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) <> 'DRAFT' THEN 1 ELSE 0 END)",
        'loginsCount',
      )
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) IN ('BM_PENDING','SUBMITTED_TO_BM') THEN 1 ELSE 0 END)",
        'bmPending',
      )
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) = 'BM_APPROVED' OR app.sent_to_partner_id IS NOT NULL THEN 1 ELSE 0 END)",
        'sentToPartner',
      )
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) IN ('DRAFT','LEAD_CREATED','IN_PROGRESS','BM_QUERY') AND app.updated_at < DATE_SUB(NOW(), INTERVAL 48 HOUR) THEN 1 ELSE 0 END)",
        'staleCases',
      )
      .addSelect(
        "COALESCE(SUM(CASE WHEN UPPER(app.status) = 'BM_APPROVED' OR app.sent_to_partner_id IS NOT NULL THEN app.requested_amount ELSE 0 END), 0)",
        'routedVolume',
      )
      .groupBy('COALESCE(app.created_by, app.assigned_to)');
    applyApplicationScopeAndFilters(appAggQb, targetUserIds, filters);

    const attQb = this.attendanceRepo
      .createQueryBuilder('att')
      .select('att.userId', 'userId')
      .addSelect('COUNT(DISTINCT att.date)', 'daysPresent')
      .where('att.userId IN (:...targetUserIds)', { targetUserIds })
      .groupBy('att.userId');
    if (filters.fromDate) attQb.andWhere('att.date >= :fromDate', { fromDate: filters.fromDate });
    if (filters.toDate) attQb.andWhere('att.date <= :toDate', { toDate: filters.toDate });

    const [appRows, attRows] = await Promise.all([
      appAggQb.getRawMany(),
      attQb.getRawMany(),
    ]);

    const appByOwner = new Map(appRows.map((r) => [Number(r.ownerId), r]));
    const attByUser = new Map(attRows.map((r) => [Number(r.userId), r]));

    const buckets = new Map<
      string,
      {
        hubName: string;
        spokeName: string;
        userCount: number;
        activeTodayUsers: number;
        lockedUsers: number;
        leadsCreated: number;
        loginsCount: number;
        bmPending: number;
        sentToPartner: number;
        staleCases: number;
        routedVolume: number;
        attendanceDaysTotal: number;
      }
    >();

    for (const u of filteredUsers) {
      const key = `${u.hubName}||${u.spokeName}`;
      const bucket = buckets.get(key) || {
        hubName: u.hubName,
        spokeName: u.spokeName,
        userCount: 0,
        activeTodayUsers: 0,
        lockedUsers: 0,
        leadsCreated: 0,
        loginsCount: 0,
        bmPending: 0,
        sentToPartner: 0,
        staleCases: 0,
        routedVolume: 0,
        attendanceDaysTotal: 0,
      };
      const appAgg = appByOwner.get(u.id);
      const attAgg = attByUser.get(u.id);

      bucket.userCount += 1;
      if (u.isLoginLocked) bucket.lockedUsers += 1;
      bucket.leadsCreated += Number(appAgg?.leadsCreated) || 0;
      bucket.loginsCount += Number(appAgg?.loginsCount) || 0;
      bucket.bmPending += Number(appAgg?.bmPending) || 0;
      bucket.sentToPartner += Number(appAgg?.sentToPartner) || 0;
      bucket.staleCases += Number(appAgg?.staleCases) || 0;
      bucket.routedVolume += Number(appAgg?.routedVolume) || 0;
      bucket.attendanceDaysTotal += Number(attAgg?.daysPresent) || 0;
      buckets.set(key, bucket);
    }

    // Handle any cases owned by unassigned/outside users mapped cleanly
    for (const [ownerId, appAgg] of appByOwner.entries()) {
      if (userMap.has(ownerId)) continue;
      const key = 'Unassigned||Unassigned';
      const bucket = buckets.get(key) || {
        hubName: 'Unassigned',
        spokeName: 'Unassigned',
        userCount: 0,
        activeTodayUsers: 0,
        lockedUsers: 0,
        leadsCreated: 0,
        loginsCount: 0,
        bmPending: 0,
        sentToPartner: 0,
        staleCases: 0,
        routedVolume: 0,
        attendanceDaysTotal: 0,
      };
      bucket.leadsCreated += Number(appAgg.leadsCreated) || 0;
      bucket.loginsCount += Number(appAgg.loginsCount) || 0;
      bucket.bmPending += Number(appAgg.bmPending) || 0;
      bucket.sentToPartner += Number(appAgg.sentToPartner) || 0;
      bucket.staleCases += Number(appAgg.staleCases) || 0;
      bucket.routedVolume += Number(appAgg.routedVolume) || 0;
      buckets.set(key, bucket);
    }

    const hubSpokeReport = Array.from(buckets.values())
      .map((b) => ({
        ...b,
        conversionRatePct:
          b.loginsCount > 0
            ? Math.round((b.sentToPartner / b.loginsCount) * 100)
            : 0,
      }))
      .sort((a, b) => b.leadsCreated - a.leadsCreated || a.hubName.localeCompare(b.hubName));

    return { success: true, data: { hubSpokeReport } };
  }

  /**
   * Tab 6: Field Visits & Readiness MIS (Geo compliance + RM travel efficiency + paginated queue).
   */
  async getFieldVisitsReport(query: Record<string, any> = {}, actor?: Actor) {
    const filters = normalizeReportQuery(query);
    const { filteredUsers, targetUserIds } = await this.resolveScopeContext(
      filters,
      actor,
    );

    if (!targetUserIds.length) {
      return {
        success: true,
        data: {
          visitSummary: {
            totalVisits: 0,
            completedVisits: 0,
            draftVisits: 0,
            geoTaggedVisits: 0,
          },
          rmVisitEfficiency: [],
          readinessQueue: [],
          pagination: buildPaginationMeta(filters.page, filters.limit, 0),
        },
      };
    }

    const userMap = new Map(filteredUsers.map((u) => [u.id, u]));

    const visitSumQb = this.visitsRepo
      .createQueryBuilder('v')
      .select('COUNT(v.id)', 'totalVisits')
      .addSelect(
        "SUM(CASE WHEN UPPER(COALESCE(v.visitStatus,'')) = 'COMPLETED' THEN 1 ELSE 0 END)",
        'completedVisits',
      )
      .addSelect(
        "SUM(CASE WHEN UPPER(COALESCE(v.visitStatus,'')) <> 'COMPLETED' THEN 1 ELSE 0 END)",
        'draftVisits',
      )
      .addSelect(
        'SUM(CASE WHEN v.latitude IS NOT NULL AND v.longitude IS NOT NULL THEN 1 ELSE 0 END)',
        'geoTaggedVisits',
      )
      .where('v.createdBy IN (:...targetUserIds)', { targetUserIds });
    if (filters.fromBound) visitSumQb.andWhere('v.created_at >= :fromBound', { fromBound: filters.fromBound });
    if (filters.toBound) visitSumQb.andWhere('v.created_at <= :toBound', { toBound: filters.toBound });

    const rmVisitQb = this.visitsRepo
      .createQueryBuilder('v')
      .select('v.createdBy', 'userId')
      .addSelect('COUNT(v.id)', 'totalVisits')
      .addSelect(
        "SUM(CASE WHEN UPPER(COALESCE(v.visitStatus,'')) = 'COMPLETED' THEN 1 ELSE 0 END)",
        'completedVisits',
      )
      .addSelect(
        'SUM(CASE WHEN v.latitude IS NOT NULL AND v.longitude IS NOT NULL THEN 1 ELSE 0 END)',
        'geoTaggedVisits',
      )
      .where('v.createdBy IN (:...targetUserIds)', { targetUserIds })
      .groupBy('v.createdBy');
    if (filters.fromBound) rmVisitQb.andWhere('v.created_at >= :fromBound', { fromBound: filters.fromBound });
    if (filters.toBound) rmVisitQb.andWhere('v.created_at <= :toBound', { toBound: filters.toBound });

    const distQb = this.attendanceRepo
      .createQueryBuilder('att')
      .select('att.userId', 'userId')
      .addSelect('COALESCE(SUM(att.totalDistanceKm), 0)', 'distanceKm')
      .where('att.userId IN (:...targetUserIds)', { targetUserIds })
      .groupBy('att.userId');
    if (filters.fromDate) distQb.andWhere('att.date >= :fromDate', { fromDate: filters.fromDate });
    if (filters.toDate) distQb.andWhere('att.date <= :toDate', { toDate: filters.toDate });

    // Cases still in RM / Query stage needing visit/doc readiness
    const queueCountQb = this.applicationsRepo
      .createQueryBuilder('app')
      .leftJoin('app.product', 'product')
      .leftJoin('app.sentToPartner', 'partner');
    applyApplicationScopeAndFilters(queueCountQb, targetUserIds, filters);
    queueCountQb.andWhere(
      "UPPER(app.status) IN ('DRAFT','LEAD_CREATED','IN_PROGRESS','BM_QUERY','BM_PENDING','SUBMITTED_TO_BM')",
    );

    const queueRowsQb = this.applicationsRepo
      .createQueryBuilder('app')
      .leftJoin('app.product', 'product')
      .leftJoin('app.sentToPartner', 'partner')
      .select([
        'app.id AS id',
        'app.application_number AS leadId',
        'app.customer_name AS applicant',
        'app.requested_amount AS amount',
        'app.status AS status',
        'app.created_by AS createdBy',
        'app.assigned_to AS assignedTo',
        'product.name AS productName',
        'app.created_at AS createdAt',
        'app.updated_at AS updatedAt',
      ])
      .orderBy('app.updated_at', 'DESC')
      .offset(filters.offset)
      .limit(filters.limit);
    applyApplicationScopeAndFilters(queueRowsQb, targetUserIds, filters);
    queueRowsQb.andWhere(
      "UPPER(app.status) IN ('DRAFT','LEAD_CREATED','IN_PROGRESS','BM_QUERY','BM_PENDING','SUBMITTED_TO_BM')",
    );

    const [visitSumRaw, rmVisitRows, distRows, totalQueue, queueRaw] =
      await Promise.all([
        visitSumQb.getRawOne(),
        rmVisitQb.getRawMany(),
        distQb.getRawMany(),
        queueCountQb.getCount(),
        queueRowsQb.getRawMany(),
      ]);

    const visitMap = new Map(rmVisitRows.map((r) => [Number(r.userId), r]));
    const distMap = new Map(distRows.map((r) => [Number(r.userId), r]));

    const rmVisitEfficiency = filteredUsers
      .filter((u) => visitMap.has(u.id) || u.roles.includes('RM'))
      .map((u) => {
        const v = visitMap.get(u.id);
        const d = distMap.get(u.id);
        return {
          userId: u.id,
          name: u.name,
          hubName: u.hubName,
          spokeName: u.spokeName,
          totalVisits: Number(v?.totalVisits) || 0,
          completedVisits: Number(v?.completedVisits) || 0,
          geoTaggedVisits: Number(v?.geoTaggedVisits) || 0,
          distanceKm: Number((Number(d?.distanceKm) || 0).toFixed(2)),
        };
      })
      .sort((a, b) => b.completedVisits - a.completedVisits || a.name.localeCompare(b.name));

    const readinessQueue = await this.hydrateCaseReadiness(queueRaw, userMap);

    return {
      success: true,
      data: {
        visitSummary: {
          totalVisits: Number(visitSumRaw?.totalVisits) || 0,
          completedVisits: Number(visitSumRaw?.completedVisits) || 0,
          draftVisits: Number(visitSumRaw?.draftVisits) || 0,
          geoTaggedVisits: Number(visitSumRaw?.geoTaggedVisits) || 0,
        },
        rmVisitEfficiency,
        readinessQueue,
        pagination: buildPaginationMeta(filters.page, filters.limit, totalQueue),
      },
    };
  }

  /**
   * Tab 7: Aging, SLA & Bottlenecks (SQL hour buckets + Avg BM TAT + paginated oldest-first queue).
   */
  async getAgingSlaReport(query: Record<string, any> = {}, actor?: Actor) {
    const filters = normalizeReportQuery(query);
    const { filteredUsers, targetUserIds } = await this.resolveScopeContext(
      filters,
      actor,
    );

    if (!targetUserIds.length) {
      return {
        success: true,
        data: {
          agingSummary: {
            bucket0To24h: 0,
            bucket24To48h: 0,
            bucket48To72h: 0,
            bucket72hPlus: 0,
            avgBmTatHours: 0,
          },
          bottleneckCases: [],
          pagination: buildPaginationMeta(filters.page, filters.limit, 0),
        },
      };
    }

    const userMap = new Map(filteredUsers.map((u) => [u.id, u]));

    const openStatusCond =
      "UPPER(app.status) IN ('DRAFT','LEAD_CREATED','IN_PROGRESS','BM_QUERY','BM_PENDING','SUBMITTED_TO_BM')";

    const bucketsQb = this.applicationsRepo
      .createQueryBuilder('app')
      .leftJoin('app.product', 'product')
      .leftJoin('app.sentToPartner', 'partner')
      .select(
        `SUM(CASE WHEN ${openStatusCond} AND TIMESTAMPDIFF(HOUR, app.updated_at, NOW()) < 24 THEN 1 ELSE 0 END)`,
        'bucket0To24h',
      )
      .addSelect(
        `SUM(CASE WHEN ${openStatusCond} AND TIMESTAMPDIFF(HOUR, app.updated_at, NOW()) >= 24 AND TIMESTAMPDIFF(HOUR, app.updated_at, NOW()) < 48 THEN 1 ELSE 0 END)`,
        'bucket24To48h',
      )
      .addSelect(
        `SUM(CASE WHEN ${openStatusCond} AND TIMESTAMPDIFF(HOUR, app.updated_at, NOW()) >= 48 AND TIMESTAMPDIFF(HOUR, app.updated_at, NOW()) < 72 THEN 1 ELSE 0 END)`,
        'bucket48To72h',
      )
      .addSelect(
        `SUM(CASE WHEN ${openStatusCond} AND TIMESTAMPDIFF(HOUR, app.updated_at, NOW()) >= 72 THEN 1 ELSE 0 END)`,
        'bucket72hPlus',
      )
      .addSelect(
        'COALESCE(AVG(CASE WHEN app.bm_decided_at IS NOT NULL THEN TIMESTAMPDIFF(HOUR, app.created_at, app.bm_decided_at) END), 0)',
        'avgBmTatHours',
      );
    applyApplicationScopeAndFilters(bucketsQb, targetUserIds, filters);

    const queueCountQb = this.applicationsRepo
      .createQueryBuilder('app')
      .leftJoin('app.product', 'product')
      .leftJoin('app.sentToPartner', 'partner');
    applyApplicationScopeAndFilters(queueCountQb, targetUserIds, filters);
    queueCountQb.andWhere(openStatusCond);

    const queueRowsQb = this.applicationsRepo
      .createQueryBuilder('app')
      .leftJoin('app.product', 'product')
      .leftJoin('app.sentToPartner', 'partner')
      .select([
        'app.id AS id',
        'app.application_number AS leadId',
        'app.customer_name AS applicant',
        'app.requested_amount AS amount',
        'app.status AS status',
        'app.created_by AS createdBy',
        'app.assigned_to AS assignedTo',
        'product.name AS productName',
        'app.bm_remarks AS bmRemarks',
        'app.created_at AS createdAt',
        'app.updated_at AS updatedAt',
      ])
      .orderBy('app.updated_at', 'ASC')
      .offset(filters.offset)
      .limit(filters.limit);
    applyApplicationScopeAndFilters(queueRowsQb, targetUserIds, filters);
    queueRowsQb.andWhere(openStatusCond);

    const [bucketRaw, totalOpen, queueRaw] = await Promise.all([
      bucketsQb.getRawOne(),
      queueCountQb.getCount(),
      queueRowsQb.getRawMany(),
    ]);

    const bottleneckCases = await this.hydrateCaseReadiness(queueRaw, userMap);

    return {
      success: true,
      data: {
        agingSummary: {
          bucket0To24h: Number(bucketRaw?.bucket0To24h) || 0,
          bucket24To48h: Number(bucketRaw?.bucket24To48h) || 0,
          bucket48To72h: Number(bucketRaw?.bucket48To72h) || 0,
          bucket72hPlus: Number(bucketRaw?.bucket72hPlus) || 0,
          avgBmTatHours: Math.round(Number(bucketRaw?.avgBmTatHours) || 0),
        },
        bottleneckCases,
        pagination: buildPaginationMeta(filters.page, filters.limit, totalOpen),
      },
    };
  }

  /**
   * Tab 8: Expenses, Claims & Leaves MIS.
   */
  async getClaimsLeavesReport(query: Record<string, any> = {}, actor?: Actor) {
    const filters = normalizeReportQuery(query);
    const { scopedUsers, targetUserIds } = await this.resolveScopeContext(
      filters,
      actor,
    );

    if (!targetUserIds.length) {
      return {
        success: true,
        data: {
          claimsSummary: {
            totalCount: 0,
            totalAmount: 0,
            pendingAmount: 0,
            approvedAmount: 0,
            paidAmount: 0,
          },
          claimsRows: [],
          leavesSummary: {
            totalLeaves: 0,
            pendingLeaves: 0,
            approvedLeaves: 0,
            totalLeaveDays: 0,
          },
          leavesRows: [],
          pagination: buildPaginationMeta(filters.page, filters.limit, 0),
        },
      };
    }

    const userMap = new Map(scopedUsers.map((u) => [u.id, u]));

    const claimsSumQb = this.claimsRepo
      .createQueryBuilder('c')
      .select('COUNT(c.id)', 'totalCount')
      .addSelect('COALESCE(SUM(c.amount), 0)', 'totalAmount')
      .addSelect(
        "COALESCE(SUM(CASE WHEN c.status = 'PENDING' THEN c.amount ELSE 0 END), 0)",
        'pendingAmount',
      )
      .addSelect(
        "COALESCE(SUM(CASE WHEN c.status = 'APPROVED' THEN c.amount ELSE 0 END), 0)",
        'approvedAmount',
      )
      .addSelect(
        "COALESCE(SUM(CASE WHEN c.payment_status = 'PAID' THEN c.amount ELSE 0 END), 0)",
        'paidAmount',
      )
      .where('c.userId IN (:...targetUserIds)', { targetUserIds });
    if (filters.fromDate) claimsSumQb.andWhere('c.expenseDate >= :fromDate', { fromDate: filters.fromDate });
    if (filters.toDate) claimsSumQb.andWhere('c.expenseDate <= :toDate', { toDate: filters.toDate });

    const claimsListQb = this.claimsRepo
      .createQueryBuilder('c')
      .leftJoinAndSelect('c.user', 'user')
      .leftJoinAndSelect('c.approver', 'approver')
      .where('c.userId IN (:...targetUserIds)', { targetUserIds })
      .orderBy('c.expenseDate', 'DESC')
      .addOrderBy('c.id', 'DESC')
      .skip(filters.offset)
      .take(filters.limit);
    if (filters.fromDate) claimsListQb.andWhere('c.expenseDate >= :fromDate', { fromDate: filters.fromDate });
    if (filters.toDate) claimsListQb.andWhere('c.expenseDate <= :toDate', { toDate: filters.toDate });
    if (filters.search) {
      claimsListQb.andWhere(
        '(user.name LIKE :search OR c.claimNumber LIKE :search OR c.title LIKE :search)',
        { search: `%${filters.search}%` },
      );
    }

    const leavesSumQb = this.leavesRepo
      .createQueryBuilder('l')
      .select('COUNT(l.id)', 'totalLeaves')
      .addSelect(
        "SUM(CASE WHEN l.status = 'PENDING' THEN 1 ELSE 0 END)",
        'pendingLeaves',
      )
      .addSelect(
        "SUM(CASE WHEN l.status = 'APPROVED' THEN 1 ELSE 0 END)",
        'approvedLeaves',
      )
      .addSelect('COALESCE(SUM(l.total_days), 0)', 'totalLeaveDays')
      .where('l.userId IN (:...targetUserIds)', { targetUserIds });
    if (filters.fromDate) leavesSumQb.andWhere('l.endDate >= :fromDate', { fromDate: filters.fromDate });
    if (filters.toDate) leavesSumQb.andWhere('l.startDate <= :toDate', { toDate: filters.toDate });

    const leavesListQb = this.leavesRepo
      .createQueryBuilder('l')
      .leftJoinAndSelect('l.user', 'user')
      .leftJoinAndSelect('l.approvedByUser', 'approvedByUser')
      .where('l.userId IN (:...targetUserIds)', { targetUserIds })
      .orderBy('l.startDate', 'DESC')
      .addOrderBy('l.id', 'DESC')
      .skip(filters.offset)
      .take(filters.limit);
    if (filters.fromDate) leavesListQb.andWhere('l.endDate >= :fromDate', { fromDate: filters.fromDate });
    if (filters.toDate) leavesListQb.andWhere('l.startDate <= :toDate', { toDate: filters.toDate });
    if (filters.search) {
      leavesListQb.andWhere('(user.name LIKE :search OR l.leaveType LIKE :search)', {
        search: `%${filters.search}%`,
      });
    }

    const [
      claimsSumRaw,
      [claimsItems, claimsTotal],
      leavesSumRaw,
      [leavesItems, leavesTotal],
    ] = await Promise.all([
      claimsSumQb.getRawOne(),
      claimsListQb.getManyAndCount(),
      leavesSumQb.getRawOne(),
      leavesListQb.getManyAndCount(),
    ]);

    return {
      success: true,
      data: {
        claimsSummary: {
          totalCount: Number(claimsSumRaw?.totalCount) || 0,
          totalAmount: Number(claimsSumRaw?.totalAmount) || 0,
          pendingAmount: Number(claimsSumRaw?.pendingAmount) || 0,
          approvedAmount: Number(claimsSumRaw?.approvedAmount) || 0,
          paidAmount: Number(claimsSumRaw?.paidAmount) || 0,
        },
        claimsRows: claimsItems.map((c) => {
          const u = userMap.get(Number(c.userId));
          return {
            id: Number(c.id),
            claimNumber: c.claimNumber,
            userName: c.user?.name || u?.name || 'Unknown',
            hubName: u?.hubName || 'Not Assigned',
            category: c.category,
            title: c.title,
            amount: Number(c.amount) || 0,
            expenseDate: c.expenseDate,
            status: c.status,
            paymentStatus: c.paymentStatus,
            approverName: c.approver?.name || null,
            approvedAt: c.approvedAt || null,
          };
        }),
        leavesSummary: {
          totalLeaves: Number(leavesSumRaw?.totalLeaves) || 0,
          pendingLeaves: Number(leavesSumRaw?.pendingLeaves) || 0,
          approvedLeaves: Number(leavesSumRaw?.approvedLeaves) || 0,
          totalLeaveDays: Number(leavesSumRaw?.totalLeaveDays) || 0,
        },
        leavesRows: leavesItems.map((l) => {
          const u = userMap.get(Number(l.userId));
          return {
            id: Number(l.id),
            userName: l.user?.name || u?.name || 'Unknown',
            hubName: u?.hubName || 'Not Assigned',
            leaveType: l.leaveType,
            startDate: l.startDate,
            endDate: l.endDate,
            totalDays: Number(l.totalDays) || 1,
            reason: l.reason,
            status: l.status,
            approvedByName: l.approvedByUser?.name || null,
            approvedAt: l.approvedAt || null,
          };
        }),
        pagination: buildPaginationMeta(
          filters.page,
          filters.limit,
          Math.max(claimsTotal, leavesTotal),
        ),
      },
    };
  }

  /**
   * Tab 9: Manager Hierarchy Scorecard & User Product Access Audit.
   */
  async getTeamAccessReport(query: Record<string, any> = {}, actor?: Actor) {
    const filters = normalizeReportQuery(query);
    const { scopedUsers, filteredUsers, targetUserIds } =
      await this.resolveScopeContext(filters, actor);

    if (!targetUserIds.length) {
      return {
        success: true,
        data: {
          teamScorecard: [],
          userAccessRows: [],
          pagination: buildPaginationMeta(filters.page, filters.limit, 0),
        },
      };
    }

    const appAggQb = this.applicationsRepo
      .createQueryBuilder('app')
      .leftJoin('app.product', 'product')
      .leftJoin('app.sentToPartner', 'partner')
      .select('COALESCE(app.created_by, app.assigned_to)', 'ownerId')
      .addSelect('COUNT(app.id)', 'leadsCount')
      .addSelect(
        "SUM(CASE WHEN UPPER(app.status) = 'BM_APPROVED' OR app.sent_to_partner_id IS NOT NULL THEN 1 ELSE 0 END)",
        'routedCount',
      )
      .addSelect(
        "COALESCE(SUM(CASE WHEN UPPER(app.status) = 'BM_APPROVED' OR app.sent_to_partner_id IS NOT NULL THEN app.requested_amount ELSE 0 END), 0)",
        'routedVolume',
      )
      .groupBy('COALESCE(app.created_by, app.assigned_to)');
    applyApplicationScopeAndFilters(appAggQb, targetUserIds, filters);

    const lastAuditQb = this.auditRepo
      .createQueryBuilder('a')
      .select('a.createdBy', 'userId')
      .addSelect('MAX(a.createdAt)', 'lastActivityAt')
      .where('a.createdBy IN (:...targetUserIds)', { targetUserIds })
      .groupBy('a.createdBy');

    const [appRows, lastAuditRows] = await Promise.all([
      appAggQb.getRawMany(),
      lastAuditQb.getRawMany(),
    ]);

    const appMap = new Map(appRows.map((r) => [Number(r.ownerId), r]));
    const auditMap = new Map(lastAuditRows.map((r) => [Number(r.userId), r]));

    // Build Manager Scorecard from reporting_to hierarchy
    const managerBuckets = new Map<
      string,
      {
        managerId: number | null;
        managerName: string;
        teamSize: number;
        lockedUsers: number;
        teamLeads: number;
        teamRouted: number;
        teamVolume: number;
      }
    >();

    for (const u of filteredUsers) {
      const mKey = u.managerId ? String(u.managerId) : 'NO_MANAGER';
      const bucket = managerBuckets.get(mKey) || {
        managerId: u.managerId,
        managerName:
          u.managerId && u.managerName !== '—'
            ? u.managerName
            : 'Unmapped (No Manager)',
        teamSize: 0,
        lockedUsers: 0,
        teamLeads: 0,
        teamRouted: 0,
        teamVolume: 0,
      };
      const agg = appMap.get(u.id);
      bucket.teamSize += 1;
      if (u.isLoginLocked) bucket.lockedUsers += 1;
      bucket.teamLeads += Number(agg?.leadsCount) || 0;
      bucket.teamRouted += Number(agg?.routedCount) || 0;
      bucket.teamVolume += Number(agg?.routedVolume) || 0;
      managerBuckets.set(mKey, bucket);
    }

    const teamScorecard = Array.from(managerBuckets.values())
      .map((m) => ({
        ...m,
        conversionRatePct:
          m.teamLeads > 0 ? Math.round((m.teamRouted / m.teamLeads) * 100) : 0,
      }))
      .sort((a, b) => b.teamLeads - a.teamLeads || b.teamSize - a.teamSize);

    const searchLower = filters.search.toLowerCase();
    const matchedAccessUsers = searchLower
      ? filteredUsers.filter(
          (u) =>
            u.name.toLowerCase().includes(searchLower) ||
            u.mobile.toLowerCase().includes(searchLower) ||
            u.roles.join(',').toLowerCase().includes(searchLower),
        )
      : filteredUsers;

    const total = matchedAccessUsers.length;
    const thirtyDaysAgoMs = Date.now() - 30 * 86400 * 1000;
    const userAccessRows = matchedAccessUsers
      .slice(filters.offset, filters.offset + filters.limit)
      .map((u) => {
        const lastActivityAt = auditMap.get(u.id)?.lastActivityAt || null;
        const lastMs = lastActivityAt ? new Date(lastActivityAt).getTime() : 0;
        const inactive30d = !lastMs || lastMs < thirtyDaysAgoMs;
        return {
          userId: u.id,
          name: u.name,
          mobile: u.mobile,
          roles: u.roles,
          products: u.products,
          hubName: u.hubName,
          spokeName: u.spokeName,
          managerName: u.managerName,
          isActive: u.isActive,
          isLoginLocked: u.isLoginLocked,
          lastActivityAt,
          inactive30d,
          missingManager: !u.managerId && !u.roles.includes('ADMIN'),
        };
      });

    void scopedUsers;

    return {
      success: true,
      data: {
        teamScorecard,
        userAccessRows,
        pagination: buildPaginationMeta(filters.page, filters.limit, total),
      },
    };
  }

  /**
   * Tab 10: Weighted RM Scorecard, Leaderboard & Monthly Target Governance
   */
  async getScorecardAndLeaderboard(
    query: Record<string, any> = {},
    actor?: Actor,
  ) {
    const filters = normalizeReportQuery(query);
    const {
      month,
      monthStartDate,
      monthEndDate,
      monthStartBound,
      monthEndBound,
      expectedWorkingDays,
    } = parseMonthWindow(query.month);

    const { filteredUsers, targetUserIds } = await this.resolveScopeContext(
      filters,
      actor,
    );

    const activeSalesUsers = filteredUsers.filter((u) => u.isActive);
    const salesUserIds = activeSalesUsers.map((u) => u.id);

    if (!targetUserIds.length || !salesUserIds.length) {
      return {
        success: true,
        data: {
          month,
          expectedWorkingDays,
          summary: {
            avgScore: 0,
            totalRms: 0,
            flaggedCount: 0,
            totalTargetLeads: 0,
            totalAchievedLeads: 0,
            totalTargetRouted: 0,
            totalAchievedRouted: 0,
            totalRoutedVolume: 0,
            topPerformer: null,
          },
          scorecardRows: [],
        },
      };
    }

    const [targetRows, attRows, appRows, visitRows, docRows] = await Promise.all([
      this.targetsRepo
        .createQueryBuilder('t')
        .where('t.user_id IN (:...salesUserIds)', { salesUserIds })
        .andWhere('t.month = :month', { month })
        .getMany(),

      this.attendanceRepo
        .createQueryBuilder('att')
        .select('att.userId', 'userId')
        .addSelect('COUNT(DISTINCT att.date)', 'attendanceDays')
        .addSelect('COUNT(att.id)', 'sessionsCount')
        .where('att.userId IN (:...salesUserIds)', { salesUserIds })
        .andWhere('att.date >= :monthStartDate', { monthStartDate })
        .andWhere('att.date <= :monthEndDate', { monthEndDate })
        .groupBy('att.userId')
        .getRawMany(),

      this.applicationsRepo
        .createQueryBuilder('app')
        .select('app.createdBy', 'userId')
        .addSelect('COUNT(app.id)', 'leadsCreated')
        .addSelect(
          "SUM(CASE WHEN UPPER(app.status) IN ('BM_PENDING','SUBMITTED_TO_BM','BM_APPROVED','BM_QUERY','BM_REJECTED','REJECTED') THEN 1 ELSE 0 END)",
          'submittedOrDecided',
        )
        .addSelect(
          "SUM(CASE WHEN UPPER(app.status) = 'BM_QUERY' THEN 1 ELSE 0 END)",
          'bmQueryCount',
        )
        .addSelect(
          "SUM(CASE WHEN UPPER(app.status) IN ('BM_REJECTED','REJECTED') THEN 1 ELSE 0 END)",
          'rejectedCount',
        )
        .addSelect(
          "SUM(CASE WHEN UPPER(app.status) = 'BM_APPROVED' AND app.sent_to_partner_id IS NOT NULL THEN 1 ELSE 0 END)",
          'sentToPartnerCount',
        )
        .addSelect(
          "COALESCE(SUM(CASE WHEN UPPER(app.status) = 'BM_APPROVED' AND app.sent_to_partner_id IS NOT NULL THEN app.requested_amount ELSE 0 END), 0)",
          'routedVolume',
        )
        .addSelect(
          "SUM(CASE WHEN app.rm_with_customer_photo_url IS NOT NULL AND TRIM(app.rm_with_customer_photo_url) <> '' THEN 1 ELSE 0 END)",
          'withCustomerPhotoCount',
        )
        .where('app.createdBy IN (:...salesUserIds)', { salesUserIds })
        .andWhere('app.created_at >= :monthStartBound', { monthStartBound })
        .andWhere('app.created_at <= :monthEndBound', { monthEndBound })
        .groupBy('app.createdBy')
        .getRawMany(),

      this.visitsRepo
        .createQueryBuilder('v')
        .select('v.createdBy', 'userId')
        .addSelect('COUNT(v.id)', 'visitsLogged')
        .where('v.createdBy IN (:...salesUserIds)', { salesUserIds })
        .andWhere('v.created_at >= :monthStartBound', { monthStartBound })
        .andWhere('v.created_at <= :monthEndBound', { monthEndBound })
        .groupBy('v.createdBy')
        .getRawMany(),

      this.documentsRepo
        .createQueryBuilder('d')
        .select('COALESCE(d.uploadedBy, d.createdBy)', 'userId')
        .addSelect('COUNT(d.id)', 'docsUploaded')
        .where('COALESCE(d.uploaded_by, d.created_by) IN (:...salesUserIds)', {
          salesUserIds,
        })
        .andWhere('d.created_at >= :monthStartBound', { monthStartBound })
        .andWhere('d.created_at <= :monthEndBound', { monthEndBound })
        .groupBy('COALESCE(d.uploaded_by, d.created_by)')
        .getRawMany(),
    ]);

    const targetMap = new Map<number, UserMonthlyTarget>();
    for (const t of targetRows) targetMap.set(Number(t.userId), t);

    const attMap = new Map<number, any>();
    for (const r of attRows) attMap.set(Number(r.userId), r);

    const appMap = new Map<number, any>();
    for (const r of appRows) appMap.set(Number(r.userId), r);

    const visitMap = new Map<number, any>();
    for (const r of visitRows) visitMap.set(Number(r.userId), r);

    const docMap = new Map<number, any>();
    for (const r of docRows) docMap.set(Number(r.userId), r);

    const searchLower = filters.search.toLowerCase();
    const candidateUsers = searchLower
      ? activeSalesUsers.filter(
          (u) =>
            u.name.toLowerCase().includes(searchLower) ||
            u.mobile.toLowerCase().includes(searchLower) ||
            u.hubName.toLowerCase().includes(searchLower) ||
            u.spokeName.toLowerCase().includes(searchLower),
        )
      : activeSalesUsers;

    const rawRows = candidateUsers.map((u) => {
      const target = targetMap.get(u.id);
      const att = attMap.get(u.id);
      const app = appMap.get(u.id);
      const vis = visitMap.get(u.id);
      const doc = docMap.get(u.id);

      const targetLeads = target ? Number(target.targetLeads) : 15;
      const targetPartnerRouted = target
        ? Number(target.targetPartnerRouted)
        : 5;
      const targetVolume = target ? Number(target.targetVolume) : 5000000;

      const attendanceDays = Number(att?.attendanceDays || 0);
      const sessionsCount = Number(att?.sessionsCount || 0);
      const leadsCreated = Number(app?.leadsCreated || 0);
      const visitsLogged = Number(vis?.visitsLogged || 0);
      const docsUploaded = Number(doc?.docsUploaded || 0);
      const withCustomerPhotoCount = Number(app?.withCustomerPhotoCount || 0);
      const submittedOrDecided = Number(app?.submittedOrDecided || 0);
      const bmQueryCount = Number(app?.bmQueryCount || 0);
      const rejectedCount = Number(app?.rejectedCount || 0);
      const sentToPartnerCount = Number(app?.sentToPartnerCount || 0);
      const routedVolume = Number(app?.routedVolume || 0);

      const metrics = computeRmScorecardMetrics({
        attendanceDays,
        leadsCreated,
        visitsLogged,
        docsUploaded,
        withCustomerPhotoCount,
        submittedOrDecided,
        bmQueryCount,
        rejectedCount,
        sentToPartnerCount,
        routedVolume,
        targetLeads,
        targetPartnerRouted,
        targetVolume,
        targetWorkingDays: expectedWorkingDays,
      });

      return {
        userId: u.id,
        name: u.name,
        mobile: u.mobile,
        roles: u.roles,
        hubName: u.hubName,
        spokeName: u.spokeName,
        managerName: u.managerName,
        hasCustomTarget: Boolean(target),
        targetLeads,
        targetPartnerRouted,
        targetVolume,
        attendanceDays,
        sessionsCount,
        leadsCreated,
        visitsLogged,
        docsUploaded,
        withCustomerPhotoCount,
        submittedOrDecided,
        bmQueryCount,
        rejectedCount,
        sentToPartnerCount,
        routedVolume,
        ...metrics,
      };
    });

    rawRows.sort(
      (a, b) =>
        b.totalScore - a.totalScore ||
        b.sentToPartnerCount - a.sentToPartnerCount ||
        b.routedVolume - a.routedVolume ||
        b.leadsCreated - a.leadsCreated,
    );

    const scorecardRows = rawRows.map((row, idx) => ({
      rank: idx + 1,
      ...row,
    }));

    const totalRms = scorecardRows.length;
    const avgScore = totalRms
      ? Math.round(
          scorecardRows.reduce((sum, r) => sum + r.totalScore, 0) / totalRms,
        )
      : 0;
    const flaggedCount = scorecardRows.filter((r) => r.alerts.length > 0).length;
    const totalTargetLeads = scorecardRows.reduce(
      (sum, r) => sum + r.targetLeads,
      0,
    );
    const totalAchievedLeads = scorecardRows.reduce(
      (sum, r) => sum + r.leadsCreated,
      0,
    );
    const totalTargetRouted = scorecardRows.reduce(
      (sum, r) => sum + r.targetPartnerRouted,
      0,
    );
    const totalAchievedRouted = scorecardRows.reduce(
      (sum, r) => sum + r.sentToPartnerCount,
      0,
    );
    const totalRoutedVolume = scorecardRows.reduce(
      (sum, r) => sum + r.routedVolume,
      0,
    );

    return {
      success: true,
      data: {
        month,
        expectedWorkingDays,
        summary: {
          avgScore,
          totalRms,
          flaggedCount,
          totalTargetLeads,
          totalAchievedLeads,
          totalTargetRouted,
          totalAchievedRouted,
          totalRoutedVolume,
          topPerformer: scorecardRows[0]
            ? {
                userId: scorecardRows[0].userId,
                name: scorecardRows[0].name,
                totalScore: scorecardRows[0].totalScore,
                sentToPartnerCount: scorecardRows[0].sentToPartnerCount,
                badges: scorecardRows[0].badges,
              }
            : null,
        },
        scorecardRows,
      },
    };
  }

  /**
   * Assign or update monthly targets for an RM / user.
   */
  async upsertMonthlyTarget(body: Record<string, any>, actor?: Actor) {
    const roles = (actor?.roles ?? []).map((r) => String(r).toUpperCase());
    const allowedManagers = new Set<string>([
      RoleCode.ADMIN,
      RoleCode.BM,
      RoleCode.CLUSTER_MANAGER,
      RoleCode.STATE_HEAD,
    ]);
    const canManageTargets = roles.some((r) => allowedManagers.has(r));
    if (!canManageTargets) {
      throw new ForbiddenException(
        'Only Admin, BM, Cluster Manager, or State Head can set monthly targets.',
      );
    }

    const userId = Number(body?.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new BadRequestException('Valid userId is required.');
    }

    const { month } = parseMonthWindow(body?.month);
    const targetLeads = Math.max(
      1,
      Math.min(500, Math.round(Number(body?.targetLeads ?? 15) || 15)),
    );
    const targetPartnerRouted = Math.max(
      1,
      Math.min(200, Math.round(Number(body?.targetPartnerRouted ?? 5) || 5)),
    );
    const targetVolumeNum = Math.max(
      0,
      Number(body?.targetVolume ?? 5000000) || 0,
    );

    const visibleUserIds = await this.getVisibleSalesUserIds(actor);
    if (visibleUserIds && !visibleUserIds.includes(userId)) {
      throw new ForbiddenException(
        'You cannot modify monthly targets outside your team hierarchy.',
      );
    }

    const existing = await this.targetsRepo.findOne({
      where: { userId, month },
    });

    const record = existing ?? this.targetsRepo.create({ userId, month });
    record.targetLeads = targetLeads;
    record.targetPartnerRouted = targetPartnerRouted;
    record.targetVolume = targetVolumeNum.toFixed(2);
    record.updatedBy = actor?.id ? Number(actor.id) : null;

    const saved = await this.targetsRepo.save(record);

    return {
      success: true,
      message: `Monthly target for ${month} saved.`,
      data: {
        id: Number(saved.id),
        userId: Number(saved.userId),
        month: saved.month,
        targetLeads: Number(saved.targetLeads),
        targetPartnerRouted: Number(saved.targetPartnerRouted),
        targetVolume: Number(saved.targetVolume),
      },
    };
  }

  /**
   * Server-side CSV Export for full filtered datasets (capped at 5,000 rows safely).
   */
  async exportReportCsv(
    tab: string,
    query: Record<string, any> = {},
    actor?: Actor,
  ): Promise<{ filename: string; csv: string }> {
    const safeTab = String(tab || 'rm_cases').trim();
    const exportQuery = { ...query, page: 1, limit: 5000 };
    const suffix = `${query.fromDate || 'all'}-to-${query.toDate || 'today'}`;

    if (safeTab === 'user_work') {
      const res = await this.getUserWorkReport(exportQuery, actor);
      const rows = (res.data.userWorkReport || []).map((u: any) => [
        u.name,
        u.mobile,
        (u.roles || []).join(', '),
        u.hubName,
        u.spokeName,
        u.managerName,
        u.isLoginLocked ? 'LOCKED' : u.liveNow ? 'LIVE' : u.isActive ? 'ACTIVE' : 'INACTIVE',
        u.attendanceDays,
        u.totalSessions,
        u.autoEndedCount,
        u.totalWorkHoursDisplay,
        u.totalDistanceKm,
        u.leadsCreated,
        u.visitsLogged,
        u.documentsUploaded,
        u.portalActionsCount,
        u.lastPortalActivityAt || '',
      ]);
      return {
        filename: `user-work-${suffix}.csv`,
        csv: serializeCsv(
          [
            'User',
            'Mobile',
            'Roles',
            'Hub',
            'Spoke',
            'Manager',
            'Status',
            'Attendance Days',
            'Sessions',
            'Missed Punch-Outs',
            'Work Hours',
            'Distance km',
            'Leads Created',
            'Visits Done',
            'Docs Uploaded',
            'Portal Actions',
            'Last Activity',
          ],
          rows,
        ),
      };
    }

    if (safeTab === 'locks_unlocks') {
      const res = await this.getLocksReport(exportQuery, actor);
      const rows = (res.data.unlockRequests || []).map((r: any) => [
        r.userName,
        r.userMobile,
        r.hubName,
        r.spokeName,
        r.missedDate,
        r.status,
        r.requestReason,
        r.approverName,
        r.approvedByName || 'Pending',
        r.approvedAt || '',
        r.approvalRemarks || '',
        r.createdAt || '',
      ]);
      return {
        filename: `locks-unlocks-${suffix}.csv`,
        csv: serializeCsv(
          [
            'User',
            'Mobile',
            'Hub',
            'Spoke',
            'Missed Date',
            'Status',
            'Request Reason',
            'Assigned Approver',
            'Decided By',
            'Decided At',
            'Remarks',
            'Requested At',
          ],
          rows,
        ),
      };
    }

    if (safeTab === 'bm_partner') {
      const res = await this.getBmPartnerReport(exportQuery, actor);
      const rows = (res.data.partnerDispatchReport || []).map((p: any) => [
        p.partnerName,
        p.partnerCode,
        p.casesRouted,
        p.totalVolume,
        p.avgTicket,
        p.lastRoutedAt || '',
      ]);
      return {
        filename: `partner-dispatch-${suffix}.csv`,
        csv: serializeCsv(
          ['Partner', 'Code', 'Cases Routed', 'Volume INR', 'Avg Ticket INR', 'Last Routed'],
          rows,
        ),
      };
    }

    if (safeTab === 'hub_spoke') {
      const res = await this.getHubSpokeReport(exportQuery, actor);
      const rows = (res.data.hubSpokeReport || []).map((h: any) => [
        h.hubName,
        h.spokeName,
        h.userCount,
        h.lockedUsers,
        h.leadsCreated,
        h.loginsCount,
        h.bmPending,
        h.sentToPartner,
        h.staleCases,
        h.routedVolume,
        `${h.conversionRatePct}%`,
      ]);
      return {
        filename: `hub-spoke-${suffix}.csv`,
        csv: serializeCsv(
          [
            'Hub',
            'Spoke',
            'Users',
            'Locked Users',
            'Leads',
            'Logins',
            'Pending BM',
            'Sent to Partner',
            'Stale >48h',
            'Routed Volume INR',
            'Conversion %',
          ],
          rows,
        ),
      };
    }

    if (safeTab === 'field_visits') {
      const res = await this.getFieldVisitsReport(exportQuery, actor);
      const rows = (res.data.readinessQueue || []).map((c: any) => [
        c.leadId,
        c.applicant,
        c.productName,
        c.amount,
        c.rmName,
        c.status,
        c.visitCount,
        c.documentCount,
        c.idleHours,
      ]);
      return {
        filename: `field-visits-readiness-${suffix}.csv`,
        csv: serializeCsv(
          ['Lead ID', 'Applicant', 'Product', 'Amount INR', 'RM', 'Status', 'Visits', 'Documents', 'Idle Hours'],
          rows,
        ),
      };
    }

    if (safeTab === 'aging_sla') {
      const res = await this.getAgingSlaReport(exportQuery, actor);
      const rows = (res.data.bottleneckCases || []).map((c: any) => [
        c.leadId,
        c.applicant,
        c.productName,
        c.amount,
        c.rmName,
        c.status,
        c.idleHours,
        c.visitCount,
        c.documentCount,
        c.bmRemarks || '',
      ]);
      return {
        filename: `aging-bottlenecks-${suffix}.csv`,
        csv: serializeCsv(
          ['Lead ID', 'Applicant', 'Product', 'Amount INR', 'RM', 'Status', 'Idle Hours', 'Visits', 'Documents', 'BM Remarks'],
          rows,
        ),
      };
    }

    if (safeTab === 'claims_leaves') {
      const res = await this.getClaimsLeavesReport(exportQuery, actor);
      const rows = (res.data.claimsRows || []).map((c: any) => [
        c.claimNumber,
        c.userName,
        c.hubName,
        c.category,
        c.title,
        c.amount,
        c.expenseDate,
        c.status,
        c.paymentStatus,
        c.approverName || '',
      ]);
      return {
        filename: `claims-expenses-${suffix}.csv`,
        csv: serializeCsv(
          ['Claim #', 'User', 'Hub', 'Category', 'Title', 'Amount INR', 'Expense Date', 'Status', 'Payment', 'Approver'],
          rows,
        ),
      };
    }

    if (safeTab === 'team_access') {
      const res = await this.getTeamAccessReport(exportQuery, actor);
      const rows = (res.data.userAccessRows || []).map((u: any) => [
        u.name,
        u.mobile,
        (u.roles || []).join(', '),
        (u.products || []).join(', ') || 'None',
        u.hubName,
        u.spokeName,
        u.managerName,
        u.isActive ? 'Active' : 'Inactive',
        u.isLoginLocked ? 'Locked' : 'Unlocked',
        u.inactive30d ? 'Yes' : 'No',
        u.lastActivityAt || '',
      ]);
      return {
        filename: `team-user-access-${suffix}.csv`,
        csv: serializeCsv(
          ['User', 'Mobile', 'Roles', 'Assigned Products', 'Hub', 'Spoke', 'Reporting Manager', 'Active', 'Lock Status', '30d Inactive', 'Last Activity'],
          rows,
        ),
      };
    }

    if (safeTab === 'scorecard') {
      const res = await this.getScorecardAndLeaderboard(exportQuery, actor);
      const rows = (res.data.scorecardRows || []).map((r: any) => [
        r.rank,
        r.name,
        r.mobile,
        r.hubName,
        r.spokeName,
        r.attendanceDays,
        r.leadsCreated,
        r.targetLeads,
        r.visitsLogged,
        r.sentToPartnerCount,
        r.targetPartnerRouted,
        r.routedVolume,
        r.targetVolume,
        r.effortScore,
        r.qualityScore,
        r.conversionScore,
        r.totalScore,
        (r.badges || []).join('; '),
        (r.alerts || []).join('; '),
      ]);
      return {
        filename: `rm-scorecard-${res.data.month || 'current'}.csv`,
        csv: serializeCsv(
          [
            'Rank',
            'Name',
            'Mobile',
            'Hub',
            'Spoke',
            'Attendance Days',
            'Leads Created',
            'Target Leads',
            'Visits Logged',
            'Sent To Partner',
            'Target Partner Routed',
            'Routed Volume INR',
            'Target Volume INR',
            'Effort /30',
            'Quality /35',
            'Conversion /35',
            'Total Score /100',
            'Badges',
            'Governance Alerts',
          ],
          rows,
        ),
      };
    }

    // Default: rm_cases
    const res = await this.getCasesReport(exportQuery, actor);
    const rows = (res.data.caseLedger || []).map((c: any) => [
      c.leadId,
      c.applicant,
      c.mobile,
      c.pan,
      c.productName,
      c.amount,
      c.rmName,
      c.hubName,
      c.spokeName,
      c.status,
      c.partnerName || 'Not Routed',
      c.visitCount,
      c.documentCount,
      c.idleHours,
      c.bmRemarks || '',
      c.createdAt || '',
    ]);
    return {
      filename: `rm-cases-logins-${suffix}.csv`,
      csv: serializeCsv(
        [
          'Lead ID',
          'Applicant',
          'Mobile',
          'PAN',
          'Product',
          'Amount INR',
          'RM',
          'Hub',
          'Spoke',
          'Status',
          'Partner',
          'Visits',
          'Docs',
          'Idle Hours',
          'BM Remarks',
          'Created At',
        ],
        rows,
      ),
    };
  }

  /**
   * Batch-fetches visit & document counts ONLY for the current paginated slice (eliminates correlated subqueries).
   */
  private async hydrateCaseReadiness(
    rawRows: any[],
    userMap: Map<number, ScopedUser>,
  ) {
    const appIds = rawRows.map((r) => Number(r.id)).filter((id) => id > 0);

    const [visitCounts, docCounts] = appIds.length
      ? await Promise.all([
          this.visitsRepo
            .createQueryBuilder('v')
            .select('v.applicationId', 'appId')
            .addSelect(
              "SUM(CASE WHEN UPPER(COALESCE(v.visitStatus, '')) = 'COMPLETED' THEN 1 ELSE 0 END)",
              'cnt',
            )
            .where('v.applicationId IN (:...appIds)', { appIds })
            .groupBy('v.applicationId')
            .getRawMany(),
          this.documentsRepo
            .createQueryBuilder('d')
            .select('d.applicationId', 'appId')
            .addSelect('COUNT(d.id)', 'cnt')
            .where('d.applicationId IN (:...appIds)', { appIds })
            .groupBy('d.applicationId')
            .getRawMany(),
        ])
      : [[], []];

    const visitMap = new Map(visitCounts.map((r) => [Number(r.appId), Number(r.cnt) || 0]));
    const docMap = new Map(docCounts.map((r) => [Number(r.appId), Number(r.cnt) || 0]));
    const nowMs = Date.now();

    return rawRows.map((row) => {
      const id = Number(row.id);
      const owner =
        userMap.get(Number(row.createdBy)) || userMap.get(Number(row.assignedTo));
      const updatedAt = row.updatedAt ? new Date(row.updatedAt) : null;
      const idleHours = updatedAt
        ? Math.max(0, Math.round((nowMs - updatedAt.getTime()) / 3600000))
        : 0;
      const statusUpper = String(row.status || '').toUpperCase();
      const isStale =
        ['DRAFT', 'LEAD_CREATED', 'IN_PROGRESS', 'BM_QUERY'].includes(statusUpper) &&
        idleHours > 48;

      return {
        id,
        leadId: String(row.leadId || ''),
        applicant: String(row.applicant || 'Not Available'),
        mobile: String(row.mobile || '—'),
        pan: String(row.pan || '—'),
        amount: Number(row.amount) || 0,
        stage: String(row.stage || 'RM'),
        status: statusUpper || 'DRAFT',
        rmName: owner?.name || 'Unassigned',
        hubName: owner?.hubName || 'Not Assigned',
        spokeName: owner?.spokeName || 'Not Assigned',
        productName: row.productName || 'Unassigned',
        productCode: row.productCode || '—',
        partnerId: row.partnerId ? Number(row.partnerId) : null,
        partnerName: row.partnerName || null,
        bmRemarks: row.bmRemarks || null,
        bmDecidedAt: row.bmDecidedAt || null,
        city: String(row.city || 'Not Available'),
        visitCount: visitMap.get(id) ?? 0,
        documentCount: docMap.get(id) ?? 0,
        idleHours,
        isStale,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      };
    });
  }

  private async resolveScopeContext(
    filters: NormalizedReportQuery,
    actor?: Actor,
  ) {
    const visibleUserIds = await this.getVisibleSalesUserIds(actor);
    const { hubs, spokes, spokeByName, hubByName } = await this.loadGeoMasters();
    const scopedUsers = await this.loadScopedUsers(
      visibleUserIds,
      spokeByName,
      hubByName,
    );
    const filteredUsers = scopedUsers.filter((u) => {
      if (filters.hubId && u.hubId !== filters.hubId) return false;
      if (filters.spokeId && u.spokeId !== filters.spokeId) return false;
      if (filters.userId && u.id !== filters.userId) return false;
      return true;
    });
    return {
      hubs,
      spokes,
      scopedUsers,
      filteredUsers,
      targetUserIds: filteredUsers.map((u) => u.id),
    };
  }

  private async getVisibleSalesUserIds(
    actor?: Actor,
  ): Promise<number[] | null> {
    if (!actor?.id) return null;
    const roles = (actor.roles ?? []).map((r) => String(r).toUpperCase());
    const salesOnlyRoles = new Set<string>([
      RoleCode.RM,
      RoleCode.BM,
      RoleCode.CLUSTER_MANAGER,
      RoleCode.STATE_HEAD,
    ]);
    const hasGlobalRole = roles.some((r) => !salesOnlyRoles.has(r));
    if (hasGlobalRole || !roles.length) {
      return null;
    }
    const ids = await this.hierarchyService.getSubordinateIds(
      Number(actor.id),
      true,
    );
    return ids.length ? ids : [Number(actor.id)];
  }

  private async loadGeoMasters() {
    const [rawHubs, rawSpokes]: [any[], any[]] = await Promise.all([
      this.dataSource
        .query('SELECT id, name FROM hubs ORDER BY name ASC')
        .catch(() => []),
      this.dataSource
        .query(
          `SELECT s.id, s.name, s.hub_id AS hubId, COALESCE(h.name, '') AS hubName
           FROM spokes s
           LEFT JOIN hubs h ON h.id = s.hub_id
           ORDER BY s.name ASC`,
        )
        .catch(() => []),
    ]);

    const hubs: HubRow[] = rawHubs.map((h) => ({
      id: Number(h.id),
      name: String(h.name || '').trim(),
    }));
    const spokes: SpokeRow[] = rawSpokes.map((s) => ({
      id: Number(s.id),
      name: String(s.name || '').trim(),
      hubId: Number(s.hubId) || 0,
      hubName: String(s.hubName || '').trim(),
    }));

    const hubByName = new Map<string, HubRow>();
    for (const h of hubs) if (h.name) hubByName.set(h.name.toLowerCase(), h);

    const spokeByName = new Map<string, SpokeRow>();
    for (const s of spokes) if (s.name) spokeByName.set(s.name.toLowerCase(), s);

    return { hubs, spokes, hubByName, spokeByName };
  }

  private async loadScopedUsers(
    visibleUserIds: number[] | null,
    spokeByName: Map<string, SpokeRow>,
    hubByName: Map<string, HubRow>,
  ): Promise<ScopedUser[]> {
    const qb = this.usersRepo
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.roles', 'role')
      .leftJoinAndSelect('user.products', 'product')
      .leftJoinAndSelect('user.manager', 'manager')
      .orderBy('user.name', 'ASC');

    if (visibleUserIds) {
      qb.where('user.id IN (:...visibleUserIds)', { visibleUserIds });
    }

    const users = await qb.getMany();
    return users.map((u) => {
      const locKey = String(u.location || '').trim().toLowerCase();
      const matchedSpoke = locKey ? spokeByName.get(locKey) : undefined;
      const matchedHub = locKey ? hubByName.get(locKey) : undefined;
      const hubId = matchedSpoke?.hubId || matchedHub?.id || null;
      const hubName =
        matchedSpoke?.hubName || matchedHub?.name || 'Not Assigned';

      return {
        id: Number(u.id),
        name: u.name,
        mobile: u.mobile,
        email: u.email ?? null,
        location: u.location ?? null,
        hubId,
        hubName,
        spokeId: matchedSpoke?.id ?? null,
        spokeName: matchedSpoke?.name || 'Not Assigned',
        managerId: u.reportingTo ? Number(u.reportingTo) : null,
        managerName: u.manager?.name || '—',
        roles: (u.roles ?? []).map((r) => String(r.code).toUpperCase()),
        products: (u.products ?? []).map((p) => p.code || p.name),
        isActive: Boolean(u.isActive),
        isLoginLocked: Boolean(u.isLoginLocked),
        lockedReason: u.lockedReason ?? null,
        lockedAt: u.lockedAt ?? null,
        lockedAttendanceId: u.lockedAttendanceId
          ? Number(u.lockedAttendanceId)
          : null,
      };
    });
  }

  private emptySummary() {
    return {
      totalCases: 0,
      loginsCases: 0,
      rmWorkingCases: 0,
      submittedToBmCases: 0,
      bmQueryCases: 0,
      sentToPartnerCases: 0,
      sentToPartnerAmount: 0,
      rejectedCases: 0,
      staleCases: 0,
      conversionRatePct: 0,
      totalSessions: 0,
      activeOnlineToday: 0,
      autoEndedSessions: 0,
      currentlyLockedUsers: 0,
      pendingUnlockRequests: 0,
      approvedUnlockRequests: 0,
      rejectedUnlockRequests: 0,
      pendingClaimsCount: 0,
      totalClaimAmount: 0,
    };
  }
}
