import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, DataSource, In, Repository } from 'typeorm';
import { ApplicationStatus } from '../../common/enums/application-status.enum';
import { RoleCode } from '../../common/enums/role.enum';
import type { Actor } from '../applications/applications.service';
import { Application } from '../applications/entities/application.entity';
import { HierarchyService } from '../hierarchy/hierarchy.service';

@Injectable()
export class DashboardsService {
  constructor(
    @InjectRepository(Application)
    private readonly applications: Repository<Application>,
    private readonly hierarchyService: HierarchyService,
    private readonly dataSource: DataSource,
  ) {}

  private getTodayIstDate(): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  }

  async rm(actor: Actor) {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const owner = { createdBy: actor.id };
    const [
      totalCases,
      draftCases,
      submittedCases,
      pendingCases,
      queryCases,
      approvedCases,
      rejectedCases,
      todayCases,
      monthlyCases,
    ] = await Promise.all([
      this.applications.count({ where: owner }),
      this.applications.count({
        where: {
          ...owner,
          status: In([
            ApplicationStatus.DRAFT,
            ApplicationStatus.LEAD_CREATED,
            ApplicationStatus.IN_PROGRESS,
          ]),
        },
      }),
      this.applications.count({
        where: {
          ...owner,
          status: In([ApplicationStatus.BM_PENDING, ApplicationStatus.SUBMITTED_TO_BM]),
        },
      }),
      this.applications.count({
        where: {
          ...owner,
          status: In([ApplicationStatus.BM_PENDING, ApplicationStatus.SUBMITTED_TO_BM]),
        },
      }),
      this.applications.count({
        where: { ...owner, status: ApplicationStatus.BM_QUERY },
      }),
      this.applications.count({
        where: { ...owner, status: ApplicationStatus.BM_APPROVED },
      }),
      this.applications.count({
        where: {
          ...owner,
          status: In([ApplicationStatus.BM_REJECTED, ApplicationStatus.REJECTED]),
        },
      }),
      this.applications.count({ where: { ...owner, createdAt: Between(todayStart, todayEnd) } }),
      this.applications.count({ where: { ...owner, createdAt: Between(monthStart, now) } }),
    ]);
    return {
      data: {
        totalCases,
        draftCases,
        submittedCases,
        pendingCases,
        queryCases,
        approvedCases,
        rejectedCases,
        todayCases,
        monthlyCases,
      },
    };
  }

  async getOverview(actor: Actor) {
    const roles = (actor?.roles ?? []).map((r) => String(r).toUpperCase());
    const isAdmin = roles.includes(RoleCode.ADMIN);
    const todayStr = this.getTodayIstDate();

    const teamIds = isAdmin
      ? null
      : await this.hierarchyService.getSubordinateIds(Number(actor.id), true);

    let appWhere = '1 = 1';
    let appParams: any[] = [];
    if (teamIds && teamIds.length) {
      const ph = teamIds.map(() => '?').join(', ');
      appWhere = `(a.created_by IN (${ph}) OR a.assigned_to IN (${ph}))`;
      appParams = [...teamIds, ...teamIds];
    }

    const statsRows: Array<Record<string, any>> = await this.dataSource.query(
      `
      SELECT
        COUNT(*) AS totalCases,
        SUM(CASE WHEN a.status IN ('DRAFT','LEAD_CREATED','IN_PROGRESS') THEN 1 ELSE 0 END) AS rmWorkingCases,
        SUM(CASE WHEN a.status = 'DRAFT' THEN 1 ELSE 0 END) AS draftCases,
        SUM(CASE WHEN a.stage = 'BM' AND a.status = 'BM_PENDING' THEN 1 ELSE 0 END) AS bmPendingCases,
        SUM(CASE WHEN a.status = 'BM_QUERY' THEN 1 ELSE 0 END) AS bmQueryCases,
        SUM(CASE WHEN a.status IN ('BM_PENDING','BM_QUERY','CM_PENDING','CREDIT_PENDING','LEGAL_PENDING','VALUATION_PENDING','SANCTION_PENDING','AGREEMENT_PENDING','DISBURSEMENT_PENDING') THEN 1 ELSE 0 END) AS inPipelineCases,
        SUM(CASE WHEN a.status IN ('BM_APPROVED','SANCTION_APPROVED','AGREEMENT_COMPLETED','DISBURSED','ACTIVE') THEN 1 ELSE 0 END) AS approvedCases,
        SUM(CASE WHEN a.status = 'BM_APPROVED' AND a.sent_to_partner_id IS NOT NULL THEN 1 ELSE 0 END) AS sentToPartnerCases,
        SUM(CASE WHEN a.status = 'DISBURSED' THEN 1 ELSE 0 END) AS disbursedCases,
        SUM(CASE WHEN a.status IN ('BM_REJECTED','REJECTED') THEN 1 ELSE 0 END) AS rejectedCases,
        SUM(CASE WHEN a.status IN ('DRAFT','LEAD_CREATED','IN_PROGRESS','BM_PENDING','BM_QUERY') AND TIMESTAMPDIFF(HOUR, a.updated_at, NOW()) >= 48 THEN 1 ELSE 0 END) AS staleCasesCount,
        SUM(CASE WHEN DATE(a.created_at) = ? THEN 1 ELSE 0 END) AS todayCases,
        COALESCE(SUM(a.requested_amount), 0) AS totalRequestedAmount
      FROM applications a
      WHERE ${appWhere}
      `,
      [todayStr, ...appParams],
    );

    const s = statsRows[0] ?? {};
    const totalCases = Number(s.totalCases ?? 0);
    const approvedCases = Number(s.approvedCases ?? 0);
    const conversionRate =
      totalCases > 0 ? Number(((approvedCases / totalCases) * 100).toFixed(1)) : 0;

    let userWhere = 'u.isActive = 1';
    let userParams: any[] = [];
    if (teamIds && teamIds.length) {
      const ph = teamIds.map(() => '?').join(', ');
      userWhere += ` AND u.id IN (${ph})`;
      userParams = [...teamIds];
    }

    const teamRows: Array<Record<string, any>> = await this.dataSource.query(
      `
      SELECT
        u.id,
        u.name,
        u.mobile,
        u.is_login_locked AS isLoginLocked,
        r.code AS roleCode,
        r.name AS roleName,
        st.name AS stateName,
        att.status AS attendanceStatus,
        att.start_time AS startTime,
        att.end_time AS endTime,
        (SELECT COUNT(*) FROM applications ap WHERE ap.created_by = u.id) AS caseCount,
        (SELECT COUNT(*) FROM applications ap WHERE ap.created_by = u.id AND ap.status IN ('DRAFT','LEAD_CREATED','IN_PROGRESS')) AS rmWorkingCount,
        (SELECT COUNT(*) FROM applications ap WHERE ap.created_by = u.id AND ap.status = 'BM_PENDING') AS bmPendingCount,
        (SELECT COUNT(*) FROM applications ap WHERE ap.created_by = u.id AND ap.status = 'BM_QUERY') AS bmQueryCount,
        (SELECT COUNT(*) FROM applications ap WHERE ap.created_by = u.id AND ap.status = 'BM_APPROVED') AS approvedPartnerCount,
        (SELECT COUNT(*) FROM applications ap WHERE ap.created_by = u.id AND ap.status IN ('BM_REJECTED','REJECTED')) AS rejectedCount,
        (SELECT COUNT(*) FROM applications ap WHERE ap.created_by = u.id AND ap.status IN ('DRAFT','LEAD_CREATED','IN_PROGRESS','BM_QUERY') AND TIMESTAMPDIFF(HOUR, ap.updated_at, NOW()) >= 48) AS staleCount,
        (SELECT COUNT(DISTINCT v.application_id) FROM visits v INNER JOIN applications ap ON ap.id = v.application_id WHERE ap.created_by = u.id) AS visitsDoneCount,
        (SELECT COUNT(DISTINCT d.application_id) FROM documents d INNER JOIN applications ap ON ap.id = d.application_id WHERE ap.created_by = u.id) AS docsUploadedCount,
        (SELECT MAX(ap.updated_at) FROM applications ap WHERE ap.created_by = u.id) AS lastLeadActivityAt
      FROM users u
      LEFT JOIN user_roles ur ON ur.usersId = u.id
      LEFT JOIN roles r ON r.id = ur.rolesId
      LEFT JOIN states st ON st.id = u.state_id
      LEFT JOIN lap_attendance att ON att.id = (
        SELECT a2.id FROM lap_attendance a2
        WHERE a2.user_id = u.id AND a2.date = ?
        ORDER BY a2.id DESC LIMIT 1
      )
      WHERE ${userWhere}
      ORDER BY caseCount DESC, u.name ASC
      `,
      [todayStr, ...userParams],
    );

    const teamMembers = teamRows.map((row) => {
      const attStatus = String(row.attendanceStatus || '');
      const hasStarted = Boolean(row.startTime);
      const isEnded =
        Boolean(row.endTime) ||
        ['COMPLETED', 'AUTO_END_WORK', 'auto_end_work', 'AUTO_ENDED', 'END_WORK_HOUR'].includes(attStatus);

      let punchState: 'PUNCHED_IN' | 'ENDED' | 'NOT_PUNCHED_IN' = 'NOT_PUNCHED_IN';
      if (hasStarted && !isEnded) punchState = 'PUNCHED_IN';
      else if (hasStarted && isEnded) punchState = 'ENDED';

      return {
        id: Number(row.id),
        name: row.name,
        mobile: row.mobile,
        roleCode: row.roleCode ?? null,
        roleName: row.roleName ?? null,
        stateName: row.stateName ?? null,
        isLoginLocked: Boolean(row.isLoginLocked),
        punchState,
        caseCount: Number(row.caseCount ?? 0),
        rmWorkingCount: Number(row.rmWorkingCount ?? 0),
        bmPendingCount: Number(row.bmPendingCount ?? 0),
        bmQueryCount: Number(row.bmQueryCount ?? 0),
        approvedPartnerCount: Number(row.approvedPartnerCount ?? 0),
        rejectedCount: Number(row.rejectedCount ?? 0),
        staleCount: Number(row.staleCount ?? 0),
        visitsDoneCount: Number(row.visitsDoneCount ?? 0),
        docsUploadedCount: Number(row.docsUploadedCount ?? 0),
        lastLeadActivityAt: row.lastLeadActivityAt ?? null,
      };
    });

    let unlockWhere = `req.status = 'PENDING'`;
    let unlockParams: any[] = [];
    if (!isAdmin) {
      const subIds = await this.hierarchyService.getSubordinateIds(Number(actor.id), false);
      if (subIds.length) {
        const ph = subIds.map(() => '?').join(', ');
        unlockWhere += ` AND (req.approver_id = ? OR req.user_id IN (${ph}))`;
        unlockParams = [Number(actor.id), ...subIds];
      } else {
        unlockWhere += ` AND req.approver_id = ?`;
        unlockParams = [Number(actor.id)];
      }
    }

    const unlockRows: Array<{ cnt: number | string }> = await this.dataSource.query(
      `SELECT COUNT(*) AS cnt FROM user_unlock_requests req WHERE ${unlockWhere}`,
      unlockParams,
    );

    const partnerRows: Array<Record<string, any>> = await this.dataSource.query(
      `
      SELECT
        pt.id AS partnerId,
        pt.name AS partnerName,
        pt.code AS partnerCode,
        COUNT(a.id) AS leadCount,
        COALESCE(SUM(a.requested_amount), 0) AS totalAmount
      FROM partners pt
      LEFT JOIN applications a
        ON a.sent_to_partner_id = pt.id
        AND a.status = 'BM_APPROVED'
        AND ${appWhere}
      WHERE pt.status = 'ACTIVE'
      GROUP BY pt.id, pt.name, pt.code
      ORDER BY leadCount DESC, pt.name ASC
      `,
      appParams,
    );

    const recentCasesRows: Array<Record<string, any>> = await this.dataSource.query(
      `
      SELECT
        a.id,
        a.application_number AS applicationNumber,
        a.customer_name AS customerName,
        a.mobile,
        a.requested_amount AS requestedAmount,
        a.stage,
        a.status,
        a.created_by AS rmId,
        a.sent_to_partner_id AS sentToPartnerId,
        a.sent_to_partner_at AS sentToPartnerAt,
        a.bm_remarks AS bmRemarks,
        a.created_at AS createdAt,
        a.updated_at AS updatedAt,
        TIMESTAMPDIFF(HOUR, a.updated_at, NOW()) AS hoursSinceUpdate,
        u.name AS rmName,
        p.name AS productName,
        p.code AS productCode,
        pt.name AS sentToPartnerName,
        pt.code AS sentToPartnerCode,
        (SELECT COUNT(*) FROM visits v WHERE v.application_id = a.id) AS visitCount,
        (SELECT COUNT(*) FROM documents d WHERE d.application_id = a.id) AS documentCount
      FROM applications a
      LEFT JOIN users u ON u.id = a.created_by
      LEFT JOIN products p ON p.id = a.product_id
      LEFT JOIN partners pt ON pt.id = a.sent_to_partner_id
      WHERE ${appWhere}
      ORDER BY a.updated_at DESC
      LIMIT 100
      `,
      appParams,
    );

    const openStatuses = new Set(['DRAFT', 'LEAD_CREATED', 'IN_PROGRESS', 'BM_PENDING', 'BM_QUERY']);

    return {
      data: {
        metrics: {
          totalCases,
          rmWorkingCases: Number(s.rmWorkingCases ?? 0),
          draftCases: Number(s.draftCases ?? 0),
          bmPendingCases: Number(s.bmPendingCases ?? 0),
          bmQueryCases: Number(s.bmQueryCases ?? 0),
          inPipelineCases: Number(s.inPipelineCases ?? 0),
          approvedCases,
          sentToPartnerCases: Number(s.sentToPartnerCases ?? 0),
          disbursedCases: Number(s.disbursedCases ?? 0),
          rejectedCases: Number(s.rejectedCases ?? 0),
          staleCasesCount: Number(s.staleCasesCount ?? 0),
          todayCases: Number(s.todayCases ?? 0),
          totalRequestedAmount: Number(s.totalRequestedAmount ?? 0),
          conversionRate,
        },
        teamSummary: {
          totalTeamMembers: teamMembers.length,
          punchedInToday: teamMembers.filter((m) => m.punchState === 'PUNCHED_IN').length,
          punchedOutToday: teamMembers.filter((m) => m.punchState === 'ENDED').length,
          notPunchedInToday: teamMembers.filter((m) => m.punchState === 'NOT_PUNCHED_IN').length,
          lockedAccountsCount: teamMembers.filter((m) => m.isLoginLocked).length,
          pendingUnlockRequests: Number(unlockRows[0]?.cnt ?? 0),
        },
        partnerSummary: partnerRows.map((pt) => ({
          partnerId: Number(pt.partnerId),
          partnerName: pt.partnerName,
          partnerCode: pt.partnerCode,
          leadCount: Number(pt.leadCount ?? 0),
          totalAmount: Number(pt.totalAmount ?? 0),
        })),
        teamMembers,
        recentCases: recentCasesRows.map((c) => {
          const hoursSinceUpdate = Number(c.hoursSinceUpdate ?? 0);
          const statusUpper = String(c.status || '').toUpperCase();
          return {
            id: Number(c.id),
            applicationNumber: c.applicationNumber,
            customerName: c.customerName,
            mobile: c.mobile,
            requestedAmount: Number(c.requestedAmount ?? 0),
            stage: c.stage,
            status: c.status,
            rmId: c.rmId ? Number(c.rmId) : null,
            rmName: c.rmName ?? '-',
            productName: c.productName ?? null,
            productCode: c.productCode ?? null,
            sentToPartnerId: c.sentToPartnerId ? Number(c.sentToPartnerId) : null,
            sentToPartnerName: c.sentToPartnerName ?? null,
            sentToPartnerCode: c.sentToPartnerCode ?? null,
            sentToPartnerAt: c.sentToPartnerAt ?? null,
            bmRemarks: c.bmRemarks ?? null,
            visitCount: Number(c.visitCount ?? 0),
            documentCount: Number(c.documentCount ?? 0),
            hoursSinceUpdate,
            isStale: openStatuses.has(statusUpper) && hoursSinceUpdate >= 48,
            createdAt: c.createdAt,
            updatedAt: c.updatedAt,
          };
        }),
      },
    };
  }
}
