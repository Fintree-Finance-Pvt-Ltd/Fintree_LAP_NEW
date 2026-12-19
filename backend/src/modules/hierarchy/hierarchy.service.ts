import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { RoleCode } from '../../common/enums/role.enum';
import { AuditLog } from '../audit/entities/audit-log.entity';
import { User } from '../users/entities/user.entity';
import {
  CreateCountryDto,
  CreateStateDto,
  ReassignManagerDto,
  UpdateCountryDto,
  UpdateStateDto,
} from './dto/hierarchy.dto';
import { Country } from './entities/country.entity';
import { State } from './entities/state.entity';

export const ALLOWED_REPORTING_MANAGERS: Partial<Record<RoleCode, RoleCode[]>> = {
  [RoleCode.RM]: [RoleCode.BM, RoleCode.CLUSTER_MANAGER],
  [RoleCode.BM]: [RoleCode.CLUSTER_MANAGER, RoleCode.STATE_HEAD],
  [RoleCode.CLUSTER_MANAGER]: [RoleCode.STATE_HEAD],
  [RoleCode.STATE_HEAD]: [RoleCode.ADMIN],
};

export interface HierarchyValidationInput {
  userId?: number;
  roleCode: string;
  countryId?: number | null;
  stateId?: number | null;
  reportingTo?: number | null;
}

@Injectable()
export class HierarchyService {
  constructor(
    @InjectRepository(Country) private readonly countries: Repository<Country>,
    @InjectRepository(State) private readonly states: Repository<State>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly dataSource: DataSource,
  ) {}

  async listCountries(includeInactive = false) {
    const where = includeInactive ? {} : { isActive: true };
    const list = await this.countries.find({
      where,
      order: { name: 'ASC' },
    });
    return list.map((country) => ({
      id: Number(country.id),
      name: country.name,
      code: country.code,
      isActive: country.isActive,
    }));
  }

  async createCountry(dto: CreateCountryDto) {
    const name = dto.name.trim();
    const code = dto.code.trim().toUpperCase();
    const existing = await this.countries.findOne({
      where: [{ name }, { code }],
    });
    if (existing) {
      throw new ConflictException('Country with this name or code already exists.');
    }
    const created = await this.countries.save(
      this.countries.create({
        name,
        code,
        isActive: dto.isActive ?? true,
      }),
    );
    return {
      id: Number(created.id),
      name: created.name,
      code: created.code,
      isActive: created.isActive,
    };
  }

  async updateCountry(id: number, dto: UpdateCountryDto) {
    const country = await this.countries.findOne({ where: { id } });
    if (!country) throw new NotFoundException('Country not found.');

    if (dto.name !== undefined) country.name = dto.name.trim();
    if (dto.code !== undefined) country.code = dto.code.trim().toUpperCase();
    if (dto.isActive !== undefined) country.isActive = dto.isActive;

    const saved = await this.countries.save(country);
    return {
      id: Number(saved.id),
      name: saved.name,
      code: saved.code,
      isActive: saved.isActive,
    };
  }

  async listStates(countryId?: number, includeInactive = false) {
    const qb = this.states
      .createQueryBuilder('state')
      .leftJoinAndSelect('state.country', 'country')
      .orderBy('state.name', 'ASC');

    if (countryId) {
      qb.andWhere('state.countryId = :countryId', { countryId });
    }
    if (!includeInactive) {
      qb.andWhere('state.isActive = :active', { active: true });
    }

    const list = await qb.getMany();
    return list.map((state) => ({
      id: Number(state.id),
      countryId: Number(state.countryId),
      countryName: state.country?.name ?? null,
      name: state.name,
      code: state.code ?? null,
      isActive: state.isActive,
    }));
  }

  async createState(dto: CreateStateDto) {
    const country = await this.countries.findOne({ where: { id: dto.countryId } });
    if (!country) throw new NotFoundException('Country not found.');

    const name = dto.name.trim();
    const existing = await this.states.findOne({
      where: { countryId: dto.countryId, name },
    });
    if (existing) {
      throw new ConflictException('State already exists in this country.');
    }

    const saved = await this.states.save(
      this.states.create({
        countryId: dto.countryId,
        name,
        code: dto.code?.trim().toUpperCase() || null,
        isActive: dto.isActive ?? true,
      }),
    );

    return {
      id: Number(saved.id),
      countryId: Number(saved.countryId),
      countryName: country.name,
      name: saved.name,
      code: saved.code ?? null,
      isActive: saved.isActive,
    };
  }

