import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { DataSource, Like, Repository, SelectQueryBuilder } from "typeorm";
import { PERMISSIONS } from "../../common/constants/permissions.constant";
import { ApplicationStage } from "../../common/enums/application-stage.enum";
import { ApplicationStatus } from "../../common/enums/application-status.enum";
import { CustomerType } from "../../common/enums/customer-profile.enum";
import { DocumentType } from "../../common/enums/document-type.enum";
import { WorkflowAction } from "../../common/enums/workflow-action.enum";
import { WorkflowLogAction } from "../../common/enums/workflow-log-action.enum";
import { createReferenceNumber } from "../../common/utils/reference-number.util";
import { AuditLog } from "../audit/entities/audit-log.entity";
import { CustomerProfile } from "../customer-profiles/entities/customer-profile.entity";
import { Document } from "../documents/entities/document.entity";
import { DocumentsService } from "../documents/documents.service";
import { HierarchyService } from "../hierarchy/hierarchy.service";
import { Product } from "../products/entities/product.entity";
import { Partner, PartnerStatus } from "../partners/entities/partner.entity";
import { User } from "../users/entities/user.entity";
import { RoleCode } from "../../common/enums/role.enum";

import { Visit } from "../visits/entities/visit.entity";
import { WorkflowHistory } from "../workflow/entities/workflow-history.entity";
import { WorkflowLog } from "../workflow/entities/workflow-log.entity";
import { Workflow } from "../workflow/entities/workflow.entity";
import { Application } from "./entities/application.entity";
import { WorkflowTransitionService } from "../workflow/workflow-transition.service";

export type Actor = { id: number; roles: string[]; permissions: string[] };

type MisReportQuery = {
  page?: string | number;
  limit?: string | number;
  hubId?: string | number;
  spokeId?: string | number;
  productId?: string | number;
  rmId?: string | number;
  partnerId?: string | number;
  countryId?: string | number;
  stateId?: string | number;
  fromDate?: string;
  toDate?: string;
  stage?: string;
  status?: string;
  search?: string;
};

type MisCaseRaw = {
  id: string | number;
  leadId: string | null;
  applicant: string | null;
  mobile: string | null;
  pan: string | null;
  amount: string | number | null;
  stage: string | null;
  status: string | null;
  bmRemarks: string | null;
  bmDecidedAt: Date | string | null;
  sentToPartnerAt: Date | string | null;
  createdAt: Date | string | null;
  updatedAt: Date | string | null;
  profile: string | null;
  property: string | null;
  city: string | null;
  rmId: string | number | null;
  rmName: string | null;
  partnerId: string | number | null;
  partnerName: string | null;
  productId: string | number | null;
  productName: string | null;
  productCode: string | null;
  spokeId: string | number | null;
  spoke: string | null;
  hubId: string | number | null;
  hub: string | null;
  source: string | null;
  visitCount: string | number | null;
  documentCount: string | number | null;
};

type MisStageRaw = {
  stage: string | null;
  count: string | number;
};

type MisMetricsRaw = {
  leads: string | number;
  logins: string | number;
  rmWorkingCount: string | number;
  bmPendingCount: string | number;
  bmQueryCount: string | number;
  bmApprovedCount: string | number;
  bmApprovedAmount: string | number;
  bmRejectedCount: string | number;
  staleCount: string | number;
};

@Injectable()
export class ApplicationsService {
  constructor(
    @InjectRepository(Application)
    private readonly applications: Repository<Application>,
    @InjectRepository(Visit) private readonly visits: Repository<Visit>,
    @InjectRepository(Document)
    private readonly documents: Repository<Document>,
    @InjectRepository(WorkflowHistory)
    private readonly history: Repository<WorkflowHistory>,
    @InjectRepository(Workflow)
    private readonly workflows: Repository<Workflow>,
    @InjectRepository(WorkflowLog)
    private readonly workflowLogs: Repository<WorkflowLog>,
    @InjectRepository(CustomerProfile)
    private readonly profiles: Repository<CustomerProfile>,
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly workflowTransitions: WorkflowTransitionService,
    private readonly documentsService: DocumentsService,
    private readonly hierarchyService: HierarchyService,
  ) {}

  private isWorkflowLogAction(value: string): value is WorkflowLogAction {
    return Object.values(WorkflowLogAction).includes(
      value as WorkflowLogAction,
    );
  }
  // async findAll(query: any) {
  //   const [data, total] = await this.applications.findAndCount({ order: { id: 'DESC' }, skip: (query.page - 1) * query.limit, take: query.limit });
  //   return { data, meta: { total, page: query.page, limit: query.limit } };
  // }

  private async getVisibleSalesUserIds(actor?: Actor): Promise<number[] | null> {
    if (!actor?.id) return null;
    const roles = (actor.roles ?? []).map((role) => String(role).toUpperCase());
    const salesOnlyRoles = new Set<string>([
      RoleCode.RM,
      RoleCode.BM,
      RoleCode.CLUSTER_MANAGER,
      RoleCode.STATE_HEAD,
    ]);
    const hasGlobalOrBackofficeRole = roles.some((role) => !salesOnlyRoles.has(role));
    if (hasGlobalOrBackofficeRole || !roles.length) {
      return null;
    }
    const ids = await this.hierarchyService.getSubordinateIds(Number(actor.id), true);
    return ids.length ? ids : [Number(actor.id)];
  }

  async findAll(query: any = {}, actor?: Actor) {
    const pageValue = Number.parseInt(String(query?.page ?? "1"), 10);

    const limitValue = Number.parseInt(String(query?.limit ?? "50"), 10);

    const page = Number.isFinite(pageValue) && pageValue > 0 ? pageValue : 1;

    const limit =
      Number.isFinite(limitValue) && limitValue > 0
        ? Math.min(limitValue, 100)
        : 50;

    const visibleUserIds = await this.getVisibleSalesUserIds(actor);

    const qb = this.applications
      .createQueryBuilder("application")
      .leftJoinAndSelect("application.customerProfile", "customerProfile")
      .leftJoinAndSelect("application.product", "product")
      .leftJoinAndSelect("application.sentToPartner", "sentToPartner")
      .orderBy("application.id", "DESC")
      .skip((page - 1) * limit)
      .take(limit);

    if (visibleUserIds) {
      qb.andWhere(
        "(application.createdBy IN (:...visibleUserIds) OR application.assignedTo IN (:...visibleUserIds))",
        { visibleUserIds },
      );
    }

    const [data, total] = await qb.getManyAndCount();

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }
  /**
   * Case-level MIS sourced from applications and customer_profiles.
   * Hub, Spoke and Partner are resolved through the user who created the case.
   */
  async getMisReport(query: MisReportQuery = {}, actor?: Actor) {
    const page = this.positiveInt(query.page, 1);
    const limit = this.positiveInt(query.limit, 50, 100);
    const offset = (page - 1) * limit;
    const visibleUserIds = await this.getVisibleSalesUserIds(actor);
    const baseQuery = this.buildMisQuery(query, visibleUserIds);

    const caseQuery = baseQuery
      .clone()
      .select([
        "application.id AS id",
        "application.application_number AS leadId",
        "application.customer_name AS applicant",
        "application.mobile AS mobile",
        "application.pan AS pan",
        "application.requested_amount AS amount",
        "application.stage AS stage",
        "application.status AS status",
        "application.bm_remarks AS bmRemarks",
        "application.bm_decided_at AS bmDecidedAt",
        "application.sent_to_partner_at AS sentToPartnerAt",
        "application.created_at AS createdAt",
        "application.updated_at AS updatedAt",
        "COALESCE(profile.occupation_type, profile.customer_type, 'Not Available') AS profile",
        "COALESCE(profile.property_type, 'Not Available') AS property",
        "COALESCE(profile.property_city, profile.current_city, 'Not Available') AS city",
        "creator.id AS rmId",
        "creator.name AS rmName",
        "partner.id AS partnerId",
        "partner.name AS partnerName",
        "product.id AS productId",
        "product.name AS productName",
        "product.code AS productCode",
        "spoke.id AS spokeId",
        "spoke.name AS spoke",
        "hub.id AS hubId",
        "hub.name AS hub",
        "CASE WHEN partner.id IS NULL THEN 'Not Routed' ELSE CONCAT('Partner: ', partner.name) END AS source",
        "(SELECT COUNT(DISTINCT v.id) FROM visits v WHERE v.application_id = application.id AND UPPER(COALESCE(v.visit_status, '')) = 'COMPLETED') AS visitCount",
        "(SELECT COUNT(DISTINCT d.id) FROM documents d WHERE d.application_id = application.id) AS documentCount",
      ])
      .orderBy("application.id", "DESC")
      .offset(offset)
      .limit(limit)
      .getRawMany<MisCaseRaw>();

    const stageQuery = baseQuery
      .clone()
      .select("UPPER(COALESCE(application.status, application.stage))", "stage")
      .addSelect("COUNT(DISTINCT application.id)", "count")
      .groupBy("UPPER(COALESCE(application.status, application.stage))")
      .orderBy("COUNT(DISTINCT application.id)", "DESC")
      .getRawMany<MisStageRaw>();

    const metricsQuery = baseQuery
      .clone()
      .select("COUNT(DISTINCT application.id)", "leads")
      .addSelect(
        "COUNT(DISTINCT CASE WHEN UPPER(application.status) <> 'DRAFT' THEN application.id END)",
        "logins",
      )
      .addSelect(
        "COUNT(DISTINCT CASE WHEN UPPER(application.status) IN ('DRAFT','LEAD_CREATED','IN_PROGRESS') THEN application.id END)",
        "rmWorkingCount",
      )
      .addSelect(
        "COUNT(DISTINCT CASE WHEN UPPER(application.status) IN ('BM_PENDING','SUBMITTED_TO_BM') THEN application.id END)",
        "bmPendingCount",
      )
      .addSelect(
        "COUNT(DISTINCT CASE WHEN UPPER(application.status) = 'BM_QUERY' THEN application.id END)",
        "bmQueryCount",
      )
      .addSelect(
        "COUNT(DISTINCT CASE WHEN UPPER(application.status) = 'BM_APPROVED' OR application.sent_to_partner_id IS NOT NULL THEN application.id END)",
        "bmApprovedCount",
      )
      .addSelect(
        "COALESCE(SUM(CASE WHEN UPPER(application.status) = 'BM_APPROVED' OR application.sent_to_partner_id IS NOT NULL THEN application.requested_amount ELSE 0 END), 0)",
        "bmApprovedAmount",
      )
      .addSelect(
        "COUNT(DISTINCT CASE WHEN UPPER(application.status) = 'BM_REJECTED' THEN application.id END)",
        "bmRejectedCount",
      )
      .addSelect(
        "COUNT(DISTINCT CASE WHEN UPPER(application.status) IN ('DRAFT','LEAD_CREATED','IN_PROGRESS','BM_QUERY') AND application.updated_at < DATE_SUB(NOW(), INTERVAL 48 HOUR) THEN application.id END)",
        "staleCount",
      )
      .getRawOne<MisMetricsRaw>();

    const [rawCases, rawStages, rawMetrics] = await Promise.all([
      caseQuery,
      stageQuery,
      metricsQuery,
    ]);

    const metrics = rawMetrics ?? {
      leads: 0,
      logins: 0,
      rmWorkingCount: 0,
      bmPendingCount: 0,
      bmQueryCount: 0,
      bmApprovedCount: 0,
      bmApprovedAmount: 0,
      bmRejectedCount: 0,
      staleCount: 0,
    };
    const total = Number(metrics.leads ?? 0);

    return {
      success: true,
      message: "MIS report fetched successfully.",
      data: {
        metrics: {
          leadsMtd: total,
          loginsMtd: Number(metrics.logins ?? 0),
          rmWorkingCount: Number(metrics.rmWorkingCount ?? 0),
          bmPendingCount: Number(metrics.bmPendingCount ?? 0),
          bmQueryCount: Number(metrics.bmQueryCount ?? 0),
          bmApprovedCount: Number(metrics.bmApprovedCount ?? 0),
          bmApprovedAmount: Number(metrics.bmApprovedAmount ?? 0),
          bmRejectedCount: Number(metrics.bmRejectedCount ?? 0),
          staleCount: Number(metrics.staleCount ?? 0),
        },
        stagePipeline: rawStages.map((item) => ({
          stage: item.stage || "Not Available",
          count: Number(item.count ?? 0),
        })),
        cases: rawCases.map((application) => {
          const amount = Number(application.amount ?? 0);
          const updatedAt = application.updatedAt
            ? new Date(application.updatedAt)
            : null;
          const idleHours = updatedAt
            ? Math.max(0, Math.round((Date.now() - updatedAt.getTime()) / 3600000))
            : 0;

          return {
            id: Number(application.id),
            leadId: application.leadId,
            source: application.source || "Not Routed",
            applicant: application.applicant || "Not Available",
            profile: application.profile || "Not Available",
            mobile: application.mobile || "Not Available",
            pan: application.pan || "Not Available",
            amount,
            amountDisplay: this.formatInr(amount),
            property: application.property || "Not Available",
            city: application.city || "Not Available",
            stage: application.stage || "Not Available",
            status: application.status || "Not Available",
            bmRemarks: application.bmRemarks || null,
            bmDecidedAt: application.bmDecidedAt || null,
            sentToPartnerAt: application.sentToPartnerAt || null,
            hubId: this.nullableNumber(application.hubId),
            hub: application.hub || "Not Assigned",
            spokeId: this.nullableNumber(application.spokeId),
            spoke: application.spoke || "Not Assigned",
            rmId: this.nullableNumber(application.rmId),
            rmName: application.rmName || "Not Assigned",
            partnerId: this.nullableNumber(application.partnerId),
            partnerName: application.partnerName || null,
            productId: this.nullableNumber(application.productId),
            productName: application.productName || null,
            productCode: application.productCode || null,
            visitCount: Number(application.visitCount ?? 0),
            documentCount: Number(application.documentCount ?? 0),
            idleHours,
            createdAt: application.createdAt,
            updatedAt: application.updatedAt,
          };
        }),
        pagination: {
          page,
          limit,
          total,
          totalPages: total ? Math.ceil(total / limit) : 0,
        },
      },
    };
  }

