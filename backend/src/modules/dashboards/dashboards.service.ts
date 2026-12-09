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
    const [totalCases, draftCases, submittedCases, pendingCases, approvedCases, rejectedCases, todayCases, monthlyCases] = await Promise.all([
      this.applications.count({ where: owner }),
      this.applications.count({ where: { ...owner, status: ApplicationStatus.DRAFT } }),
      this.applications.count({ where: { ...owner, status: In([ApplicationStatus.BM_PENDING, ApplicationStatus.CM_PENDING, ApplicationStatus.CREDIT_PENDING, ApplicationStatus.LEGAL_PENDING, ApplicationStatus.VALUATION_PENDING, ApplicationStatus.SANCTION_PENDING, ApplicationStatus.AGREEMENT_PENDING, ApplicationStatus.DISBURSEMENT_PENDING]) } }),
      this.applications.count({ where: { ...owner, status: In([ApplicationStatus.BM_PENDING, ApplicationStatus.CM_PENDING, ApplicationStatus.CREDIT_PENDING, ApplicationStatus.LEGAL_PENDING, ApplicationStatus.VALUATION_PENDING, ApplicationStatus.SANCTION_PENDING, ApplicationStatus.AGREEMENT_PENDING, ApplicationStatus.DISBURSEMENT_PENDING]) } }),
      this.applications.count({ where: { ...owner, status: In([ApplicationStatus.BM_APPROVED, ApplicationStatus.CM_APPROVED, ApplicationStatus.CREDIT_APPROVED, ApplicationStatus.LEGAL_APPROVED, ApplicationStatus.VALUATION_APPROVED, ApplicationStatus.SANCTION_APPROVED, ApplicationStatus.AGREEMENT_COMPLETED, ApplicationStatus.DISBURSED, ApplicationStatus.ACTIVE]) } }),
      this.applications.count({ where: { ...owner, status: ApplicationStatus.REJECTED } }),
      this.applications.count({ where: { ...owner, createdAt: Between(todayStart, todayEnd) } }),
      this.applications.count({ where: { ...owner, createdAt: Between(monthStart, now) } }),
    ]);
    return { data: { totalCases, draftCases, submittedCases, pendingCases, approvedCases, rejectedCases, todayCases, monthlyCases } };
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
        SUM(CASE WHEN a.status = 'DRAFT' THEN 1 ELSE 0 END) AS draftCases,
        SUM(CASE WHEN a.stage = 'BM' AND a.status = 'BM_PENDING' THEN 1 ELSE 0 END) AS bmPendingCases,
        SUM(CASE WHEN a.status IN ('BM_PENDING','CM_PENDING','CREDIT_PENDING','LEGAL_PENDING','VALUATION_PENDING','SANCTION_PENDING','AGREEMENT_PENDING','DISBURSEMENT_PENDING') THEN 1 ELSE 0 END) AS inPipelineCases,
        SUM(CASE WHEN a.status IN ('SANCTION_APPROVED','AGREEMENT_COMPLETED','DISBURSED','ACTIVE') THEN 1 ELSE 0 END) AS approvedCases,
        SUM(CASE WHEN a.status = 'DISBURSED' THEN 1 ELSE 0 END) AS disbursedCases,
        SUM(CASE WHEN a.status = 'REJECTED' THEN 1 ELSE 0 END) AS rejectedCases,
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
        (SELECT COUNT(*) FROM applications ap WHERE ap.created_by = u.id) AS caseCount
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
      ORDER BY u.name ASC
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
        a.created_at AS createdAt,
        u.name AS rmName
      FROM applications a
      LEFT JOIN users u ON u.id = a.created_by
      WHERE ${appWhere}
      ORDER BY a.updated_at DESC
      LIMIT 10
      `,
      appParams,
    );

    return {
      data: {
        metrics: {
          totalCases,
          draftCases: Number(s.draftCases ?? 0),
          bmPendingCases: Number(s.bmPendingCases ?? 0),
          inPipelineCases: Number(s.inPipelineCases ?? 0),
          approvedCases,
          disbursedCases: Number(s.disbursedCases ?? 0),
          rejectedCases: Number(s.rejectedCases ?? 0),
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
        teamMembers,
        recentCases: recentCasesRows.map((c) => ({
          id: Number(c.id),
          applicationNumber: c.applicationNumber,
          customerName: c.customerName,
          mobile: c.mobile,
          requestedAmount: Number(c.requestedAmount ?? 0),
          stage: c.stage,
          status: c.status,
          rmName: c.rmName ?? '-',
          createdAt: c.createdAt,
        })),
      },
    };
  }
}
