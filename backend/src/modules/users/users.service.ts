import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, Repository } from "typeorm";
import * as bcrypt from "bcrypt";

import { User } from "./entities/user.entity";
import { Role } from "../roles/entities/role.entity";
import { Partner, PartnerStatus } from "../partners/entities/partner.entity";
import { Product } from "../products/entities/product.entity";
import { AuditLog } from "../audit/entities/audit-log.entity";
import { HierarchyService } from "../hierarchy/hierarchy.service";
import { CreateUserDto, UpdateUserDto } from "./dto/user.dto";

export function normalizeMobileNumber(raw?: string | null): string {
  const digits = String(raw ?? "").replace(/[^\d]/g, "");
  if (digits.length < 10 || digits.length > 15) {
    throw new BadRequestException("Mobile number must contain 10 to 15 digits.");
  }
  return digits;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,

    @InjectRepository(Partner)
    private readonly partnerRepository: Repository<Partner>,

    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,

    private readonly hierarchyService: HierarchyService,
  ) {}

  private async resolveProducts(
    productIds?: number[],
    repo: Repository<Product> = this.productRepository,
  ): Promise<Product[]> {
    const cleanIds = [
      ...new Set(
        (productIds ?? [])
          .map((id) => Number(id))
          .filter((id) => Number.isInteger(id) && id > 0),
      ),
    ];
    if (!cleanIds.length) return [];

    const found = await repo.find({
      where: { id: In(cleanIds), isActive: true },
      order: { name: "ASC" },
    });

    if (found.length !== cleanIds.length) {
      throw new NotFoundException("One or more selected active products were not found.");
    }

    return found;
  }

  async findAll(includeInactive = false) {
    const qb = this.userRepository
      .createQueryBuilder("user")
      .leftJoinAndSelect("user.roles", "role")
      .leftJoinAndSelect("user.country", "country")
      .leftJoinAndSelect("user.state", "state")
      .leftJoinAndSelect("user.manager", "manager")
      .leftJoinAndSelect("manager.roles", "managerRole")
      .leftJoinAndSelect("user.products", "product")
      .orderBy("user.id", "DESC");

    if (!includeInactive) {
      qb.where("user.isActive = :isActive", { isActive: true });
    }

    const users = await qb.getMany();
    return users.map((user) => this.formatUser(user));
  }

  async getAccessList() {
    const users = await this.userRepository.find({
      relations: ["roles", "country", "state", "manager", "manager.roles", "products"],
      where: { isActive: true },
      order: { name: "ASC" },
    });

    return users.map((user) => this.formatUser(user));
  }

  async createUser(payload: CreateUserDto) {
    const name = payload.name?.trim();
    const mobile = normalizeMobileNumber(payload.mobile);
    const email = payload.email?.trim().toLowerCase() || null;
    const password = payload.password;
    const location = payload.location?.trim() || null;
    const partnerId = payload.partnerId ? Number(payload.partnerId) : null;

    if (!name || !password) {
      throw new BadRequestException("Name, mobile number and password are required.");
    }

    if (password.length < 8) {
      throw new BadRequestException("Password must contain at least 8 characters.");
    }

    const existingByMobile = await this.userRepository.findOne({
      where: { mobile },
    });
    if (existingByMobile) {
      throw new ConflictException("A user with this mobile number already exists.");
    }

    if (email) {
      const existingByEmail = await this.userRepository
        .createQueryBuilder("user")
        .where("LOWER(TRIM(user.email)) = LOWER(:email)", { email })
        .getOne();

      if (existingByEmail) {
        throw new ConflictException("A user with this email already exists.");
      }
    }

    const selectedRole = await this.resolveRole(payload.roleId, payload.role);
    if (!selectedRole) {
      throw new NotFoundException("Selected role was not found.");
    }

    let selectedPartner: Partner | null = null;
    if (partnerId) {
      selectedPartner = await this.partnerRepository.findOne({
        where: { id: partnerId, status: PartnerStatus.ACTIVE },
      });
      if (!selectedPartner) {
        throw new NotFoundException("Selected active partner was not found.");
      }
    }

    const hierarchy = await this.hierarchyService.validateHierarchyAssignment({
      roleCode: selectedRole.code,
      countryId: payload.countryId,
      stateId: payload.stateId,
      reportingTo: payload.reportingTo,
    });

    const selectedProducts = await this.resolveProducts(payload.productIds);

    const passwordHash = await bcrypt.hash(password, 12);

    const newUser = this.userRepository.create({
      name,
      mobile,
      email,
      passwordHash,
      location: location ?? null,
      partnerId: selectedPartner ? Number(selectedPartner.id) : null,
      countryId: hierarchy.countryId,
      stateId: hierarchy.stateId,
      reportingTo: hierarchy.reportingTo,
      isActive: true,
      roles: [selectedRole],
      products: selectedProducts,
    });

    const savedUser = await this.userRepository.save(newUser);

    const createdUser = await this.userRepository.findOne({
      where: { id: savedUser.id },
      relations: ["roles", "country", "state", "manager", "manager.roles", "products"],
    });

    if (!createdUser) {
      throw new NotFoundException("Created user could not be loaded.");
    }

    return {
      ...this.formatUser(createdUser),
      ...(selectedPartner
        ? {
            partner: {
              id: Number(selectedPartner.id),
              name: selectedPartner.name,
              code: selectedPartner.code,
            },
          }
        : {}),
    };
  }

  async updateUser(userId: number, payload: UpdateUserDto, actorId?: number) {
    const name = payload.name?.trim();
    const email =
      payload.email === undefined
        ? undefined
        : payload.email?.trim().toLowerCase() || null;
    const location =
      payload.location === undefined
        ? undefined
        : payload.location?.trim() || null;
    const roleId = Number(payload.roleId);
    const password = payload.password?.trim();

    if (!name || !Number.isInteger(roleId) || roleId <= 0) {
      throw new BadRequestException("Name and role are required.");
    }

    return this.userRepository.manager.transaction(async (manager) => {
      const userRepository = manager.getRepository(User);
      const roleRepository = manager.getRepository(Role);

      const user = await userRepository.findOne({
        where: { id: userId },
        relations: { roles: true, products: true },
      });

      if (!user) {
        throw new NotFoundException("User not found.");
      }

      if (!user.isActive) {
        throw new BadRequestException("Inactive users cannot be updated.");
      }

      const nextMobile = payload.mobile
        ? normalizeMobileNumber(payload.mobile)
        : user.mobile;

      if (nextMobile !== user.mobile) {
        const duplicateMobileUser = await userRepository
          .createQueryBuilder("existingUser")
          .select(["existingUser.id"])
          .where("existingUser.mobile = :mobile", { mobile: nextMobile })
          .andWhere("existingUser.id != :userId", { userId })
          .getOne();

        if (duplicateMobileUser) {
          throw new ConflictException("A user with this mobile number already exists.");
        }
      }

      const nextEmail = email === undefined ? user.email ?? null : email;

      if (nextEmail) {
        const duplicateEmailUser = await userRepository
          .createQueryBuilder("existingUser")
          .select(["existingUser.id"])
          .where("LOWER(existingUser.email) = LOWER(:email)", { email: nextEmail })
          .andWhere("existingUser.id != :userId", { userId })
          .getOne();

        if (duplicateEmailUser) {
          throw new ConflictException("A user with this email already exists.");
        }
      }

      const selectedRole = await roleRepository.findOne({ where: { id: roleId } });
      if (!selectedRole) {
        throw new NotFoundException("Selected role was not found.");
      }

      const hierarchy = await this.hierarchyService.validateHierarchyAssignment({
        userId,
        roleCode: selectedRole.code,
        countryId:
          payload.countryId !== undefined ? payload.countryId : user.countryId,
        stateId: payload.stateId !== undefined ? payload.stateId : user.stateId,
        reportingTo:
          payload.reportingTo !== undefined
            ? payload.reportingTo
            : user.reportingTo,
      });

      if (payload.partnerId !== undefined) {
        if (payload.partnerId) {
          const selectedPartner = await manager.getRepository(Partner).findOne({
            where: { id: Number(payload.partnerId), status: PartnerStatus.ACTIVE },
          });
          if (!selectedPartner) {
            throw new NotFoundException("Selected active partner was not found.");
          }
          user.partnerId = Number(selectedPartner.id);
        } else {
          user.partnerId = null;
        }
      }

      const previousReportingTo = user.reportingTo ? Number(user.reportingTo) : null;

      user.name = name;
      user.mobile = nextMobile;
      user.email = nextEmail;
      if (location !== undefined) {
        user.location = location;
      }
      user.countryId = hierarchy.countryId;
      user.stateId = hierarchy.stateId;
      user.reportingTo = hierarchy.reportingTo;
      user.roles = [selectedRole];
      if (payload.productIds !== undefined) {
        user.products = await this.resolveProducts(
          payload.productIds,
          manager.getRepository(Product),
        );
      }
      if (actorId) {
        user.updatedBy = actorId;
      }

      if (password) {
        user.passwordHash = await bcrypt.hash(password, 12);
      }

      await userRepository.save(user);

      if (previousReportingTo !== hierarchy.reportingTo) {
        await manager.getRepository(AuditLog).save(
          manager.getRepository(AuditLog).create({
            action: "REPORTING_MANAGER_CHANGED",
            entityName: "users",
            entityId: Number(userId),
            createdBy: actorId ?? Number(userId),
            snapshot: {
              userId: Number(userId),
              userName: user.name,
              previousReportingTo,
              newReportingTo: hierarchy.reportingTo,
            },
          }),
        );
      }

      const updatedUser = await userRepository.findOne({
        where: { id: userId },
        relations: ["roles", "country", "state", "manager", "manager.roles", "products"],
      });

      if (!updatedUser) {
        throw new NotFoundException("Updated user could not be loaded.");
      }

      return this.formatUser(updatedUser);
    });
  }

  async deleteUser(userId: number, actorId?: number) {
    return this.toggleUserStatus(userId, false, actorId);
  }

  async toggleUserStatus(userId: number, isActive: boolean, actorId?: number) {
    return this.userRepository.manager.transaction(async (manager) => {
      const userRepository = manager.getRepository(User);

      const user = await userRepository.findOne({
        where: { id: userId },
        relations: { roles: true, products: true },
      });

      if (!user) {
        throw new NotFoundException(`User with ID ${userId} was not found.`);
      }

      if (actorId && Number(actorId) === Number(userId) && !isActive) {
        throw new BadRequestException("You cannot deactivate your own account.");
      }

      user.isActive = Boolean(isActive);
      if (actorId) {
        user.updatedBy = actorId;
      }
      await userRepository.save(user);

      await manager.getRepository(AuditLog).save(
        manager.getRepository(AuditLog).create({
          action: isActive ? "USER_REACTIVATED" : "USER_DEACTIVATED",
          entityName: "users",
          entityId: Number(user.id),
          createdBy: actorId ?? Number(user.id),
          snapshot: {
            userId: Number(user.id),
            name: user.name,
            mobile: user.mobile,
            isActive: user.isActive,
          },
        }),
      );

      return {
        id: Number(user.id),
        name: user.name,
        mobile: user.mobile,
        email: user.email ?? null,
        isActive: user.isActive,
        status: user.isActive ? "Active" : "Inactive",
        deactivated: !user.isActive,
      };
    });
  }

  async getUsersWithRolePermissions(includeInactive = false) {
    const qb = this.userRepository
      .createQueryBuilder("user")
      .leftJoinAndSelect("user.roles", "role")
      .leftJoinAndSelect("role.permissions", "permission")
      .leftJoinAndSelect("user.country", "country")
      .leftJoinAndSelect("user.state", "state")
      .leftJoinAndSelect("user.manager", "manager")
      .leftJoinAndSelect("manager.roles", "managerRole")
      .leftJoinAndSelect("user.products", "product")
      .orderBy("user.id", "DESC")
      .addOrderBy("role.name", "ASC")
      .addOrderBy("permission.name", "ASC");

    if (!includeInactive) {
      qb.where("user.isActive = :isActive", { isActive: true });
    }

    const users = await qb.getMany();

    return users.map((user) => {
      const assignedRole = user.roles?.[0] ?? null;

      const permissionMap = new Map<
        number,
        { id: number; code: string; name: string }
      >();

      for (const role of user.roles ?? []) {
        for (const permission of role.permissions ?? []) {
          permissionMap.set(Number(permission.id), {
            id: Number(permission.id),
            code: permission.code,
            name: permission.name,
          });
        }
      }

      return {
        userId: Number(user.id),
        name: user.name,
        mobile: user.mobile,
        email: user.email ?? null,
        location: user.location || "",
        partnerId:
          user.partnerId !== null && user.partnerId !== undefined
            ? Number(user.partnerId)
            : null,
        countryId: user.countryId ? Number(user.countryId) : null,
        countryName: user.country?.name ?? null,
        stateId: user.stateId ? Number(user.stateId) : null,
        stateName: user.state?.name ?? null,
        reportingTo: user.reportingTo ? Number(user.reportingTo) : null,
        managerName: user.manager?.name ?? null,
        managerRoleCode: user.manager?.roles?.[0]?.code ?? null,
        isActive: Boolean(user.isActive),
        isLoginLocked: Boolean(user.isLoginLocked),
        lockedReason: user.lockedReason ?? null,
        status: user.isActive ? "Active" : "Inactive",
        role: assignedRole
          ? {
              id: Number(assignedRole.id),
              code: assignedRole.code,
              name: assignedRole.name,
            }
          : null,
        products: (user.products ?? []).map((product) => ({
          id: Number(product.id),
          name: product.name,
          code: product.code,
          isActive: Boolean(product.isActive),
        })),
        productIds: (user.products ?? []).map((product) => Number(product.id)),
        permissions: Array.from(permissionMap.values()).sort((first, second) =>
          first.name.localeCompare(second.name),
        ),
      };
    });
  }

  private async resolveRole(roleId?: number, roleInput?: string) {
    if (roleId) {
      return this.roleRepository.findOne({ where: { id: Number(roleId) } });
    }

    const raw = roleInput?.trim();
    if (!raw) {
      throw new BadRequestException("Role is required.");
    }

    const normalizedCode = raw.toUpperCase().replace(/\s+/g, "_");
    return this.roleRepository
      .createQueryBuilder("role")
      .where("UPPER(role.code) = :code", { code: normalizedCode })
      .orWhere("LOWER(role.name) = LOWER(:name)", { name: raw })
      .getOne();
  }

  async saveOwnSelfie(userId: number, filePath: string) {
    const user = await this.userRepository.findOne({
      where: { id: Number(userId) },
    });
    if (!user) {
      throw new NotFoundException("User not found.");
    }
    if (user.selfieUrl) {
      throw new ConflictException(
        "Your baseline selfie is already registered. Ask Admin to reset it if re-capture is needed.",
      );
    }

    user.selfieUrl = filePath;
    user.selfieCapturedAt = new Date();
    user.updatedBy = Number(userId);
    const saved = await this.userRepository.save(user);

    return {
      selfieUrl: saved.selfieUrl,
      selfieCapturedAt: saved.selfieCapturedAt,
    };
  }

  async resetUserSelfie(userId: number, actorId?: number) {
    const user = await this.userRepository.findOne({
      where: { id: Number(userId) },
    });
    if (!user) {
      throw new NotFoundException("User not found.");
    }

    user.selfieUrl = null;
    user.selfieCapturedAt = null;
    user.updatedBy = actorId;
    await this.userRepository.save(user);

    return { userId: Number(user.id), reset: true };
  }

  private formatUser(user: User) {
    const primaryRole = user.roles?.[0] ?? null;
    return {
      id: Number(user.id),
      name: user.name,
      mobile: user.mobile,
      email: user.email ?? null,
      role:
        user.roles?.map((role) => role.name).join(", ") || "Not Assigned",
      roleId: primaryRole ? Number(primaryRole.id) : null,
      roleCode: primaryRole?.code ?? null,
      roles:
        user.roles?.map((role) => ({
          id: Number(role.id),
          code: role.code,
          name: role.name,
        })) ?? [],
      location: user.location || null,
      countryId: user.countryId ? Number(user.countryId) : null,
      countryName: user.country?.name ?? null,
      stateId: user.stateId ? Number(user.stateId) : null,
      stateName: user.state?.name ?? null,
      reportingTo: user.reportingTo ? Number(user.reportingTo) : null,
      managerName: user.manager?.name ?? null,
      managerRoleCode: user.manager?.roles?.[0]?.code ?? null,
      partnerId:
        user.partnerId !== null && user.partnerId !== undefined
          ? Number(user.partnerId)
          : null,
      isActive: Boolean(user.isActive),
      isLoginLocked: Boolean(user.isLoginLocked),
      lockedReason: user.lockedReason ?? null,
      selfieUrl: user.selfieUrl ?? null,
      selfieCapturedAt: user.selfieCapturedAt ?? null,
      status: user.isActive ? "Active" : "Inactive",
      products: (user.products ?? []).map((product) => ({
        id: Number(product.id),
        name: product.name,
        code: product.code,
        isActive: Boolean(product.isActive),
      })),
      productIds: (user.products ?? []).map((product) => Number(product.id)),
    };
  }
}