  async updateState(id: number, dto: UpdateStateDto) {
    const state = await this.states.findOne({ where: { id } });
    if (!state) throw new NotFoundException('State not found.');

    if (dto.countryId !== undefined) {
      const country = await this.countries.findOne({ where: { id: dto.countryId } });
      if (!country) throw new NotFoundException('Target country not found.');
      state.countryId = dto.countryId;
    }
    if (dto.name !== undefined) state.name = dto.name.trim();
    if (dto.code !== undefined) state.code = dto.code.trim().toUpperCase() || null;
    if (dto.isActive !== undefined) state.isActive = dto.isActive;

    const saved = await this.states.save(state);
    return {
      id: Number(saved.id),
      countryId: Number(saved.countryId),
      name: saved.name,
      code: saved.code ?? null,
      isActive: saved.isActive,
    };
  }

  async getEligibleReportingManagers(params: {
    roleCode: string;
    stateId?: number;
    countryId?: number;
    excludeUserId?: number;
  }) {
    const roleCode = params.roleCode.trim().toUpperCase() as RoleCode;
    const allowedManagerRoles = ALLOWED_REPORTING_MANAGERS[roleCode];
    if (!allowedManagerRoles?.length) {
      return [];
    }

    const qb = this.users
      .createQueryBuilder('u')
      .innerJoinAndSelect('u.roles', 'r')
      .leftJoinAndSelect('u.state', 'state')
      .leftJoinAndSelect('u.country', 'country')
      .where('u.isActive = :active', { active: true })
      .andWhere('r.code IN (:...roleCodes)', { roleCodes: allowedManagerRoles })
      .orderBy('u.name', 'ASC');

    const includesOnlyStateRoles = !allowedManagerRoles.includes(RoleCode.ADMIN);
    if (params.stateId && includesOnlyStateRoles) {
      qb.andWhere('u.stateId = :stateId', { stateId: params.stateId });
    } else if (params.countryId && includesOnlyStateRoles) {
      qb.andWhere('u.countryId = :countryId', { countryId: params.countryId });
    }

    if (params.excludeUserId) {
      qb.andWhere('u.id != :excludeUserId', { excludeUserId: params.excludeUserId });
    }

    const managers = await qb.getMany();
    return managers.map((manager) => ({
      id: Number(manager.id),
      name: manager.name,
      mobile: manager.mobile,
      roleCode: manager.roles?.[0]?.code ?? null,
      roleName: manager.roles?.[0]?.name ?? null,
      countryId: manager.countryId ? Number(manager.countryId) : null,
      countryName: manager.country?.name ?? null,
      stateId: manager.stateId ? Number(manager.stateId) : null,
      stateName: manager.state?.name ?? null,
    }));
  }