  private buildMisQuery(
    query: MisReportQuery,
    visibleUserIds?: number[] | null,
  ): SelectQueryBuilder<Application> {
    const qb = this.applications
      .createQueryBuilder("application")
      .leftJoin(
        "customer_profiles",
        "profile",
        "profile.application_id = application.id",
      )
      .leftJoin("users", "creator", "creator.id = application.created_by")
      .leftJoin("products", "product", "product.id = application.product_id")
      .leftJoin("partners", "partner", "partner.id = application.sent_to_partner_id")
      .leftJoin(
        "spokes",
        "spoke",
        "LOWER(TRIM(spoke.name)) = LOWER(TRIM(creator.location))",
      )
      .leftJoin(
        "hubs",
        "direct_hub",
        "LOWER(TRIM(direct_hub.name)) = LOWER(TRIM(creator.location))",
      )
      .leftJoin(
        "hubs",
        "hub",
        "hub.id = COALESCE(spoke.hub_id, direct_hub.id)",
      );

    if (visibleUserIds) {
      qb.andWhere(
        "(application.created_by IN (:...visibleUserIds) OR application.assigned_to IN (:...visibleUserIds))",
        { visibleUserIds },
      );
    }

    const fromDate = this.text(query.fromDate);
    const toDate = this.text(query.toDate);
    const search = this.text(query.search);
    const stage = this.text(query.stage).toUpperCase();
    const status = this.text(query.status).toUpperCase();
    const hubId = Number(query.hubId);
    const spokeId = Number(query.spokeId);
    const productId = Number(query.productId);
    const rmId = Number(query.rmId);
    const partnerId = Number(query.partnerId);
    const countryId = Number(query.countryId);
    const stateId = Number(query.stateId);

    if (Number.isInteger(countryId) && countryId > 0) {
      qb.andWhere("creator.country_id = :countryId", { countryId });
    }

    if (Number.isInteger(stateId) && stateId > 0) {
      qb.andWhere("creator.state_id = :stateId", { stateId });
    }

    if (Number.isInteger(productId) && productId > 0) {
      qb.andWhere("application.product_id = :productId", { productId });
    }

    if (Number.isInteger(rmId) && rmId > 0) {
      qb.andWhere(
        "(application.created_by = :rmId OR application.assigned_to = :rmId)",
        { rmId },
      );
    }

    if (Number.isInteger(partnerId) && partnerId > 0) {
      qb.andWhere("application.sent_to_partner_id = :partnerId", { partnerId });
    }

    if (fromDate) {
      qb.andWhere("DATE(application.created_at) >= :fromDate", { fromDate });
    }

    if (toDate) {
      qb.andWhere("DATE(application.created_at) <= :toDate", { toDate });
    }

    if (Number.isInteger(hubId) && hubId > 0) {
      qb.andWhere("hub.id = :hubId", { hubId });
    }

    if (Number.isInteger(spokeId) && spokeId > 0) {
      qb.andWhere("spoke.id = :spokeId", { spokeId });
    }

    if (stage && stage !== "ALL STAGES") {
      qb.andWhere(
        "(UPPER(application.status) = :stage OR UPPER(application.stage) = :stage)",
        { stage },
      );
    }

    if (status && status !== "ALL") {
      qb.andWhere("UPPER(application.status) = :status", { status });
    }

    if (search) {
      qb.andWhere(
        `(
          application.application_number LIKE :search OR
          application.customer_name LIKE :search OR
          application.mobile LIKE :search OR
          application.pan LIKE :search OR
          profile.property_type LIKE :search OR
          profile.property_city LIKE :search OR
          application.stage LIKE :search OR
          application.status LIKE :search OR
          creator.name LIKE :search OR
          partner.name LIKE :search OR
          spoke.name LIKE :search OR
          hub.name LIKE :search
        )`,
        { search: `%${search}%` },
      );
    }

    return qb;
  }

  private positiveInt(
    value: unknown,
    fallback: number,
    maximum = Number.MAX_SAFE_INTEGER,
  ): number {
    const parsed = Number.parseInt(String(value ?? ""), 10);
    return Number.isFinite(parsed) && parsed > 0
      ? Math.min(parsed, maximum)
      : fallback;
  }

