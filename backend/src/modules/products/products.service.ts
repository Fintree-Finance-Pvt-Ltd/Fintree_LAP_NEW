import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RoleCode } from '../../common/enums/role.enum';
import { AuditLog } from '../audit/entities/audit-log.entity';
import { User } from '../users/entities/user.entity';
import { CreateProductDto, UpdateProductDto } from './dto/product.dto';
import { Product } from './entities/product.entity';

type Actor = {
  id: number;
  roles?: string[];
};

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(AuditLog)
    private readonly auditLogs: Repository<AuditLog>,
  ) {}

  private normalizeCode(raw: string): string {
    return String(raw || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '');
  }

  private formatProduct(product: Product) {
    return {
      id: Number(product.id),
      name: product.name,
      code: product.code,
      description: product.description ?? null,
      isActive: Boolean(product.isActive),
      status: product.isActive ? 'ACTIVE' : 'INACTIVE',
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    };
  }

  async findAll(search?: string, includeInactive = false) {
    const qb = this.products
      .createQueryBuilder('product')
      .orderBy('product.name', 'ASC');

    if (!includeInactive) {
      qb.where('product.isActive = :isActive', { isActive: true });
    }

    if (search?.trim()) {
      const term = `%${search.trim().toLowerCase()}%`;
      qb.andWhere(
        '(LOWER(product.name) LIKE :term OR LOWER(product.code) LIKE :term OR LOWER(COALESCE(product.description, \'\')) LIKE :term)',
        { term },
      );
    }

    const rows = await qb.getMany();
    return { data: rows.map((p) => this.formatProduct(p)) };
  }

  async getMyProducts(actor: Actor) {
    const user = await this.users.findOne({
      where: { id: Number(actor.id) },
      relations: ['products', 'roles'],
    });

    if (!user) {
      return { data: [] };
    }

    const assignedActive = (user.products ?? [])
      .filter((p) => p.isActive)
      .sort((a, b) => a.name.localeCompare(b.name));

    const roles = (actor.roles ?? user.roles?.map((r) => r.code) ?? []).map((r) =>
      String(r).toUpperCase(),
    );

    // Admins without explicit product assignments can still access all active products.
    if (roles.includes(RoleCode.ADMIN) && assignedActive.length === 0) {
      const allActive = await this.products.find({
        where: { isActive: true },
        order: { name: 'ASC' },
      });
      return { data: allActive.map((p) => this.formatProduct(p)) };
    }

    return { data: assignedActive.map((p) => this.formatProduct(p)) };
  }

  async findOne(id: number) {
    const product = await this.products.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException(`Product #${id} not found.`);
    }
    return { data: this.formatProduct(product) };
  }

  async create(dto: CreateProductDto, actorId?: number) {
    const name = dto.name.trim();
    const code = this.normalizeCode(dto.code);

    const duplicate = await this.products
      .createQueryBuilder('p')
      .where('LOWER(p.name) = LOWER(:name) OR UPPER(p.code) = UPPER(:code)', {
        name,
        code,
      })
      .getOne();

    if (duplicate) {
      throw new ConflictException(
        'A product with this name or code already exists.',
      );
    }

    const saved = await this.products.save(
      this.products.create({
        name,
        code,
        description: dto.description?.trim() || null,
        isActive: dto.isActive ?? true,
      }),
    );

    await this.auditLogs.save(
      this.auditLogs.create({
        action: 'PRODUCT_CREATED',
        entityName: 'products',
        entityId: Number(saved.id),
        createdBy: actorId ?? 0,
        snapshot: {
          id: Number(saved.id),
          name: saved.name,
          code: saved.code,
          isActive: saved.isActive,
        },
      }),
    );

    return {
      message: 'Product created successfully.',
      data: this.formatProduct(saved),
    };
  }

  async update(id: number, dto: UpdateProductDto, actorId?: number) {
    const product = await this.products.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException(`Product #${id} not found.`);
    }

    const nextName = dto.name !== undefined ? dto.name.trim() : product.name;
    const nextCode =
      dto.code !== undefined ? this.normalizeCode(dto.code) : product.code;

    const duplicate = await this.products
      .createQueryBuilder('p')
      .where('(LOWER(p.name) = LOWER(:name) OR UPPER(p.code) = UPPER(:code))', {
        name: nextName,
        code: nextCode,
      })
      .andWhere('p.id != :id', { id })
      .getOne();

    if (duplicate) {
      throw new ConflictException(
        'Another product with this name or code already exists.',
      );
    }

    product.name = nextName;
    product.code = nextCode;
    if (dto.description !== undefined) {
      product.description = dto.description?.trim() || null;
    }
    if (dto.isActive !== undefined) {
      product.isActive = Boolean(dto.isActive);
    }

    const saved = await this.products.save(product);

    await this.auditLogs.save(
      this.auditLogs.create({
        action: 'PRODUCT_UPDATED',
        entityName: 'products',
        entityId: Number(saved.id),
        createdBy: actorId ?? 0,
        snapshot: {
          id: Number(saved.id),
          name: saved.name,
          code: saved.code,
          isActive: saved.isActive,
        },
      }),
    );

    return {
      message: 'Product updated successfully.',
      data: this.formatProduct(saved),
    };
  }

  async toggleStatus(id: number, isActive: boolean, actorId?: number) {
    const product = await this.products.findOne({ where: { id } });
    if (!product) {
      throw new NotFoundException(`Product #${id} not found.`);
    }

    product.isActive = Boolean(isActive);
    const saved = await this.products.save(product);

    await this.auditLogs.save(
      this.auditLogs.create({
        action: saved.isActive ? 'PRODUCT_ACTIVATED' : 'PRODUCT_DEACTIVATED',
        entityName: 'products',
        entityId: Number(saved.id),
        createdBy: actorId ?? 0,
        snapshot: {
          id: Number(saved.id),
          name: saved.name,
          code: saved.code,
          isActive: saved.isActive,
        },
      }),
    );

    return {
      message: `Product ${saved.isActive ? 'activated' : 'deactivated'} successfully.`,
      data: this.formatProduct(saved),
    };
  }
}