  async validateHierarchyAssignment(input: HierarchyValidationInput): Promise<{
    countryId: number | null;
    stateId: number | null;
    reportingTo: number | null;
  }> {
    const roleCode = input.roleCode.trim().toUpperCase() as RoleCode;
    let countryId = input.countryId ? Number(input.countryId) : null;
    let stateId = input.stateId ? Number(input.stateId) : null;
    const reportingTo = input.reportingTo ? Number(input.reportingTo) : null;

    if (stateId) {
      const state = await this.states.findOne({ where: { id: stateId } });
      if (!state) throw new NotFoundException('Selected state was not found.');
      if (countryId && Number(state.countryId) !== countryId) {
        throw new BadRequestException('Selected state does not belong to the selected country.');
      }
      countryId = Number(state.countryId);
    } else if (countryId) {
      const country = await this.countries.findOne({ where: { id: countryId } });
      if (!country) throw new NotFoundException('Selected country was not found.');
    }

    const requiresState = [
      RoleCode.STATE_HEAD,
      RoleCode.CLUSTER_MANAGER,
      RoleCode.BM,
      RoleCode.RM,
    ].includes(roleCode);

    if (requiresState && (!countryId || !stateId)) {
      throw new BadRequestException(
        `Country and State are required for role ${roleCode.replaceAll('_', ' ')}.`,
      );
    }

    const requiresReportingManager = [
      RoleCode.CLUSTER_MANAGER,
      RoleCode.BM,
      RoleCode.RM,
    ].includes(roleCode);

    if (requiresReportingManager && !reportingTo) {
      const allowed = ALLOWED_REPORTING_MANAGERS[roleCode] ?? [];
      throw new BadRequestException(
        `${roleCode.replaceAll('_', ' ')} must report to: ${allowed.join(' or ')}.`,
      );
    }

    if (reportingTo) {
      if (input.userId && Number(input.userId) === reportingTo) {
        throw new BadRequestException('A user cannot report to themselves.');
      }

      const manager = await this.users.findOne({
        where: { id: reportingTo },
        relations: ['roles'],
      });
      if (!manager) {
        throw new NotFoundException('Selected reporting manager was not found.');
      }
      if (!manager.isActive) {
        throw new BadRequestException('Selected reporting manager is inactive.');
      }

      const allowedRoles = ALLOWED_REPORTING_MANAGERS[roleCode];
      if (allowedRoles?.length) {
        const managerRoles = manager.roles?.map((r) => r.code as RoleCode) ?? [];
        const hasValidManagerRole = managerRoles.some((code) => allowedRoles.includes(code));
        if (!hasValidManagerRole) {
          throw new BadRequestException(
            `${roleCode.replaceAll('_', ' ')} can only report to: ${allowedRoles.join(' or ')}.`,
          );
        }
      }

      const managerIsAdmin = manager.roles?.some((r) => r.code === RoleCode.ADMIN);
      if (requiresState && !managerIsAdmin && stateId && Number(manager.stateId) !== stateId) {
        throw new BadRequestException(
          'Reporting manager must belong to the same state.',
        );
      }

      if (input.userId) {
        const descendants = await this.getSubordinateIds(input.userId, true);
        if (descendants.includes(reportingTo)) {
          throw new BadRequestException(
            'Circular reporting hierarchy is not allowed.',
          );
        }
      }
    }

    return { countryId, stateId, reportingTo };
  }

  async getSubordinateIds(userId: number, includeSelf = true): Promise<number[]> {
    const rows: Array<{ id: number | string }> = await this.dataSource.query(
      `
      WITH RECURSIVE team AS (
        SELECT id, reporting_to
        FROM users
        WHERE id = ?
        UNION ALL
        SELECT u.id, u.reporting_to
        FROM users u
        INNER JOIN team t ON u.reporting_to = t.id
      )
      SELECT id FROM team
      `,
      [userId],
    );

    const ids = rows.map((row) => Number(row.id));
    if (!includeSelf) {
      return ids.filter((id) => id !== Number(userId));
    }
    return ids;
  }