  private nullableNumber(value: unknown): number | null {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  private text(value: unknown): string {
    return typeof value === "string" ? value.trim() : "";
  }

  private formatInr(value: number): string {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(value);
  }

  async search(term: string, actor?: Actor) {
    const visibleUserIds = await this.getVisibleSalesUserIds(actor);
    const qb = this.applications
      .createQueryBuilder("application")
      .leftJoinAndSelect("application.customerProfile", "customerProfile")
      .leftJoinAndSelect("application.product", "product")
      .orderBy("application.id", "DESC")
      .take(25);

    if (term) {
      qb.andWhere(
        "(application.applicationNumber LIKE :term OR application.customerName LIKE :term OR application.mobile LIKE :term OR application.pan LIKE :term)",
        { term: `%${term}%` },
      );
    }

    if (visibleUserIds) {
      qb.andWhere(
        "(application.createdBy IN (:...visibleUserIds) OR application.assignedTo IN (:...visibleUserIds))",
        { visibleUserIds },
      );
    }

    return {
      data: await qb.getMany(),
    };
  }

  private async resolveAuthorizedProductId(
    rawProductId: unknown,
    actor?: Actor,
    existingProductId?: number | null,
  ): Promise<number | null> {
    if (
      rawProductId === undefined ||
      rawProductId === null ||
      rawProductId === ""
    ) {
      return existingProductId ?? null;
    }

    const productId = Number(rawProductId);
    if (!Number.isInteger(productId) || productId <= 0) {
      throw new BadRequestException("Invalid productId.");
    }

    if (existingProductId && Number(existingProductId) === productId) {
      return productId;
    }

    const product = await this.products.findOne({ where: { id: productId } });
    if (!product || !product.isActive) {
      throw new BadRequestException("Selected product is inactive or does not exist.");
    }

    if (actor?.id) {
      const roles = (actor.roles ?? []).map((r) => String(r).toUpperCase());
      if (!roles.includes(RoleCode.ADMIN)) {
        const user = await this.users.findOne({
          where: { id: Number(actor.id) },
          relations: ["products"],
        });
        const assignedIds = (user?.products ?? [])
          .filter((p) => p.isActive)
          .map((p) => Number(p.id));
        if (!assignedIds.includes(productId)) {
          throw new ForbiddenException(
            "You are not assigned to onboard leads for the selected product.",
          );
        }
      }
    }

    return productId;
  }

  private async assertVisibleToActor(
    application: Application,
    actor?: Actor,
    message = "You do not have permission to access or modify this application.",
  ) {
    const visibleUserIds = await this.getVisibleSalesUserIds(actor);
    if (visibleUserIds) {
      const canAccess =
        visibleUserIds.includes(Number(application.createdBy)) ||
        visibleUserIds.includes(Number(application.assignedTo));
      if (!canAccess) {
        throw new ForbiddenException(message);
      }
    }
  }

  private async isUnsecuredProduct(productId?: number | null): Promise<boolean> {
    if (!productId) return false;
    const product = await this.products.findOne({ where: { id: Number(productId) } });
    if (!product) return false;
    const code = String(product.code || "").toUpperCase();
    const name = String(product.name || "").toLowerCase();
    return code === "UBL" || name.includes("unsecured");
  }

  private async validateLeadPayload(
    dto: any,
    options: {
      requireFull: boolean;
      productId?: number | null;
      excludeAppId?: number;
    },
  ) {
    const errors: string[] = [];
    const mobileRaw = String(dto?.mobile ?? "").replace(/\D/g, "");
    const mobileTen = mobileRaw.length > 10 ? mobileRaw.slice(-10) : mobileRaw;
    const pan = String(dto?.pan ?? "").trim().toUpperCase();
    const email = String(dto?.email ?? "").trim();
    const aadhaar = String(dto?.aadhaarNumber ?? "").trim();
    const gst = String(dto?.gstNumber ?? dto?.gst_number ?? "").trim().toUpperCase();
    const resPin = String(dto?.residencePincode ?? "").trim();
    const propPin = String(dto?.propertyPincode ?? "").trim();

    if (options.requireFull) {
      if (!String(dto?.customerName ?? "").trim()) {
        errors.push("Customer name is required");
      }
      if (!/^[6-9]\d{9}$/.test(mobileTen)) {
        errors.push("Valid 10-digit Indian mobile number is required");
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        errors.push("Valid email address is required");
      }
      if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
        errors.push("Valid 10-character PAN (e.g. ABCDE1234F) is required");
      }
      if (!/^\d{4}$|^\d{12}$/.test(aadhaar)) {
        errors.push("Aadhaar last 4 digits (or 12 digits) is required");
      }
      const reqAmt = Number(dto?.requestedAmount ?? 0);
      if (!Number.isFinite(reqAmt) || reqAmt <= 0) {
        errors.push("Requested loan amount must be greater than 0");
      }
      if (!dto?.occupationType) {
        errors.push("Occupation is required");
      }
    } else {
      if (mobileRaw && (mobileRaw.length < 10 || mobileRaw.length > 15)) {
        errors.push("Mobile number must contain 10 to 15 digits");
      }
      if (pan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
        errors.push("Invalid PAN format (expected ABCDE1234F)");
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        errors.push("Invalid email format");
      }
    }

    if (dto?.dob) {
      const dobStr = String(dto.dob).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dobStr)) {
        errors.push("Date of birth must be in YYYY-MM-DD format");
      } else {
        const dobDate = new Date(`${dobStr}T00:00:00Z`);
        const today = new Date();
        if (isNaN(dobDate.getTime()) || dobDate > today) {
          errors.push("Date of birth cannot be in the future");
        } else if (options.requireFull) {
          let age = today.getUTCFullYear() - dobDate.getUTCFullYear();
          const m = today.getUTCMonth() - dobDate.getUTCMonth();
          if (m < 0 || (m === 0 && today.getUTCDate() < dobDate.getUTCDate())) {
            age--;
          }
          if (age < 18) {
            errors.push("Applicant must be at least 18 years old");
          }
        }
      }
    } else if (options.requireFull) {
      errors.push("Date of birth is required");
    }

    if (gst && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gst)) {
      errors.push("Invalid GST number format");
    }
    if (resPin && !/^\d{6}$/.test(resPin)) {
      errors.push("Residence pincode must be 6 digits");
    }
    if (propPin && !/^\d{6}$/.test(propPin)) {
      errors.push("Property pincode must be 6 digits");
    }

    for (const [label, val] of [
      ["Monthly income", dto?.monthlyIncome],
      ["Monthly sales", dto?.monthlySales],
      ["Monthly profit", dto?.monthlyProfit],
      ["Market value", dto?.marketValue],
      ["Government value", dto?.governmentValue],
    ]) {
      if (val !== undefined && val !== null && val !== "" && Number(val) < 0) {
        errors.push(`${label} cannot be negative`);
      }
    }

    if (options.requireFull) {
      const unsecured = await this.isUnsecuredProduct(options.productId);
      if (!unsecured) {
        if (!String(dto?.propertyType ?? "").trim()) {
          errors.push("Property type is required for secured loan products");
        }
        const marketVal = Number(dto?.marketValue ?? 0);
        if (!Number.isFinite(marketVal) || marketVal <= 0) {
          errors.push("Property market value must be greater than 0");
        }
        if (!String(dto?.propertyAddress ?? "").trim()) {
          errors.push("Property address is required");
        }
        if (!String(dto?.propertyCity ?? "").trim()) {
          errors.push("Property city is required");
        }
        if (!String(dto?.propertyState ?? "").trim()) {
          errors.push("Property state is required");
        }
        if (!/^\d{6}$/.test(propPin)) {
          errors.push("Valid 6-digit property pincode is required");
        }
      }
    }

    if (errors.length) {
      throw new BadRequestException(errors.join(", "));
    }

    if (options.requireFull && (mobileTen || pan)) {
      const terminalStatuses = [
        ApplicationStatus.DRAFT,
        ApplicationStatus.REJECTED,
        ApplicationStatus.BM_REJECTED,
        ApplicationStatus.CM_REJECTED,
        ApplicationStatus.CREDIT_REJECTED,
        ApplicationStatus.CREDIT_MAKER_REJECTED,
        ApplicationStatus.CREDIT_CHECKER_REJECTED,
        ApplicationStatus.VALUATION_REJECTED,
        ApplicationStatus.LEGAL_REJECTED,
        ApplicationStatus.SANCTION_REJECTED,
        ApplicationStatus.DISBURSEMENT_REJECTED,
        ApplicationStatus.OPS_MAKER_REJECTED,
        ApplicationStatus.OPS_CHECKER_REJECTED,
        ApplicationStatus.OPS_HEAD_REJECTED,
        ApplicationStatus.CLOSED,
        ApplicationStatus.LMS_CLOSED,
        ApplicationStatus.COLLECTION_CLOSED,
      ];
      const dupQb = this.applications
        .createQueryBuilder("app")
        .where("app.status NOT IN (:...terminalStatuses)", { terminalStatuses })
        .andWhere(
          pan
            ? "(app.mobile = :mobileTen OR UPPER(app.pan) = :pan)"
            : "app.mobile = :mobileTen",
          { mobileTen, pan },
        );
      if (options.excludeAppId) {
        dupQb.andWhere("app.id != :excludeAppId", {
          excludeAppId: Number(options.excludeAppId),
        });
      }
      const duplicate = await dupQb.getOne();
      if (duplicate) {
        throw new BadRequestException(
          `Duplicate active lead detected: ${duplicate.applicationNumber} already exists for this mobile or PAN.`,
        );
      }
    }
  }

  async create(dto: any, actor: Actor) {
    const productId = await this.resolveAuthorizedProductId(dto.productId, actor);
    const entity = this.applications.create({
      ...dto,
      productId,
      requestedAmount: dto.requestedAmount ?? "0",
      applicationNumber: "TEMP",
      createdBy: actor.id,
      updatedBy: actor.id,
    });
    const saved = (await this.applications.save(
      entity,
    )) as unknown as Application;
    saved.applicationNumber = createReferenceNumber("LAP", saved.id);
    return { data: await this.applications.save(saved) };
  }

  // When updating existing application:
  async draft(dto: any, actor: Actor) {
    if (!dto.customerName?.trim() || !dto.mobile?.trim()) {
      throw new BadRequestException(
        "customerName and mobile are required for draft",
      );
    }
    const resolvedProductId = await this.resolveAuthorizedProductId(
      dto.productId,
      actor,
    );
    await this.validateLeadPayload(dto, {
      requireFull: false,
      productId: resolvedProductId,
      excludeAppId: dto.applicationId ? Number(dto.applicationId) : undefined,
    });
    return this.dataSource.transaction(async (manager) => {
      // If applicationId exists, ONLY UPDATE it (no duplicates).
      if (dto.applicationId) {
        const existing = await manager.findOne(Application, {
          where: { id: dto.applicationId },
          lock: { mode: "pessimistic_write" },
        });
        if (!existing) throw new NotFoundException("Application not found");
        await this.assertVisibleToActor(existing, actor);

        existing.customerName = dto.customerName.trim();
        existing.mobile = dto.mobile.trim();
        if (dto.productId !== undefined) {
          existing.productId = await this.resolveAuthorizedProductId(
            dto.productId,
            actor,
            existing.productId,
          );
        }
        if (dto.pan !== undefined) {
          const nextPan = dto.pan?.trim();
          existing.panVerified =
            Boolean(existing.panVerified) && nextPan === existing.pan;
          existing.pan = nextPan;
        }
        if (dto.nextFollowUpDate !== undefined) {
          existing.nextFollowUpDate = dto.nextFollowUpDate || undefined;
        }
        existing.requestedAmount = dto.requestedAmount || "0";
        existing.stage = ApplicationStage.RM;
        existing.status = ApplicationStatus.DRAFT;
        existing.updatedBy = actor.id;

        const saved = await manager.save(existing);

        let customerProfile = await manager.findOne(CustomerProfile, {
          where: { applicationId: saved.id },
        });
        const profileData = this.money(
          this.buildProfile(saved, dto) as unknown as Record<string, unknown>,
        );

        if (customerProfile) {
          Object.assign(customerProfile, profileData);
          await manager.save(customerProfile);
        } else {
          customerProfile = manager.create(
            CustomerProfile,
            profileData as Partial<CustomerProfile>,
          );
          await manager.save(customerProfile);
        }

        // Keep it idempotent: only upsert workflow and history when creating for the first time.
        return { data: saved };
      }

      // If a draft already exists for this RM + mobile + customerName in DRAFT, reuse it.
      const existingDraft = await manager.findOne(Application, {
        where: {
          customerName: dto.customerName.trim(),
          mobile: dto.mobile.trim(),
          createdBy: actor.id,
          status: ApplicationStatus.DRAFT,
          stage: ApplicationStage.RM,
        },
        lock: { mode: "pessimistic_write" },
      });

      const application =
        existingDraft ??
        manager.create(Application, {
          customerName: dto.customerName.trim(),
          mobile: dto.mobile.trim(),
          pan: dto.pan?.trim(),
          productId: resolvedProductId,
          requestedAmount: dto.requestedAmount || "0",
          nextFollowUpDate: dto.nextFollowUpDate || undefined,
          applicationNumber: "TEMP",
          status: ApplicationStatus.DRAFT,
          stage: ApplicationStage.RM,
          createdBy: actor.id,
          updatedBy: actor.id,
        });

      if (!existingDraft) {
        const saved = await manager.save(application);
        saved.applicationNumber = createReferenceNumber("LAP", saved.id);
        await manager.save(saved);

        let customerProfile = await manager.findOne(CustomerProfile, {
          where: { applicationId: saved.id },
        });
        const profileData = this.money(
          this.buildProfile(saved, dto) as unknown as Record<string, unknown>,
        );

        if (customerProfile) {
          Object.assign(customerProfile, profileData);
          await manager.save(customerProfile);
        } else {
          customerProfile = manager.create(
            CustomerProfile,
            profileData as Partial<CustomerProfile>,
          );
          await manager.save(customerProfile);
        }

        await manager.save(
          WorkflowHistory,
          manager.create(WorkflowHistory, {
            applicationId: saved.id,
            fromRole: ApplicationStage.RM,
            toRole: ApplicationStage.RM,
            action: WorkflowAction.SAVE_DRAFT,
            remarks: dto.remarks || "Saved as draft",
            actionBy: actor.id,
          }),
        );

        await manager.save(
          Workflow,
          manager.create(Workflow, {
            applicationId: saved.id,
            currentStage: ApplicationStage.RM,
            currentStatus: ApplicationStatus.DRAFT,
            assignedTo: actor.roles?.[0],
            currentOwner: actor.id,
            lastAction: WorkflowAction.SAVE_DRAFT,
            lastRemarks: dto.remarks || "Saved as draft",
          }),
        );

        return { data: saved };
      }

      // Update existing draft
      if (dto.customerName !== undefined) {
        existingDraft.customerName = dto.customerName.trim();
      }
      if (dto.mobile !== undefined) {
        existingDraft.mobile = dto.mobile.trim();
      }
      if (dto.pan !== undefined) {
        const nextPan = dto.pan?.trim();
        existingDraft.panVerified =
          Boolean(existingDraft.panVerified) && nextPan === existingDraft.pan;
        existingDraft.pan = nextPan;
      }
      if (dto.nextFollowUpDate !== undefined) {
        existingDraft.nextFollowUpDate = dto.nextFollowUpDate || undefined;
      }
      if (dto.requestedAmount !== undefined) {
        existingDraft.requestedAmount = dto.requestedAmount || "0";
      }
      if (dto.productId !== undefined && resolvedProductId !== null) {
        existingDraft.productId = resolvedProductId;
      }
      existingDraft.updatedBy = actor.id;
      existingDraft.stage = ApplicationStage.RM;
      existingDraft.status = ApplicationStatus.DRAFT;

      const saved = await manager.save(existingDraft);

      let customerProfile = await manager.findOne(CustomerProfile, {
        where: { applicationId: saved.id },
      });
      const profileData = this.money(
        this.buildProfile(saved, dto) as unknown as Record<string, unknown>,
      );

      if (customerProfile) {
        Object.assign(customerProfile, profileData);
        await manager.save(customerProfile);
      } else {
        customerProfile = manager.create(
          CustomerProfile,
          profileData as Partial<CustomerProfile>,
        );
        await manager.save(customerProfile);
      }

      return { data: saved };
    });
  }

  async submitDraft(applicationId: number, dto: any, actor: Actor) {
    return this.dataSource.transaction(async (manager) => {
      const application = await manager.findOne(Application, {
        where: { id: applicationId },
        lock: { mode: "pessimistic_write" },
      });
      if (!application) throw new NotFoundException("Application not found");
      await this.assertVisibleToActor(application, actor);
      const submittableStatuses = new Set<string>([
        ApplicationStatus.DRAFT,
        ApplicationStatus.LEAD_CREATED,
        ApplicationStatus.IN_PROGRESS,
        ApplicationStatus.BM_QUERY,
      ]);
      if (
        application.stage !== ApplicationStage.RM ||
        !submittableStatuses.has(String(application.status || "").toUpperCase())
      ) {
        throw new BadRequestException(
          "Only RM-stage draft or query leads can be submitted from this form.",
        );
      }

      // ==========================================
      // 1. PREPARING APPLICATION UPDATE PAYLOAD
      // ==========================================
      if (dto.productId !== undefined) {
        application.productId = await this.resolveAuthorizedProductId(
          dto.productId,
          actor,
          application.productId,
        );
      }
      if (!application.productId) {
        const actorUser = await this.users.findOne({
          where: { id: Number(actor.id) },
          relations: ["products"],
        });
        const activeAssigned = (actorUser?.products ?? []).filter((p) => p.isActive);
        if (activeAssigned.length === 1) {
          application.productId = Number(activeAssigned[0].id);
        } else if (activeAssigned.length > 1) {
          throw new BadRequestException("Please select a Product before submitting this lead.");
        }
      }

      await this.validateLeadPayload(dto, {
        requireFull: true,
        productId: application.productId,
        excludeAppId: applicationId,
      });

      application.customerName = dto.customerName.trim();
      application.mobile = dto.mobile.trim();
      if (dto.pan !== undefined) {
        const nextPan = dto.pan?.trim().toUpperCase();
        application.panVerified =
          Boolean(application.panVerified) && nextPan === application.pan;
        application.pan = nextPan;
      }
      if (dto.nextFollowUpDate !== undefined) {
        application.nextFollowUpDate = dto.nextFollowUpDate || undefined;
      }
      application.requestedAmount = dto.requestedAmount || "0";
      application.status = ApplicationStatus.LEAD_CREATED;
      application.stage = ApplicationStage.RM;
      application.updatedBy = actor.id;

      console.log("--- DB INSERT/UPDATE: Application Update Payload ---", {
        id: application.id,
        customerName: application.customerName,
        mobile: application.mobile,
        pan: application.pan,
        requestedAmount: application.requestedAmount,
        status: application.status,
        stage: application.stage,
        updatedBy: application.updatedBy,
      });

      const saved = await manager.save(application);

      // ==========================================
      // 2. PREPARING CUSTOMER PROFILE PAYLOAD
      // ==========================================
      let customerProfile = await manager.findOne(CustomerProfile, {
        where: { applicationId: saved.id },
      });
      const profileData = this.money(
        this.buildProfile(saved, dto) as unknown as Record<string, unknown>,
      );

      if (customerProfile) {
        console.log(
          "--- DB INSERT/UPDATE: Customer Profile Update Payload ---",
          profileData,
        );
        Object.assign(customerProfile, profileData);
        await manager.save(customerProfile);
      } else {
        console.log(
          "--- DB INSERT/UPDATE: Customer Profile Creation Payload ---",
          profileData,
        );
        customerProfile = manager.create(
          CustomerProfile,
          profileData as Partial<CustomerProfile>,
        );
        await manager.save(customerProfile);
      }

      // ==========================================
      // 3. PREPARING WORKFLOW HISTORY PAYLOAD
      // ==========================================
      const workflowHistoryPayload = {
        applicationId: saved.id,
        fromRole: ApplicationStage.RM,
        toRole: ApplicationStage.RM,
        action: WorkflowAction.SUBMIT,
        remarks: dto.remarks || "Application submitted",
        actionBy: actor.id,
      };

      console.log(
        "--- DB INSERT/UPDATE: Workflow History Payload ---",
        workflowHistoryPayload,
      );

      await manager.save(
        WorkflowHistory,
        manager.create(WorkflowHistory, workflowHistoryPayload),
      );

      // ==========================================
      // 4. PREPARING WORKFLOW LOG PAYLOADS
      // ==========================================
      const logLeadCreatedPayload = {
        applicationId: saved.id,
        action: WorkflowLogAction.LEAD_CREATED,
        remarks: "Lead created",
        createdBy: actor.id,
      };
      const logLeadSubmittedPayload = {
        applicationId: saved.id,
        action: WorkflowLogAction.LEAD_SUBMITTED,
        remarks: dto.remarks || "Lead submitted",
        createdBy: actor.id,
      };

      console.log(
        "--- DB INSERT/UPDATE: Workflow Log (Lead Created) ---",
        logLeadCreatedPayload,
      );
      await manager.save(
        WorkflowLog,
        manager.create(WorkflowLog, logLeadCreatedPayload),
      );

      console.log(
        "--- DB INSERT/UPDATE: Workflow Log (Lead Submitted) ---",
        logLeadSubmittedPayload,
      );
      await manager.save(
        WorkflowLog,
        manager.create(WorkflowLog, logLeadSubmittedPayload),
      );

      // ==========================================
      // 5. PREPARING WORKFLOW STATUS PAYLOAD
      // ==========================================
      const workflowPayload = {
        applicationId: saved.id,
        currentStage: ApplicationStage.RM,
        currentStatus: ApplicationStatus.LEAD_CREATED,
        assignedTo: actor.roles?.[0] ?? null,
        currentOwner: actor.id,
        lastAction: WorkflowAction.SUBMIT,
        lastRemarks: dto.remarks || "Application submitted",
      };

      console.log(
        "--- DB INSERT/UPDATE: Workflow Runtime Status Payload ---",
        workflowPayload,
      );

      let workflow = await manager.findOne(Workflow, {
        where: {
          applicationId: saved.id,
        },
      });

      if (workflow) {
        console.log("Updating existing workflow:", workflow.id);

        Object.assign(workflow, workflowPayload);

        workflow = await manager.save(workflow);
      } else {
        console.log("Creating new workflow");

        workflow = manager.create(Workflow, workflowPayload);

        workflow = await manager.save(workflow);
      }

      console.log("Workflow Saved:", workflow);

      // ==========================================
      // 6. PREPARING AUDIT LOG PAYLOAD
      // ==========================================
      const auditLogPayload = {
        action: WorkflowAction.SUBMIT,
        entityName: "applications",
        entityId: saved.id,
        snapshot: {
          status: saved.status,
          stage: saved.stage,
        },
        createdBy: actor.id,
      };

      console.log(
        "--- DB INSERT/UPDATE: Audit Log Payload ---",
        auditLogPayload,
      );

      await manager.save(AuditLog, manager.create(AuditLog, auditLogPayload));

      console.log("Audit Log Saved");

      return {
        success: true,
        message: "Application submitted successfully.",
        data: saved,
      };
    });
  }

  async submit(dto: any, actor: Actor) {
    let productId = await this.resolveAuthorizedProductId(dto.productId, actor);
    if (!productId && actor?.id) {
      const actorUser = await this.users.findOne({
        where: { id: Number(actor.id) },
        relations: ["products"],
      });
      const activeAssigned = (actorUser?.products ?? []).filter((p) => p.isActive);
      if (activeAssigned.length === 1) {
        productId = Number(activeAssigned[0].id);
      }
    }

    await this.validateLeadPayload(dto, {
      requireFull: true,
      productId,
    });

    return this.dataSource.transaction(async (manager) => {
      const entity = manager.create(Application, {
        customerName: dto.customerName.trim(),
        productId,
        mobile: dto.mobile.trim(),
        pan: dto.pan?.trim().toUpperCase(),
        requestedAmount: dto.requestedAmount || "0",
        applicationNumber: "TEMP",
        status: ApplicationStatus.LEAD_CREATED,
        stage: ApplicationStage.RM,
        createdBy: actor.id,
        updatedBy: actor.id,
      });
      const saved = await manager.save(entity);
      saved.applicationNumber = createReferenceNumber("LAP", saved.id);
      await manager.save(saved);

      let customerProfile = await manager.findOne(CustomerProfile, {
        where: { applicationId: saved.id },
      });
      const profileData = this.money(
        this.buildProfile(saved, dto) as unknown as Record<string, unknown>,
      );

      if (customerProfile) {
        Object.assign(customerProfile, profileData);
        await manager.save(customerProfile);
      } else {
        customerProfile = manager.create(
          CustomerProfile,
          profileData as Partial<CustomerProfile>,
        );
        await manager.save(customerProfile);
      }

      await manager.save(
        WorkflowHistory,
        manager.create(WorkflowHistory, {
          applicationId: saved.id,
          fromRole: ApplicationStage.RM,
          toRole: ApplicationStage.RM,
          action: WorkflowAction.SUBMIT,
          remarks: dto.remarks || "Application submitted",
          actionBy: actor.id,
        }),
      );
      await manager.save(
        WorkflowLog,
        manager.create(WorkflowLog, {
          applicationId: saved.id,
          action: WorkflowLogAction.LEAD_CREATED,
          remarks: "Lead created",
          createdBy: actor.id,
        }),
      );
      await manager.save(
        WorkflowLog,
        manager.create(WorkflowLog, {
          applicationId: saved.id,
          action: WorkflowLogAction.LEAD_SUBMITTED,
          remarks: dto.remarks || "Lead submitted",
          createdBy: actor.id,
        }),
      );
      await manager.save(
        Workflow,
        manager.create(Workflow, {
          applicationId: saved.id,
          currentStage: ApplicationStage.RM,
          currentStatus: ApplicationStatus.LEAD_CREATED,
          assignedTo: actor.roles?.[0],
          currentOwner: actor.id,
          lastAction: WorkflowAction.SUBMIT,
          lastRemarks: dto.remarks || "Application submitted",
        }),
      );
      await manager.save(
        AuditLog,
        manager.create(AuditLog, {
          action: WorkflowAction.SUBMIT,
          entityName: "applications",
          entityId: saved.id,
          snapshot: { status: saved.status, stage: saved.stage },
          createdBy: actor.id,
        }),
      );
      return { data: saved };
    });
  }

  async submitToBm(applicationId: number, actor: Actor) {
    const result = await this.workflowTransitions.move({
      applicationId,
      action: "RM_SUBMIT_TO_BM",
      remarks: "Application submitted to BM.",
      actor,
    });
    return {
      success: true,
      data: result.data.application,
      message: "Application submitted to BM successfully.",
    };
  }

  async submitToCm(applicationId: number, actor: Actor) {
    const application = await this.applications.findOne({
      where: {
        id: applicationId,
      },
    });

    if (!application) {
      throw new NotFoundException("Application not found");
    }

    const userRoles = (actor?.roles || []).map((role) =>
      String(role).toUpperCase(),
    );

    if (!userRoles.includes("BM")) {
      throw new ForbiddenException("Only BM can submit application to CM.");
    }

    const currentStage = String(application.stage || "").toUpperCase();
    const currentStatus = String(application.status || "").toUpperCase();

    if (
      currentStage !== "BM" &&
      !["BM_PENDING", "BM_REVIEW", "SUBMITTED_TO_BM"].includes(currentStatus)
    ) {
      throw new BadRequestException(
        "Application must be in BM stage before submitting to CM.",
      );
    }

    const movement = await this.workflowTransitions.move({
      applicationId,
      action: "BM_APPROVE_TO_CM",
      remarks: "Application approved by BM and submitted to CM.",
      actor,
    });
    const saved = movement.data.application;

    return {
      success: true,
      data: saved,
      message: "Application submitted to CM successfully.",
    };
  }

  // async submitToCredit(
  //   applicationId: number,
  //   dto: any,
  //   actor: Actor,
  // ) {
  //   return this.dataSource.transaction(async (manager) => {
  //     const application = await manager.findOne(Application, {
  //       where: {
  //         id: applicationId,
  //       },
  //       lock: {
  //         mode: 'pessimistic_write',
  //       },
  //     });

  //     if (!application) {
  //       throw new NotFoundException('Application not found');
  //     }

  //     const roles = (actor?.roles || []).map((role) =>
  //       String(role).toUpperCase(),
  //     );

  //     if (!roles.includes('BM')) {
  //       throw new ForbiddenException(
  //         'Only BM can submit application to Credit.',
  //       );
  //     }

  //     const currentStage = String(application.stage || '').toUpperCase();
  //     const currentStatus = String(application.status || '').toUpperCase();

  //     if (
  //       currentStage !== ApplicationStage.BM &&
  //       currentStatus !== ApplicationStatus.BM_PENDING &&
  //       currentStatus !== ApplicationStatus.BM_APPROVED
  //     ) {
  //       throw new BadRequestException(
  //         'Application must be in BM screening before submitting to Credit.',
  //       );
  //     }

  //     const decision = String(dto?.decision || 'RECOMMENDED').toUpperCase();

  //     const fromStage = application.stage;
  //     const fromStatus = application.status;

  //     let assignedTo = 'CM';
  //     let lastAction: any = 'CM_SCREENING_UPDATED';
  //     let lastRemarks =
  //       dto?.remarks || 'CM screening decision updated.';

  //     if (decision === 'REJECTED') {
  //       assignedTo = 'BM';
  //       lastAction = 'BM_REJECTED';
  //       lastRemarks =
  //         dto?.remarks || 'BM rejected application.';
  //     } else if (decision === 'HOLD_QUERY') {
  //       assignedTo = 'BM';
  //       lastAction = 'BM_QUERY_RAISED';
  //       lastRemarks =
  //         dto?.remarks || 'BM kept application on hold/query.';
  //     } else {
  //       assignedTo = 'CREDIT_CHECKER';
  //       lastAction = 'SUBMITTED_TO_CREDIT_CHECKER';
  //       lastRemarks =
  //         dto?.remarks ||
  //         'Credit Maker recommended application and submitted to CM.';
  //     }

  //     const movement = await this.workflowTransitions.move({
  //       applicationId,
  //       action: decision === 'REJECTED'
  //         ? 'CREDIT_MAKER_REJECT'
  //         : decision === 'HOLD_QUERY'
  //           ? 'CREDIT_MAKER_QUERY'
  //           : 'CREDIT_MAKER_APPROVE_TO_CREDIT_CHECKER',
  //       remarks: lastRemarks,
  //       payload: dto,
  //       actor,
  //       manager,
  //     });
  //     const saved = movement.data.application;

  //     let workflow = await manager.findOne(Workflow, {
  //       where: {
  //         applicationId,
  //       },
  //     });

  //     const workflowPayload = {
  //       applicationId,
  //       currentStage: saved.stage,
  //       currentStatus: saved.status,
  //       assignedTo,
  //       currentOwner: actor.id,
  //       lastAction,
  //       lastRemarks,
  //     };

  //     if (workflow) {
  //       Object.assign(workflow, workflowPayload);
  //       workflow = await manager.save(workflow);
  //     } else {
  //       workflow = manager.create(Workflow, workflowPayload);
  //       workflow = await manager.save(workflow);
  //     }

  //     await manager.save(
  //       WorkflowHistory,
  //       manager.create(WorkflowHistory, {
  //         applicationId,
  //         fromRole: fromStage,
  //         toRole: saved.stage,
  //         action: lastAction,
  //         remarks: lastRemarks,
  //         actionBy: actor.id,
  //       }),
  //     );

  //     await manager.save(
  //       AuditLog,
  //       manager.create(AuditLog, {
  //         action: lastAction,
  //         entityName: 'applications',
  //         entityId: applicationId,
  //         snapshot: {
  //           decision,
  //           fromStage,
  //           fromStatus,
  //           toStage: saved.stage,
  //           toStatus: saved.status,
  //           assignedTo,
  //           recommendedAmount: dto?.recommendedAmount ?? null,
  //           riskScore: dto?.riskScore ?? null,
  //         },
  //         createdBy: actor.id,
  //       }),
  //     );

  //     return {
  //       success: true,
  //       message:
  //         decision === 'RECOMMENDED'
  //           ? 'Application recommended and submitted to CM successfully.'
  //           : decision === 'HOLD_QUERY'
  //             ? 'Application marked as Hold / Query.'
  //             : 'Application rejected by CREDIT MAKER.',
  //       data: saved,
  //     };
  //   });
  // }

  async submitToCredit(applicationId: number, dto: any, actor: Actor) {
    return this.dataSource.transaction(async (manager) => {
      const application = await manager.findOne(Application, {
        where: {
          id: applicationId,
        },
        lock: {
          mode: "pessimistic_write",
        },
      });

      if (!application) {
        throw new NotFoundException("Application not found");
      }

      const roles = (actor?.roles || []).map((role) =>
        String(role).trim().toUpperCase(),
      );

      if (
        !roles.includes("BM") &&
        !roles.includes("ADMIN") &&
        !roles.includes("CLUSTER_MANAGER") &&
        !roles.includes("STATE_HEAD")
      ) {
        throw new ForbiddenException(
          "Only BM, Cluster Manager, State Head, or Admin can perform BM decisions.",
        );
      }

      const currentStage = String(application.stage || "")
        .trim()
        .toUpperCase();

      const currentStatus = String(application.status || "")
        .trim()
        .toUpperCase();

      /*
       * Exact state required before BM decision:
       *
       * stage  = BM
       * status = BM_PENDING
       */
      if (
        currentStage !== ApplicationStage.BM ||
        currentStatus !== ApplicationStatus.BM_PENDING
      ) {
        throw new BadRequestException(
          `Application must be in BM/BM_PENDING before BM decision. ` +
            `Current state is ${currentStage}/${currentStatus}.`,
        );
      }

      const decision = String(dto?.decision || "APPROVE_TO_PARTNER")
        .trim()
        .toUpperCase();

      const fromStage = application.stage;
      const fromStatus = application.status;

      let assignedTo: string;
      let assignedToUserId: number | undefined;
      let workflowAction: string;
      let lastAction: any;
      let lastRemarks: string;
      let chosenPartner: Partner | null = null;

      if (decision === "REJECTED" || decision === "REJECT") {
        assignedTo = "BM";
        workflowAction = "BM_REJECT";
        lastAction = "BM_REJECTED";
        lastRemarks = dto?.remarks || "BM rejected application.";
      } else if (decision === "HOLD_QUERY" || decision === "QUERY") {
        assignedTo = "RM";
        assignedToUserId = Number(application.createdBy || 0) || undefined;
        workflowAction = "BM_QUERY_TO_RM";
        lastAction = "BM_QUERY_RAISED";
        lastRemarks =
          dto?.remarks ||
          "BM raised a query and returned the application to RM.";
      } else if (dto?.partnerId || decision === "APPROVE_TO_PARTNER") {
        const partnerId = Number(dto?.partnerId);
        if (!Number.isFinite(partnerId) || partnerId <= 0) {
          throw new BadRequestException(
            "Please select an onboarded active Partner to send this lead.",
          );
        }
        chosenPartner = await manager.getRepository(Partner).findOne({
          where: { id: partnerId },
        });
        if (!chosenPartner || chosenPartner.status !== PartnerStatus.ACTIVE) {
          throw new BadRequestException(
            "Selected partner was not found or is not ACTIVE.",
          );
        }
        assignedTo = "BM";
        workflowAction = "BM_APPROVE_TO_PARTNER";
        lastAction = "BM_APPROVED_TO_PARTNER";
        lastRemarks =
          dto?.remarks ||
          `BM approved application and sent to partner ${chosenPartner.name}.`;
      } else {
        assignedTo = "CREDIT_MAKER";
        workflowAction = "BM_APPROVE_TO_CREDIT_MAKER";
        lastAction = "BM_APPROVED_TO_CREDIT_MAKER";
        lastRemarks =
          dto?.remarks ||
          "BM approved application and submitted it to Credit Maker.";
      }

      const movement = await this.workflowTransitions.move({
        applicationId,
        action: workflowAction,
        assignedToUserId,
        remarks: lastRemarks,
        payload: dto,
        actor,
        manager,
      });

      const saved = movement.data.application;
      const now = new Date();
      saved.bmRemarks = lastRemarks;
      saved.bmDecidedAt = now;
      saved.bmDecidedBy = actor?.id ? Number(actor.id) : null;
      if (chosenPartner) {
        saved.sentToPartnerId = Number(chosenPartner.id);
        saved.sentToPartnerAt = now;
        saved.sentToPartnerBy = actor?.id ? Number(actor.id) : null;
        saved.partnerRemarks =
          String(dto?.partnerRemarks || "").trim() || lastRemarks;
      }
      await manager.save(Application, saved);

      let workflow = await manager.findOne(Workflow, {
        where: {
          applicationId,
        },
      });

      const workflowPayload = {
        applicationId,
        currentStage: saved.stage,
        currentStatus: saved.status,
        assignedTo,
        currentOwner: actor.id,
        lastAction,
        lastRemarks,
      };

      if (workflow) {
        Object.assign(workflow, workflowPayload);

        workflow = await manager.save(workflow);
      } else {
        workflow = manager.create(Workflow, workflowPayload);

        workflow = await manager.save(workflow);
      }

      await manager.save(
        WorkflowHistory,
        manager.create(WorkflowHistory, {
          applicationId,
          fromRole: fromStage,
          toRole: saved.stage,
          action: lastAction,
          remarks: lastRemarks,
          actionBy: actor.id,
        }),
      );

      await manager.save(
        AuditLog,
        manager.create(AuditLog, {
          action: lastAction,
          entityName: "applications",
          entityId: applicationId,

          snapshot: {
            decision,
            fromStage,
            fromStatus,
            toStage: saved.stage,
            toStatus: saved.status,
            assignedTo,
            recommendedAmount: dto?.recommendedAmount ?? null,
            riskScore: dto?.riskScore ?? null,
          },

          createdBy: actor.id,
        }),
      );

      let message: string;

      if (decision === "REJECTED" || decision === "REJECT") {
        message = "Application rejected by BM.";
      } else if (decision === "HOLD_QUERY" || decision === "QUERY") {
        message = "Application returned to RM with a BM query.";
      } else if (chosenPartner) {
        message = `Application approved by BM and sent to partner ${chosenPartner.name}.`;
      } else {
        message =
          "Application approved by BM and submitted to Credit Maker successfully.";
      }

      return {
        success: true,
        message,
        data: saved,
      };
    });
  }
  async findOne(id: number, actor?: Actor) {
    const application = await this.applications.findOne({
      where: {
        id,
      },
      relations: ["product", "sentToPartner"],
    });

    if (!application) {
      throw new NotFoundException(`Application ${id} was not found.`);
    }

    const visibleUserIds = await this.getVisibleSalesUserIds(actor);
    if (visibleUserIds) {
      const canAccess =
        visibleUserIds.includes(Number(application.createdBy)) ||
        visibleUserIds.includes(Number(application.assignedTo));
      if (!canAccess) {
        throw new ForbiddenException(
          "You do not have access to view this application.",
        );
      }
    }

    const customerProfile = await this.profiles.findOne({
      where: {
        applicationId: id,
      },
    });

    const creatorUser = application.createdBy
      ? await this.users.findOne({
          where: { id: Number(application.createdBy) },
        })
      : null;

    const creatorSummary = creatorUser
      ? {
          id: Number(creatorUser.id),
          name: creatorUser.name,
          mobile: creatorUser.mobile,
          email: creatorUser.email ?? null,
          selfieUrl: creatorUser.selfieUrl ?? null,
          selfieCapturedAt: creatorUser.selfieCapturedAt ?? null,
        }
      : null;

    /*
     * Return application even when profile is not yet created.
     */
    if (!customerProfile) {
      return {
        data: {
          ...application,
          productId: application.productId ? Number(application.productId) : null,
          productName: application.product?.name ?? null,
          productCode: application.product?.code ?? null,
          creator: creatorSummary,

          applicationId: Number(application.id),

          customerProfileId: null,
          customerProfile: null,
        },
      };
    }

    /*
     * Remove fields that would conflict with application.id,
     * application.createdAt and application.updatedAt.
     */
    const {
      id: customerProfileId,
      applicationId: profileApplicationId,
      application: _applicationRelation,
      createdAt: profileCreatedAt,
      updatedAt: profileUpdatedAt,
      ...profileFields
    } = customerProfile;

    return {
      data: {
        /*
         * Main application fields.
         */
        ...application,
        productId: application.productId ? Number(application.productId) : null,
        productName: application.product?.name ?? null,
        productCode: application.product?.code ?? null,
        creator: creatorSummary,

        /*
         * Customer profile fields available directly
         * for the React form.
         */
        ...profileFields,

        /*
         * Ensure application values are not overwritten
         * by profile values.
         */
        id: application.id,

        applicationId: Number(application.id),

        applicationNumber: application.applicationNumber,

        customerName: application.customerName,

        dob: customerProfile.dob,

        gender: customerProfile.gender,

        customerType: customerProfile.customerType,

        maritalStatus: customerProfile.maritalStatus,

        nationality: customerProfile.nationality,

        mobile: application.mobile || customerProfile.mobile,

        pan: application.pan || customerProfile.panNumber,

        panVerified:
          Boolean(application.panVerified) ||
          Boolean(customerProfile.panVerified),

        requestedAmount: application.requestedAmount,

        stage: application.stage,

        status: application.status,

        assignedTo: application.assignedTo,

        version: application.version,

        createdAt: application.createdAt,

        updatedAt: application.updatedAt,

        /*
         * Extra profile metadata.
         */
        customerProfileId: Number(customerProfileId),

        profileCreatedAt,
        profileUpdatedAt,

        /*
         * Also preserve the complete nested profile.
         */
        customerProfile: {
          ...customerProfile,

          id: Number(customerProfile.id),

          applicationId: Number(profileApplicationId),
        },
      },
    };
  }

  async uploadRmWithCustomerPhoto(
    applicationId: number,
    relativePath: string,
    body: { latitude?: string; longitude?: string },
    actor: Actor,
  ) {
    const application = await this.applications.findOne({
      where: { id: applicationId },
    });
    if (!application) {
      throw new NotFoundException(`Application ${applicationId} was not found.`);
    }

    const visibleUserIds = await this.getVisibleSalesUserIds(actor);
    if (visibleUserIds) {
      const canAccess =
        visibleUserIds.includes(Number(application.createdBy)) ||
        visibleUserIds.includes(Number(application.assignedTo));
      if (!canAccess) {
        throw new ForbiddenException(
          "You do not have access to update this application.",
        );
      }
    }

    const now = new Date();
    const latNum =
      body?.latitude !== undefined && body?.latitude !== ""
        ? Number(body.latitude)
        : null;
    const lngNum =
      body?.longitude !== undefined && body?.longitude !== ""
        ? Number(body.longitude)
        : null;

    application.rmWithCustomerPhotoUrl = relativePath;
    application.rmWithCustomerPhotoAt = now;
    application.rmWithCustomerLat =
      latNum !== null && Number.isFinite(latNum) ? latNum.toFixed(7) : null;
    application.rmWithCustomerLng =
      lngNum !== null && Number.isFinite(lngNum) ? lngNum.toFixed(7) : null;
    application.updatedBy = Number(actor.id);

    const saved = await this.applications.save(application);

    const auditRepo = this.dataSource.getRepository(AuditLog);
    await auditRepo.save(
      auditRepo.create({
        action: "RM_WITH_CUSTOMER_PHOTO_UPLOADED",
        entityName: "applications",
        entityId: Number(saved.id),
        createdBy: Number(actor.id),
        snapshot: {
          applicationId: Number(saved.id),
          rmWithCustomerPhotoUrl: saved.rmWithCustomerPhotoUrl,
          capturedAt: saved.rmWithCustomerPhotoAt,
          latitude: saved.rmWithCustomerLat,
          longitude: saved.rmWithCustomerLng,
        },
      }),
    );

    return {
      success: true,
      message: "RM & lead person verification photo uploaded successfully.",
      data: {
        applicationId: Number(saved.id),
        rmWithCustomerPhotoUrl: saved.rmWithCustomerPhotoUrl,
        rmWithCustomerPhotoAt: saved.rmWithCustomerPhotoAt,
        rmWithCustomerLat: saved.rmWithCustomerLat,
        rmWithCustomerLng: saved.rmWithCustomerLng,
      },
    };
  }

  async update(id: number, dto: any, actor: Actor) {
    console.log("========== UPDATE START ==========");

    try {
      return await this.dataSource.transaction(async (manager) => {
        const applicationRepo = manager.getRepository(Application);
        const profileRepo = manager.getRepository(CustomerProfile);
        const workflowRepo = manager.getRepository(Workflow);

        // ===========================
        // APPLICATION
        // ===========================
        const application = await applicationRepo.findOne({
          where: { id },
        });

        if (!application) {
          throw new NotFoundException("Application not found");
        }
        await this.assertVisibleToActor(application, actor);

        const actorRoles = (actor?.roles ?? []).map((r) => String(r).toUpperCase());
        const isOnlyRm =
          actorRoles.includes(RoleCode.RM) &&
          !actorRoles.some((r) => r !== RoleCode.RM);
        if (isOnlyRm && application.stage !== ApplicationStage.RM) {
          throw new ForbiddenException(
            "Submitted cases beyond RM stage cannot be edited by RM.",
          );
        }

        await this.validateLeadPayload(dto, {
          requireFull: false,
          productId:
            dto.productId !== undefined
              ? Number(dto.productId)
              : application.productId,
          excludeAppId: id,
        });

        application.customerName = dto.customerName ?? application.customerName;

        application.mobile = dto.mobile ?? application.mobile;
        if (dto.pan !== undefined) {
          const nextPan = dto.pan?.trim();
          application.panVerified =
            Boolean(application.panVerified) && nextPan === application.pan;
          application.pan = nextPan;
        }
        if (dto.requestedAmount !== undefined) {
          application.requestedAmount = dto.requestedAmount;
        }
        if (dto.nextFollowUpDate !== undefined) {
          application.nextFollowUpDate = dto.nextFollowUpDate;
        }
        if (dto.productId !== undefined) {
          application.productId = await this.resolveAuthorizedProductId(
            dto.productId,
            actor,
            application.productId,
          );
        }
        application.updatedBy = actor.id;

        const savedApp = await applicationRepo.save(application);
        // ===========================
        // CUSTOMER PROFILE
        // ===========================
        let profile = await profileRepo.findOne({
          where: {
            applicationId: id,
          },
        });

        const profileData = this.money(
          this.buildProfile(savedApp, dto) as Record<string, unknown>,
        );

        if (profile) {
          Object.assign(profile, profileData);
          profile = await profileRepo.save(profile);
        } else {
          console.log("Step 8 CREATE PROFILE");
          profile = profileRepo.create(profileData as Partial<CustomerProfile>);
          profile = await profileRepo.save(profile);
        }
        // ===========================
        // WORKFLOW
        // ===========================
        let workflow = await workflowRepo.findOne({
          where: {
            applicationId: id,
          },
        });

        if (!workflow) {
          workflow = workflowRepo.create({
            applicationId: id,
            currentStage: savedApp.stage,
            currentStatus: savedApp.status,
            assignedTo: actor.roles?.[0] ?? null,
            currentOwner: actor.id,
            lastAction: WorkflowAction.SAVE_DRAFT,
            lastRemarks: dto.remarks ?? null,
          });
        } else {
          workflow.currentStage = savedApp.stage;
          workflow.currentStatus = savedApp.status;
          workflow.assignedTo = actor.roles?.[0] ?? workflow.assignedTo;
          workflow.currentOwner = actor.id;
          workflow.lastAction = dto.lastAction ?? workflow.lastAction;
          workflow.lastRemarks = dto.remarks ?? workflow.lastRemarks;
        }
        workflow = await workflowRepo.save(workflow);
        return {
          success: true,
          message: "Application updated successfully.",
          data: {
            application: savedApp,
            customerProfile: profile,
            workflow,
          },
        };
      });
    } catch (e) {
      console.error("========== UPDATE FAILED ==========");
      console.error(e);
      throw e;
    }
  }

  async remove(id: number, actor?: Actor) {
    const application = await this.applications.findOne({ where: { id } });
    if (!application) throw new NotFoundException("Application not found");
    await this.assertVisibleToActor(application, actor);

    const roles = (actor?.roles ?? []).map((r) => String(r).toUpperCase());
    const isAdmin = roles.includes(RoleCode.ADMIN);
    if (!isAdmin && application.status !== ApplicationStatus.DRAFT) {
      throw new BadRequestException(
        "Only draft applications can be deleted.",
      );
    }

    const result = await this.applications.delete(id);
    if (!result.affected) throw new NotFoundException("Application not found");
    return { data: null, message: "Application deleted" };
  }

  async addVisit(
    applicationId: number,
    body: Record<string, any>,
    actor: Actor,
  ) {
    await this.findOne(applicationId, actor);

    const visit = await this.visits.save(
      this.visits.create({
        ...body,
        applicationId,
        createdBy: actor.id,
        updatedBy: actor.id,
      }),
    );

    return {
      data: visit,
    };
  }

  async listVisits(applicationId: number, actor?: Actor) {
    await this.findOne(applicationId, actor);
    return {
      data: await this.visits.find({
        where: { applicationId },
        order: { id: "DESC" },
      }),
    };
  }

  async addDocument(
    applicationId: number,
    documentType: string,
    file: Express.Multer.File,
    actor: Actor,
  ) {
    await this.findOne(applicationId, actor);
    const document = await this.documents.save(
      this.documents.create({
        applicationId,
        documentType: documentType as DocumentType,
        documentName: documentType,
        fileName: file.filename,
        filePath: `uploads/documents/${file.filename}`,
        fileSize: file.size,
        mimeType: file.mimetype,
        uploadedBy: actor.id,
        createdBy: actor.id,
        updatedBy: actor.id,
      }),
    );

    return { data: document };
  }

  async listDocuments(applicationId: number, actor?: Actor) {
    await this.findOne(applicationId, actor);
    return this.documentsService.findAllByApplication(applicationId);
  }

  async transition(applicationId: number, dto: any, actor: Actor) {
    if (!actor.permissions?.includes(PERMISSIONS.APPLICATION_TRANSITION))
      throw new ForbiddenException("Missing workflow permission");
    const actionAliases: Record<string, string> = {
      SUBMIT_TO_BM: "RM_SUBMIT_TO_BM",
      BM_APPROVE: "BM_APPROVE_TO_CM",
    };
    const action =
      actionAliases[String(dto?.action || "").toUpperCase()] || dto?.action;
    return this.workflowTransitions.move({
      applicationId,
      action,
      remarks: dto?.remarks,
      payload: dto?.payload,
      assignedToUserId: dto?.assignedToUserId,
      actor,
    });
  }

  async workflowHistory(applicationId: number, actor?: Actor) {
    await this.findOne(applicationId, actor);
    const rows = await this.history
      .createQueryBuilder("wh")
      .leftJoin("users", "actorUser", "actorUser.id = wh.action_by")
      .select([
        "wh.id AS id",
        "wh.application_id AS applicationId",
        "wh.from_role AS fromRole",
        "wh.to_role AS toRole",
        "wh.action AS action",
        "wh.remarks AS remarks",
        "wh.action_by AS actionBy",
        "actorUser.name AS actionByName",
        "wh.created_at AS createdAt",
      ])
      .where("wh.application_id = :applicationId", { applicationId })
      .orderBy("wh.id", "DESC")
      .getRawMany();

    return {
      data: rows.map((row) => ({
        id: Number(row.id),
        applicationId: Number(row.applicationId),
        fromRole: row.fromRole || null,
        toRole: row.toRole || null,
        action: row.action || null,
        remarks: row.remarks || "",
        actionBy: row.actionBy ? Number(row.actionBy) : null,
        actionByName: row.actionByName || null,
        createdAt: row.createdAt,
      })),
    };
  }

  async workflowStatus(applicationId: number, actor?: Actor) {
    await this.findOne(applicationId, actor);
    const logs = await this.workflowLogs.find({
      where: {
        applicationId,
      },
      order: {
        id: "ASC",
      },
    });

    const actions = new Set<WorkflowLogAction>(logs.map((log) => log.action));

    const leadSubmitted = actions.has(WorkflowLogAction.LEAD_SUBMITTED);

    return {
      data: {
        leadCreated:
          actions.has(WorkflowLogAction.LEAD_CREATED) || leadSubmitted,

        leadSubmitted,

        customerVisit: actions.has(WorkflowLogAction.CUSTOMER_VISIT_DONE),

        // Business visit step is tracked independently from the property visit.
        businessVisit: actions.has(WorkflowLogAction.BUSINESS_VISIT_DONE),

        propertyVisit: actions.has(WorkflowLogAction.PROPERTY_VISIT_DONE),

        geoVerification: actions.has(WorkflowLogAction.GEO_VERIFICATION_DONE),

        documentsUploaded: actions.has(WorkflowLogAction.DOCUMENTS_UPLOADED),

        submittedToBm: actions.has(WorkflowLogAction.SUBMITTED_TO_BM),
      },
    };
  }

  async recordWorkflowStep(
    applicationId: number,
    dto: {
      action: string;
      remarks?: string;
    },
    actor: Actor,
  ) {
    const application = await this.applications.findOneBy({
      id: applicationId,
    });

    if (!application) {
      throw new NotFoundException("Application not found");
    }
    await this.assertVisibleToActor(application, actor);

    if (!this.isWorkflowLogAction(dto.action)) {
      throw new BadRequestException(
        `Invalid workflow log action: ${dto.action}`,
      );
    }

    const workflowLog = this.workflowLogs.create({
      applicationId,
      action: dto.action,
      remarks: dto.remarks,
      createdBy: actor.id,
      updatedBy: actor.id,
    });

    const saved = await this.workflowLogs.save(workflowLog);

    return {
      data: saved,
    };
  }

  private money(dto: Record<string, unknown>) {
    const copy = { ...dto };
    for (const key of [
      "monthlyIncome",
      "monthlySales",
      "monthlyProfit",
      "annualIncome",
      "marketValue",
      "governmentValue",
      "distressValue",
      "averageBalance",
      "foir",
      "eligibleAmount",
      "roi",
      "emi",
      "recommendedAmount",
      "recommendedRoi",
    ]) {
      if (copy[key] !== undefined && copy[key] !== null && copy[key] !== "") {
        copy[key] = String(copy[key]);
      } else if (copy[key] === "") {
        delete copy[key];
      }
    }
    return copy;
  }

  private buildProfile(
    application: Application,
    dto: any,
  ): Record<string, unknown> {
    const name = dto?.customerName?.trim() || "";
    const parts = name ? name.split(/\s+/) : [];
    return {
      applicationId: application.id,
      customerType: dto.customerType || CustomerType.INDIVIDUAL,
      constitution: dto.constitution || undefined,
      natureOfBusiness: dto.natureOfBusiness || undefined,
      businessVintage: dto.businessVintage || undefined,
      businessAddress: dto.businessAddress || undefined,
      udyamNumber: dto.udyamNumber || undefined,
      firstName: dto.firstName || parts[0] || name,
      lastName: dto.lastName || parts[parts.length - 1] || name,
      middleName:
        dto.middleName ||
        (parts.length > 2 ? parts.slice(1, -1).join(" ") : undefined),
      dob: dto.dob ? String(dto.dob).slice(0, 10) : undefined,
      gender: dto.gender || undefined,
      maritalStatus: dto.maritalStatus || undefined,
      nationality: dto.nationality || undefined,
      mobile: dto?.mobile?.trim() || "",
      email: dto.email || undefined,
      occupationType: dto.occupationType,
      businessName: dto.businessName || undefined,
      gstNumber: dto.gstNumber || dto.gst_number || undefined,
      monthlyIncome: dto.monthlyIncome ?? undefined,
      monthlySales: dto.monthlySales ?? undefined,
      monthlyProfit: dto.monthlyProfit ?? undefined,
      panNumber: dto.pan || undefined,
      panVerified: dto.panVerified ?? application.panVerified ?? undefined,
      aadhaarNumber: dto.aadhaarNumber || undefined,
      currentAddress:
        dto.currentAddress ||
        (dto.residenceAddressLine1 || dto.residenceAddressLine2
          ? [
              dto.residenceAddressLine1,
              dto.residenceAddressLine2,
              dto.residenceLandmark,
            ]
              .filter(Boolean)
              .join(", ")
          : undefined),
      currentCity: dto.residenceCity || dto.currentCity || undefined,
      currentState: dto.residenceState || dto.currentState || undefined,
      currentPincode: dto.residencePincode || dto.currentPincode || undefined,
      residenceAddressLine1: dto.residenceAddressLine1 || undefined,
      residenceAddressLine2: dto.residenceAddressLine2 || undefined,
      residenceLandmark: dto.residenceLandmark || undefined,
      residenceCity: dto.residenceCity || undefined,
      residenceDistrict: dto.residenceDistrict || undefined,
      residenceState: dto.residenceState || undefined,
      residencePincode: dto.residencePincode || undefined,
      gramPanchayatOrCorporation:
        dto.gramPanchayatOrCorporation ||
        dto.gramPanchayatCorporation ||
        undefined,
      residenceType: dto.residenceType || undefined,
      propertyOwnerName: dto.propertyOwnerName || undefined,
      relationshipWithApplicant: dto.relationshipWithApplicant || undefined,
      plotSize: dto.plotSize || undefined,
      areaSqFt: dto.areaSqFt || undefined,
      governmentValue: dto.governmentValue ?? undefined,
      typeOfStructure: dto.typeOfStructure || undefined,
      plotDemarcated: dto.plotDemarcated || undefined,
      propertyUsageType: dto.propertyUsageType || undefined,
      premisesType: dto.premisesType || undefined,
      occupiedBy: dto.occupiedBy || undefined,
      constructionStatus: dto.constructionStatus || undefined,
      propertyCategory: dto.propertyCategory || undefined,
      propertyType: dto.propertyType || undefined,
      propertyAddress: dto.propertyAddress || undefined,
      propertyCity: dto.propertyCity || undefined,
      propertyState: dto.propertyState || undefined,
      propertyPincode: dto.propertyPincode || undefined,
      marketValue: dto.marketValue ?? undefined,
      foir: dto.foir ?? undefined,
      eligibleAmount:
        dto.eligibleAmount ??
        (dto.requestedAmount ? Number(dto.requestedAmount) : undefined),
      roi: dto.roi ?? undefined,
      tenure: dto.tenure ?? undefined,
      emi: dto.emi ?? undefined,
      recommendedAmount: dto.recommendedAmount ?? undefined,
      recommendedRoi: dto.recommendedRoi ?? undefined,
      recommendedTenure: dto.recommendedTenure ?? undefined,
      rmRecommendation: dto.rmRecommendation || undefined,
      remarks: dto.remarks || undefined,
      nextFollowUpDate: dto.nextFollowUpDate || undefined,
      followUpTime: dto.followUpTime || undefined,
      followUpNotes: dto.followUpNotes || undefined,
      followUpStatus: dto.followUpStatus || undefined,
    };
  }

  async reassignLeads(
    dto: {
      fromRmId: number;
      toRmId: number;
      applicationIds?: number[];
      reason?: string;
    },
    actor: Actor,
  ) {
    const fromRmId = Number(dto.fromRmId);
    const toRmId = Number(dto.toRmId);

    if (!fromRmId || !toRmId || fromRmId === toRmId) {
      throw new BadRequestException(
        "Source RM and target RM must be valid and different.",
      );
    }

    const actorRoles = (actor?.roles ?? []).map((r) => String(r).toUpperCase());
    const isAdmin = actorRoles.includes(RoleCode.ADMIN);

    if (!isAdmin) {
      const subtree = await this.hierarchyService.getSubordinateIds(
        Number(actor.id),
        true,
      );
      if (!subtree.includes(fromRmId) || !subtree.includes(toRmId)) {
        throw new ForbiddenException(
          "You can only transfer leads between RMs in your reporting hierarchy.",
        );
      }
    }

    return this.dataSource.transaction(async (manager) => {
      const targetUserRows: Array<{
        id: number;
        name: string;
        isActive: number | boolean;
        reporting_to: number | null;
      }> = await manager.query(
        `SELECT id, name, isActive, reporting_to FROM users WHERE id = ? LIMIT 1`,
        [toRmId],
      );

      const targetRm = targetUserRows[0];
      if (!targetRm || !targetRm.isActive) {
        throw new NotFoundException(
          "Target RM was not found or is inactive.",
        );
      }

      const sourceRows: Array<{ id: number; name: string }> =
        await manager.query(`SELECT id, name FROM users WHERE id = ? LIMIT 1`, [
          fromRmId,
        ]);
      if (!sourceRows.length) {
        throw new NotFoundException("Source RM was not found.");
      }

      const qb = manager
        .createQueryBuilder(Application, "app")
        .where("app.createdBy = :fromRmId", { fromRmId })
        .andWhere("app.status NOT IN (:...terminalStatuses)", {
          terminalStatuses: [
            ApplicationStatus.REJECTED,
            ApplicationStatus.DISBURSED,
            ApplicationStatus.CLOSED,
          ],
        });

      if (dto.applicationIds?.length) {
        qb.andWhere("app.id IN (:...ids)", { ids: dto.applicationIds });
      }

      const apps = await qb.getMany();
      const ids = apps.map((a) => Number(a.id));

      if (ids.length > 0) {
        await manager
          .createQueryBuilder()
          .update(Application)
          .set({ createdBy: toRmId, updatedBy: Number(actor.id) })
          .where("id IN (:...ids)", { ids })
          .execute();

        // Also update assignedTo when the application is currently assigned to the outgoing RM (RM stage)
        await manager
          .createQueryBuilder()
          .update(Application)
          .set({ assignedTo: toRmId, updatedBy: Number(actor.id) })
          .where("id IN (:...ids)", { ids })
          .andWhere("assignedTo = :fromRmId", { fromRmId })
          .execute();
      }

      await manager.save(
        AuditLog,
        manager.create(AuditLog, {
          action: "LEADS_REASSIGNED",
          entityName: "applications",
          entityId: ids[0] ?? undefined,
          createdBy: Number(actor.id),
          snapshot: {
            fromRmId,
            fromRmName: sourceRows[0].name,
            toRmId,
            toRmName: targetRm.name,
            transferredCount: ids.length,
            applicationIds: ids,
            reason: dto.reason?.trim() || null,
          },
        }),
      );

      return {
        success: true,
        message: `Transferred ${ids.length} lead(s) from ${sourceRows[0].name} to ${targetRm.name}.`,
        data: {
          fromRmId,
          toRmId,
          transferredCount: ids.length,
          applicationIds: ids,
        },
      };
    });
  }
}
