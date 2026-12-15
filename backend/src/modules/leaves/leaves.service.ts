import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { RoleCode } from '../../common/enums/role.enum';
import { AuditLog } from '../audit/entities/audit-log.entity';
import { HierarchyService } from '../hierarchy/hierarchy.service';
import {
  ApplyLeaveDto,
  ApproveLeaveDto,
  QueryLeavesDto,
  RejectLeaveDto,
} from './dto/leaves.dto';
import { HalfDayType, LapLeave, LeaveStatus, LeaveType } from './entities/lap-leave.entity';

const ANNUAL_LEAVE_QUOTAS: Partial<Record<LeaveType, number>> = {
  [LeaveType.CASUAL]: 12,
  [LeaveType.SICK]: 10,
  [LeaveType.EARNED]: 15,
};

@Injectable()
export class LeavesService implements OnModuleInit {
  private readonly logger = new Logger(LeavesService.name);

  constructor(
    @InjectRepository(LapLeave)
    private readonly leaveRepo: Repository<LapLeave>,
    @InjectRepository(AuditLog)
    private readonly auditLogRepo: Repository<AuditLog>,
    private readonly dataSource: DataSource,
    private readonly hierarchyService: HierarchyService,
  ) {}

  private getTodayIstDate(): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
    }).format(new Date());
  }

  private async logAudit(
    action: string,
    leave: Partial<LapLeave>,
    actorId: number,
    extra: Record<string, any> = {},
  ) {
    try {
      await this.auditLogRepo.save(
        this.auditLogRepo.create({
          action,
          entityName: 'lap_leaves',
          entityId: Number(leave.id),
          createdBy: Number(actorId),
          snapshot: {
            leaveId: Number(leave.id),
            userId: leave.userId ? Number(leave.userId) : null,
            leaveType: leave.leaveType,
            startDate: leave.startDate,
            endDate: leave.endDate,
            totalDays: leave.totalDays,
            status: leave.status,
            ...extra,
          },
        }),
      );
    } catch (err: any) {
      this.logger.warn(`Failed to write leave audit log (${action}): ${err?.message}`);
    }
  }

  async onModuleInit() {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS \`lap_leaves\` (
          \`id\` bigint unsigned NOT NULL AUTO_INCREMENT,
          \`user_id\` bigint unsigned NOT NULL,
          \`leave_type\` varchar(30) NOT NULL DEFAULT 'CASUAL',
          \`start_date\` varchar(10) NOT NULL,
          \`end_date\` varchar(10) NOT NULL,
          \`is_half_day\` tinyint(1) NOT NULL DEFAULT 0,
          \`half_day_type\` varchar(20) DEFAULT 'FULL_DAY',
          \`total_days\` decimal(5,2) NOT NULL DEFAULT '1.00',
          \`reason\` text NOT NULL,
          \`status\` varchar(30) NOT NULL DEFAULT 'PENDING',
          \`approved_by\` bigint unsigned DEFAULT NULL,
          \`approved_at\` datetime(6) DEFAULT NULL,
          \`admin_remarks\` text DEFAULT NULL,
          \`contact_number\` varchar(30) DEFAULT NULL,
          \`created_by\` bigint unsigned DEFAULT NULL,
          \`updated_by\` bigint unsigned DEFAULT NULL,
          \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
          \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
          PRIMARY KEY (\`id\`),
          KEY \`idx_lap_leaves_user_id\` (\`user_id\`),
          KEY \`idx_lap_leaves_status\` (\`status\`),
          KEY \`idx_lap_leaves_dates\` (\`start_date\`, \`end_date\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
      `);
      this.logger.log('✅ Table `lap_leaves` initialized / verified successfully.');
    } catch (err: any) {
      this.logger.error(`Failed to verify or create lap_leaves table: ${err?.message}`);
    }
  }

  /**
   * Helper to calculate working days count between two YYYY-MM-DD dates (inclusive)
   */
  private calculateDays(startDate: string, endDate: string, isHalfDay = false): number {
    if (isHalfDay) return 0.5;

    const start = new Date(startDate);
    const end = new Date(endDate);
    if (isNaN(start.getTime()) || isNaN(end.getTime())) return 1.0;

    const diffTime = end.getTime() - start.getTime();
    if (diffTime < 0) return 1.0;

    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
    return Math.max(1, diffDays);
  }

  /**
   * Apply for a new leave request (Employee / User)
   */
  async applyLeave(userId: number, dto: ApplyLeaveDto) {
    const startDate = dto.startDate;
    const endDate = dto.isHalfDay ? dto.startDate : dto.endDate;

    if (startDate > endDate) {
      throw new BadRequestException('Start date cannot be after end date');
    }

    if (dto.isHalfDay && dto.endDate && dto.endDate !== dto.startDate) {
      throw new BadRequestException(
        'Half-day leave must be for a single date (startDate must equal endDate).',
      );
    }

    // Always calculate leave days server-side to prevent client tampering.
    const calculatedTotalDays = this.calculateDays(
      startDate,
      endDate,
      Boolean(dto.isHalfDay),
    );

    const quotaLimit = ANNUAL_LEAVE_QUOTAS[dto.leaveType];
    if (quotaLimit !== undefined) {
      const year = startDate.slice(0, 4);
      const existingYearLeaves = await this.leaveRepo
        .createQueryBuilder('l')
        .where('l.userId = :userId', { userId })
        .andWhere('l.leaveType = :leaveType', { leaveType: dto.leaveType })
        .andWhere('l.status IN (:...statuses)', {
          statuses: [LeaveStatus.PENDING, LeaveStatus.APPROVED],
        })
        .andWhere('(l.startDate LIKE :year OR l.endDate LIKE :year)', {
          year: `${year}%`,
        })
        .getMany();

      const usedOrPendingDays = existingYearLeaves.reduce(
        (sum, item) => sum + (Number(item.totalDays) || 0),
        0,
      );
      if (usedOrPendingDays + calculatedTotalDays > quotaLimit) {
        const remaining = Math.max(0, quotaLimit - usedOrPendingDays);
        throw new BadRequestException(
          `Insufficient ${dto.leaveType} leave balance for ${year}. Remaining: ${remaining} day(s), Requested: ${calculatedTotalDays} day(s).`,
        );
      }
    }

    // Check for active overlapping leaves
    const overlapping = await this.leaveRepo
      .createQueryBuilder('l')
      .where('l.userId = :userId', { userId })
      .andWhere('l.status IN (:...statuses)', {
        statuses: [LeaveStatus.PENDING, LeaveStatus.APPROVED],
      })
      .andWhere(
        '((l.startDate <= :endDate AND l.endDate >= :startDate))',
        { startDate, endDate },
      )
      .getOne();

    if (overlapping) {
      throw new BadRequestException(
        `You already have an active leave (${overlapping.status}) for overlapping dates (${overlapping.startDate} to ${overlapping.endDate})`,
      );
    }

    const leave = this.leaveRepo.create({
      userId,
      leaveType: dto.leaveType,
      startDate,
      endDate,
      isHalfDay: Boolean(dto.isHalfDay),
      halfDayType: dto.isHalfDay ? (dto.halfDayType || HalfDayType.FIRST_HALF) : HalfDayType.FULL_DAY,
      totalDays: calculatedTotalDays,
      reason: dto.reason,
      status: LeaveStatus.PENDING,
      contactNumber: dto.contactNumber || null,
      createdBy: userId,
    });

    const saved = await this.leaveRepo.save(leave);
    await this.logAudit('LEAVE_APPLIED', saved, userId);

    return {
      success: true,
      message: 'Leave application submitted successfully. Pending manager/admin approval.',
      data: saved,
    };
  }

  /**
   * Get all leaves applied by the current user
   */
  async getMyLeaves(userId: number, query: QueryLeavesDto) {
    const qb = this.leaveRepo
      .createQueryBuilder('l')
      .leftJoinAndSelect('l.approvedByUser', 'admin')
      .where('l.userId = :userId', { userId })
      .orderBy('l.createdAt', 'DESC');

    if (query.status && query.status !== 'ALL') {
      qb.andWhere('l.status = :status', { status: query.status });
    }

    if (query.month) {
      qb.andWhere('(l.startDate LIKE :month OR l.endDate LIKE :month)', {
        month: `${query.month}%`,
      });
    }

    const limit = query.limit ? parseInt(query.limit, 10) : 50;
    const page = query.page ? parseInt(query.page, 10) : 1;
    const skip = (page - 1) * limit;

    qb.take(limit).skip(skip);

    const [items, total] = await qb.getManyAndCount();

    return {
      data: items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Admin: Get all leaves across the organization with rich filters
   */
  async getAllLeaves(
    query: QueryLeavesDto,
    actor?: { id: number; roles?: string[] },
  ) {
    const qb = this.leaveRepo
      .createQueryBuilder('l')
      .leftJoinAndSelect('l.user', 'user')
      .leftJoinAndSelect('l.approvedByUser', 'admin')
      .orderBy('l.createdAt', 'DESC');

    const roles = (actor?.roles ?? []).map((r) => String(r).toUpperCase());
    const isAdmin = !actor?.id || roles.includes(RoleCode.ADMIN);

    if (!isAdmin) {
      const teamIds = await this.hierarchyService.getSubordinateIds(
        Number(actor!.id),
        false,
      );
      if (!teamIds.length) {
        return {
          data: [],
          meta: { total: 0, page: 1, limit: 100, totalPages: 0 },
        };
      }
      qb.andWhere('l.userId IN (:...teamIds)', { teamIds });
    }

    if (query.userId) {
      qb.andWhere('l.userId = :userId', { userId: parseInt(query.userId, 10) });
    }

    if (query.status && query.status !== 'ALL') {
      qb.andWhere('l.status = :status', { status: query.status });
    }

    if (query.month) {
      qb.andWhere('(l.startDate LIKE :month OR l.endDate LIKE :month)', {
        month: `${query.month}%`,
      });
    }

    if (query.date) {
      qb.andWhere('(l.startDate <= :date AND l.endDate >= :date)', {
        date: query.date,
      });
    }

    if (query.search) {
      qb.andWhere(
        '(user.name LIKE :search OR user.mobile LIKE :search OR user.email LIKE :search OR l.reason LIKE :search OR l.leaveType LIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    const limit = query.limit ? parseInt(query.limit, 10) : 100;
    const page = query.page ? parseInt(query.page, 10) : 1;
    const skip = (page - 1) * limit;

    qb.take(limit).skip(skip);

    const [items, total] = await qb.getManyAndCount();

    return {
      data: items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Admin: Approve a leave application
   */
  async approveLeave(
    leaveId: number,
    adminUserId: number,
    dto: ApproveLeaveDto,
    actor?: { id: number; roles?: string[] },
  ) {
    const leave = await this.leaveRepo.findOne({
      where: { id: leaveId },
      relations: ['user'],
    });

    if (!leave) {
      throw new NotFoundException('Leave request not found');
    }

    const roles = (actor?.roles ?? []).map((r) => String(r).toUpperCase());
    const isAdmin = roles.includes(RoleCode.ADMIN);
    if (!isAdmin && actor?.id) {
      if (Number(leave.userId) === Number(actor.id)) {
        throw new ForbiddenException('You cannot approve your own leave request.');
      }
      const teamIds = await this.hierarchyService.getSubordinateIds(
        Number(actor.id),
        false,
      );
      if (!teamIds.includes(Number(leave.userId))) {
        throw new ForbiddenException('You can only approve leaves for your reporting team.');
      }
    }

    if (leave.status !== LeaveStatus.PENDING) {
      throw new BadRequestException(
        `Cannot approve leave with status '${leave.status}'. Only PENDING leaves can be approved.`,
      );
    }

    leave.status = LeaveStatus.APPROVED;
    leave.approvedBy = adminUserId;
    leave.approvedAt = new Date();
    leave.adminRemarks = dto.adminRemarks || leave.adminRemarks || 'Approved';
    leave.updatedBy = adminUserId;

    const saved = await this.leaveRepo.save(leave);
    await this.logAudit('LEAVE_APPROVED', saved, adminUserId, {
      adminRemarks: saved.adminRemarks,
    });

    return {
      success: true,
      message: `Leave approved for ${leave.user?.name || 'Employee'}. It will now reflect in attendance calendar.`,
      data: saved,
    };
  }

  /**
   * Admin / Reporting Manager: Reject a leave application
   */
  async rejectLeave(
    leaveId: number,
    adminUserId: number,
    dto: RejectLeaveDto,
    actor?: { id: number; roles?: string[] },
  ) {
    const leave = await this.leaveRepo.findOne({
      where: { id: leaveId },
      relations: ['user'],
    });

    if (!leave) {
      throw new NotFoundException('Leave request not found');
    }

    const roles = (actor?.roles ?? []).map((r) => String(r).toUpperCase());
    const isAdmin = roles.includes(RoleCode.ADMIN);
    if (!isAdmin && actor?.id) {
      if (Number(leave.userId) === Number(actor.id)) {
        throw new ForbiddenException('You cannot reject your own leave request.');
      }
      const teamIds = await this.hierarchyService.getSubordinateIds(
        Number(actor.id),
        false,
      );
      if (!teamIds.includes(Number(leave.userId))) {
        throw new ForbiddenException('You can only reject leaves for your reporting team.');
      }
    }

    if (leave.status !== LeaveStatus.PENDING) {
      throw new BadRequestException(
        `Cannot reject leave with status '${leave.status}'. Only PENDING leaves can be rejected.`,
      );
    }

    leave.status = LeaveStatus.REJECTED;
    leave.approvedBy = adminUserId;
    leave.approvedAt = new Date();
    leave.adminRemarks = dto.adminRemarks || 'Rejected';
    leave.updatedBy = adminUserId;

    const saved = await this.leaveRepo.save(leave);
    await this.logAudit('LEAVE_REJECTED', saved, adminUserId, {
      adminRemarks: saved.adminRemarks,
    });

    return {
      success: true,
      message: 'Leave application rejected.',
      data: saved,
    };
  }

  /**
   * User: Cancel own pending leave
   */
  async cancelLeave(leaveId: number, userId: number) {
    const leave = await this.leaveRepo.findOne({ where: { id: leaveId } });

    if (!leave) {
      throw new NotFoundException('Leave request not found');
    }

    if (Number(leave.userId) !== Number(userId)) {
      throw new ForbiddenException('You can only cancel your own leave request');
    }

    if (leave.status !== LeaveStatus.PENDING && leave.status !== LeaveStatus.APPROVED) {
      throw new BadRequestException(`Cannot cancel leave with status: ${leave.status}`);
    }

    if (leave.status === LeaveStatus.APPROVED) {
      const todayIst = this.getTodayIstDate();
      if (leave.startDate <= todayIst) {
        throw new BadRequestException(
          'Approved leaves that have already started or passed cannot be self-cancelled.',
        );
      }
    }

    leave.status = LeaveStatus.CANCELLED;
    leave.updatedBy = userId;

    const saved = await this.leaveRepo.save(leave);
    await this.logAudit('LEAVE_CANCELLED', saved, userId);

    return {
      success: true,
      message: 'Leave request cancelled successfully.',
      data: saved,
    };
  }

  /**
   * Helper to expand YYYY-MM-DD date ranges into an array of date strings
   */
  private expandDateRange(startDateStr: string, endDateStr: string): string[] {
    try {
      const [sY, sM, sD] = startDateStr.split('-').map(Number);
      const [eY, eM, eD] = endDateStr.split('-').map(Number);
      const start = new Date(Date.UTC(sY, sM - 1, sD, 0, 0, 0));
      const end = new Date(Date.UTC(eY, eM - 1, eD, 0, 0, 0));
      const dates: string[] = [];
      const cur = new Date(start);
      while (cur <= end) {
        const y = cur.getUTCFullYear();
        const m = String(cur.getUTCMonth() + 1).padStart(2, '0');
        const d = String(cur.getUTCDate()).padStart(2, '0');
        dates.push(`${y}-${m}-${d}`);
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
      return dates.length > 0 ? dates : [startDateStr];
    } catch {
      return [startDateStr];
    }
  }

  /**
   * Get approved leaves for Attendance Calendar reflection
   * Returns a map of date string "YYYY-MM-DD" -> Leave Info
   */
  async getApprovedLeavesForCalendar(
    actor: { id: number; roles?: string[] },
    userId?: number,
    month?: string,
    startDate?: string,
    endDate?: string,
  ) {
    const roles = (actor?.roles ?? []).map((r) => String(r).toUpperCase());
    const isAdmin = roles.includes(RoleCode.ADMIN);

    let scopedUserId = userId && !isNaN(Number(userId)) && Number(userId) > 0 ? Number(userId) : undefined;
    if (!isAdmin && actor?.id) {
      if (scopedUserId === undefined) {
        scopedUserId = Number(actor.id);
      } else if (scopedUserId !== Number(actor.id)) {
        const teamIds = await this.hierarchyService.getSubordinateIds(
          Number(actor.id),
          true,
        );
        if (!teamIds.includes(scopedUserId)) {
          throw new ForbiddenException(
            'You do not have permission to view calendar leaves for this employee.',
          );
        }
      }
    }

    const qb = this.leaveRepo
      .createQueryBuilder('l')
      .leftJoinAndSelect('l.user', 'user')
      .leftJoinAndSelect('l.approvedByUser', 'admin')
      .where('l.status = :status', { status: LeaveStatus.APPROVED });

    if (scopedUserId) {
      qb.andWhere('l.userId = :userId', { userId: scopedUserId });
    }

    if (month && month.length === 7) {
      qb.andWhere('(l.startDate LIKE :month OR l.endDate LIKE :month OR (l.startDate <= :monthEnd AND l.endDate >= :monthStart))', {
        month: `${month}%`,
        monthStart: `${month}-01`,
        monthEnd: `${month}-31`,
      });
    } else if (startDate && endDate) {
      qb.andWhere('(l.startDate <= :endDate AND l.endDate >= :startDate)', {
        startDate,
        endDate,
      });
    }

    const approvedLeaves = await qb.getMany();

    // Expand date ranges into individual dates using UTC date range expansion
    const dateLeaveMap: Record<string, any[]> = {};

    approvedLeaves.forEach((leave) => {
      const dates = this.expandDateRange(leave.startDate, leave.endDate);
      dates.forEach((dateStr) => {
        if (!dateLeaveMap[dateStr]) {
          dateLeaveMap[dateStr] = [];
        }
        dateLeaveMap[dateStr].push({
          id: leave.id,
          userId: leave.userId,
          userName: leave.user?.name,
          leaveType: leave.leaveType,
          startDate: leave.startDate,
          endDate: leave.endDate,
          isHalfDay: leave.isHalfDay,
          halfDayType: leave.halfDayType,
          totalDays: leave.totalDays,
          reason: leave.reason,
          approvedBy: leave.approvedByUser?.name || 'Admin',
          approvedAt: leave.approvedAt,
          adminRemarks: leave.adminRemarks,
        });
      });
    });

    return {
      data: approvedLeaves,
      dateMap: dateLeaveMap,
    };
  }

  /**
   * Get leave KPI statistics
   */
  async getLeaveStats(
    actor?: { id: number; roles?: string[] },
    queryUserId?: string,
    scope?: string,
    month?: string,
  ) {
    const qb = this.leaveRepo.createQueryBuilder('l');

    const roles = (actor?.roles ?? []).map((r) => String(r).toUpperCase());
    const isAdmin = roles.includes(RoleCode.ADMIN);
    const isManager =
      roles.includes(RoleCode.STATE_HEAD) ||
      roles.includes(RoleCode.CLUSTER_MANAGER) ||
      roles.includes(RoleCode.BM);

    if (actor?.id) {
      if ((scope === 'all' || queryUserId === 'all') && (isAdmin || isManager)) {
        if (!isAdmin) {
          const teamIds = await this.hierarchyService.getSubordinateIds(
            Number(actor.id),
            false,
          );
          if (!teamIds.length) {
            return {
              data: {
                total: 0,
                pending: 0,
                approved: 0,
                rejected: 0,
                cancelled: 0,
                totalApprovedDays: 0,
              },
            };
          }
          qb.where('l.userId IN (:...teamIds)', { teamIds });
        }
      } else if (
        queryUserId &&
        !isNaN(parseInt(queryUserId, 10)) &&
        (isAdmin || isManager)
      ) {
        const requestedId = parseInt(queryUserId, 10);
        if (!isAdmin) {
          const teamIds = await this.hierarchyService.getSubordinateIds(
            Number(actor.id),
            true,
          );
          if (!teamIds.includes(requestedId)) {
            throw new ForbiddenException(
              'You do not have access to leave stats for this user.',
            );
          }
        }
        qb.where('l.userId = :userId', { userId: requestedId });
      } else {
        qb.where('l.userId = :userId', { userId: Number(actor.id) });
      }
    }

    if (month) {
      qb.andWhere('(l.startDate LIKE :month OR l.endDate LIKE :month)', {
        month: `${month}%`,
      });
    }

    const all = await qb.getMany();

    const pending = all.filter((l) => l.status === LeaveStatus.PENDING).length;
    const approved = all.filter((l) => l.status === LeaveStatus.APPROVED).length;
    const rejected = all.filter((l) => l.status === LeaveStatus.REJECTED).length;
    const cancelled = all.filter((l) => l.status === LeaveStatus.CANCELLED).length;

    const totalApprovedDays = all
      .filter((l) => l.status === LeaveStatus.APPROVED)
      .reduce((sum, l) => sum + (Number(l.totalDays) || 0), 0);

    return {
      data: {
        total: all.length,
        pending,
        approved,
        rejected,
        cancelled,
        totalApprovedDays: parseFloat(totalApprovedDays.toFixed(1)),
      },
    };
  }
}