  async getHierarchyTree(countryId?: number, stateId?: number) {
    const countries = await this.countries.find({
      where: countryId ? { id: countryId } : {},
      order: { name: 'ASC' },
    });
    const states = await this.states.find({
      where: {
        ...(countryId ? { countryId } : {}),
        ...(stateId ? { id: stateId } : {}),
      },
      order: { name: 'ASC' },
    });

    const usersQb = this.users
      .createQueryBuilder('u')
      .leftJoinAndSelect('u.roles', 'r')
      .orderBy('u.name', 'ASC');
    if (countryId) usersQb.andWhere('u.countryId = :countryId', { countryId });
    if (stateId) usersQb.andWhere('u.stateId = :stateId', { stateId });
    const allUsers = await usersQb.getMany();

    const serializeUser = (u: User) => ({
      id: Number(u.id),
      name: u.name,
      mobile: u.mobile,
      email: u.email ?? null,
      roleCode: u.roles?.[0]?.code ?? null,
      roleCodes: (u.roles ?? []).map((r) => String(r.code).toUpperCase()),
      roleName: u.roles?.[0]?.name ?? null,
      reportingTo: u.reportingTo ? Number(u.reportingTo) : null,
      countryId: u.countryId ? Number(u.countryId) : null,
      stateId: u.stateId ? Number(u.stateId) : null,
      location: u.location ?? null,
      isActive: u.isActive,
    });

    const userNodes = allUsers.map(serializeUser);
    const hasRole = (node: ReturnType<typeof serializeUser>, role: RoleCode) =>
      node.roleCodes.includes(String(role).toUpperCase());

    const buildBmNode = (bm: ReturnType<typeof serializeUser>) => ({
      ...bm,
      rms: userNodes.filter((u) => hasRole(u, RoleCode.RM) && u.reportingTo === bm.id),
    });

    const buildClusterNode = (cm: ReturnType<typeof serializeUser>) => ({
      ...cm,
      branchManagers: userNodes
        .filter((u) => hasRole(u, RoleCode.BM) && u.reportingTo === cm.id)
        .map(buildBmNode),
      directRms: userNodes.filter(
        (u) => hasRole(u, RoleCode.RM) && u.reportingTo === cm.id,
      ),
    });

    return countries.map((country) => {
      const countryStates = states.filter(
        (s) => Number(s.countryId) === Number(country.id),
      );
      return {
        id: Number(country.id),
        name: country.name,
        code: country.code,
        isActive: country.isActive,
        states: countryStates.map((state) => {
          const stateUsers = userNodes.filter(
            (u) => u.stateId === Number(state.id),
          );
          const stateHeads = stateUsers.filter((u) =>
            hasRole(u, RoleCode.STATE_HEAD),
          );
          const stateHeadIds = new Set(stateHeads.map((sh) => sh.id));

          const assignedIds = new Set<number>();
          const formattedStateHeads = stateHeads.map((sh) => {
            assignedIds.add(sh.id);
            const clusterManagers = stateUsers
              .filter(
                (u) =>
                  hasRole(u, RoleCode.CLUSTER_MANAGER) &&
                  u.reportingTo === sh.id,
              )
              .map((cm) => {
                assignedIds.add(cm.id);
                const node = buildClusterNode(cm);
                node.branchManagers.forEach((bm) => {
                  assignedIds.add(bm.id);
                  bm.rms.forEach((rm) => assignedIds.add(rm.id));
                });
                node.directRms.forEach((rm) => assignedIds.add(rm.id));
                return node;
              });

            const directBranchManagers = stateUsers
              .filter(
                (u) =>
                  hasRole(u, RoleCode.BM) &&
                  u.reportingTo === sh.id &&
                  stateHeadIds.has(sh.id),
              )
              .map((bm) => {
                assignedIds.add(bm.id);
                const node = buildBmNode(bm);
                node.rms.forEach((rm) => assignedIds.add(rm.id));
                return node;
              });

            return {
              ...sh,
              clusterManagers,
              directBranchManagers,
            };
          });

          const unassignedUsers = stateUsers.filter((u) => !assignedIds.has(u.id));

          return {
            id: Number(state.id),
            name: state.name,
            code: state.code ?? null,
            isActive: state.isActive,
            stateHeads: formattedStateHeads,
            unassignedUsers,
          };
        }),
      };
    });
  }

  async getTeamForUser(userId: number) {
    const ids = await this.getSubordinateIds(userId, true);
    if (!ids.length) return [];

    const members = await this.users
      .createQueryBuilder('u')
      .leftJoinAndSelect('u.roles', 'r')
      .leftJoinAndSelect('u.country', 'country')
      .leftJoinAndSelect('u.state', 'state')
      .leftJoinAndSelect('u.manager', 'manager')
      .where('u.id IN (:...ids)', { ids })
      .orderBy('u.name', 'ASC')
      .getMany();

    return members.map((u) => ({
      id: Number(u.id),
      name: u.name,
      mobile: u.mobile,
      email: u.email ?? null,
      roleCode: u.roles?.[0]?.code ?? null,
      roleName: u.roles?.[0]?.name ?? null,
      countryName: u.country?.name ?? null,
      stateName: u.state?.name ?? null,
      reportingTo: u.reportingTo ? Number(u.reportingTo) : null,
      managerName: u.manager?.name ?? null,
      isSelf: Number(u.id) === Number(userId),
      isActive: u.isActive,
    }));
  }

  async reassignReportingManager(
    dto: ReassignManagerDto,
    actorId: number,
  ) {
    const fromManagerId = Number(dto.fromManagerId);
    const toManagerId = Number(dto.toManagerId);

    if (fromManagerId === toManagerId) {
      throw new BadRequestException(
        'Outgoing manager and new reporting manager must be different.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const userRepo = manager.getRepository(User);
      const auditRepo = manager.getRepository(AuditLog);

      const fromManager = await userRepo.findOne({
        where: { id: fromManagerId },
        relations: ['roles'],
      });
      if (!fromManager) {
        throw new NotFoundException('Outgoing manager not found.');
      }

      const toManager = await userRepo.findOne({
        where: { id: toManagerId },
        relations: ['roles'],
      });
      if (!toManager || !toManager.isActive) {
        throw new NotFoundException('New reporting manager was not found or is inactive.');
      }

      const subordinates = await userRepo.find({
        where: { reportingTo: fromManagerId },
        relations: ['roles'],
      });

      const toManagerRoles = (toManager.roles ?? []).map((r) => r.code as RoleCode);
      const toManagerIsAdmin = toManagerRoles.includes(RoleCode.ADMIN);

      for (const sub of subordinates) {
        const subRoleCode = sub.roles?.[0]?.code as RoleCode | undefined;
        if (subRoleCode && ALLOWED_REPORTING_MANAGERS[subRoleCode]) {
          const allowed = ALLOWED_REPORTING_MANAGERS[subRoleCode]!;
          if (!toManagerRoles.some((code) => allowed.includes(code))) {
            throw new BadRequestException(
              `Cannot reassign ${sub.name} (${subRoleCode}): new manager must have role ${allowed.join(' or ')}.`,
            );
          }
        }
        if (
          !toManagerIsAdmin &&
          sub.stateId &&
          toManager.stateId &&
          Number(sub.stateId) !== Number(toManager.stateId)
        ) {
          throw new BadRequestException(
            `Cannot reassign ${sub.name}: new manager must belong to the same state.`,
          );
        }
        if (Number(sub.id) === toManagerId) {
          throw new BadRequestException('Cannot assign a subordinate as their own manager.');
        }
      }

      const subordinateIds = subordinates.map((s) => Number(s.id));
      if (subordinateIds.length > 0) {
        await userRepo
          .createQueryBuilder()
          .update(User)
          .set({ reportingTo: toManagerId, updatedBy: actorId })
          .where('reporting_to = :fromManagerId', { fromManagerId })
          .execute();
      }

      await manager.query(
        `UPDATE user_unlock_requests SET approver_id = ? WHERE approver_id = ? AND status = 'PENDING'`,
        [toManagerId, fromManagerId],
      );

      await manager.query(
        `UPDATE applications SET assigned_to = ? WHERE assigned_to = ? AND status NOT IN ('REJECTED', 'DISBURSED', 'CLOSED')`,
        [toManagerId, fromManagerId],
      );

      if (dto.deactivateOldManager) {
        fromManager.isActive = false;
        fromManager.updatedBy = actorId;
        await userRepo.save(fromManager);
      }

      await auditRepo.save(
        auditRepo.create({
          action: 'MANAGER_REASSIGNED',
          entityName: 'users',
          entityId: toManagerId,
          createdBy: actorId,
          snapshot: {
            fromManagerId,
            fromManagerName: fromManager.name,
            toManagerId,
            toManagerName: toManager.name,
            reassignedCount: subordinateIds.length,
            reassignedUserIds: subordinateIds,
            deactivatedOldManager: Boolean(dto.deactivateOldManager),
            reason: dto.reason?.trim() || null,
          },
        }),
      );

      return {
        message: `Reassigned ${subordinateIds.length} reporting member(s) from ${fromManager.name} to ${toManager.name}.`,
        data: {
          fromManagerId,
          toManagerId,
          reassignedCount: subordinateIds.length,
          reassignedUserIds: subordinateIds,
          deactivatedOldManager: Boolean(dto.deactivateOldManager),
        },
      };
    });
  }
}
