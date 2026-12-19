import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  OnModuleInit,
} from "@nestjs/common";
import { DataSource } from "typeorm";
import { ApplicationStage } from "../../common/enums/application-stage.enum";
import { ApplicationStatus } from "../../common/enums/application-status.enum";
import { RoleCode } from "../../common/enums/role.enum";
import { Actor } from "../applications/applications.service";
import { Application } from "../applications/entities/application.entity";
import { AuditLog } from "../audit/entities/audit-log.entity";
import { HierarchyService } from "../hierarchy/hierarchy.service";
import { Partner, PartnerStatus } from "../partners/entities/partner.entity";
import { calculateHaversineKm } from "../reports/scorecard.helper";
import { WorkflowHistory } from "../workflow/entities/workflow-history.entity";
import { WorkflowTransitionService } from "../workflow/workflow-transition.service";

@Injectable()
export class BmReviewsService implements OnModuleInit {
  private readonly logger = new Logger(BmReviewsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly hierarchyService: HierarchyService,
    private readonly workflowTransitions: WorkflowTransitionService,
  ) {}

  async onModuleInit() {
    await this.ensurePartnerRoutingColumns();
  }

  private async ensurePartnerRoutingColumns() {
    try {
      const hasColumn = async (column: string): Promise<boolean> => {
        const rows = await this.dataSource.query(
          `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'applications' AND COLUMN_NAME = ?`,
          [column],
        );
        return rows.length > 0;
      };

      if (!(await hasColumn("sent_to_partner_id"))) {
        await this.dataSource.query(
          `ALTER TABLE applications ADD COLUMN sent_to_partner_id BIGINT UNSIGNED NULL AFTER product_id`,
        );
      }
      if (!(await hasColumn("sent_to_partner_at"))) {
        await this.dataSource.query(
          `ALTER TABLE applications ADD COLUMN sent_to_partner_at DATETIME(6) NULL AFTER sent_to_partner_id`,
        );
      }
      if (!(await hasColumn("sent_to_partner_by"))) {
        await this.dataSource.query(
          `ALTER TABLE applications ADD COLUMN sent_to_partner_by BIGINT UNSIGNED NULL AFTER sent_to_partner_at`,
        );
      }
      if (!(await hasColumn("partner_remarks"))) {
        await this.dataSource.query(
          `ALTER TABLE applications ADD COLUMN partner_remarks TEXT NULL AFTER sent_to_partner_by`,
        );
      }
      if (!(await hasColumn("bm_remarks"))) {
        await this.dataSource.query(
          `ALTER TABLE applications ADD COLUMN bm_remarks TEXT NULL AFTER partner_remarks`,
        );
      }
      if (!(await hasColumn("bm_decided_at"))) {
        await this.dataSource.query(
          `ALTER TABLE applications ADD COLUMN bm_decided_at DATETIME(6) NULL AFTER bm_remarks`,
        );
      }
      if (!(await hasColumn("bm_decided_by"))) {
        await this.dataSource.query(
          `ALTER TABLE applications ADD COLUMN bm_decided_by BIGINT UNSIGNED NULL AFTER bm_decided_at`,
        );
      }
    } catch (error) {
      this.logger.warn(
        `Could not auto-verify partner routing columns on applications: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private getActorRoles(actor?: Actor): string[] {
    return Array.isArray(actor?.roles)
      ? actor.roles.map((r) => String(r).trim().toUpperCase())
      : [];
  }

  private async buildHierarchyScopeFilter(
    actor?: Actor,
    appAlias = "a",
    rmAlias = "rm",
    requireLoggedIn = false,
  ): Promise<{ whereFilter: string; params: any[] }> {
    const userId = Number(actor?.id);
    if (!userId && requireLoggedIn) {
      throw new BadRequestException("Logged-in Branch Manager was not found.");
    }

    const roles = this.getActorRoles(actor);
    const isAdmin = !userId || roles.includes(RoleCode.ADMIN);

    if (isAdmin) {
      return { whereFilter: "1 = 1", params: [] };
    }

    const userRows = await this.dataSource.query(
      `SELECT id, location FROM users WHERE id = ? LIMIT 1`,
      [userId],
    );
    if (!userRows.length && requireLoggedIn) {
      throw new NotFoundException("Logged-in Branch Manager was not found.");
    }

    const userLocation = String(userRows[0]?.location ?? "").trim();
    const teamIds = await this.hierarchyService.getSubordinateIds(userId, true);
    const subordinateOnlyIds = teamIds.filter((id: number) => id !== userId);

    if (subordinateOnlyIds.length > 0) {
      const placeholders = teamIds.map(() => "?").join(", ");
      return {
        whereFilter: `(${appAlias}.assigned_to = ? OR ${appAlias}.created_by IN (${placeholders}))`,
        params: [userId, ...teamIds],
      };
    }

    if (userLocation && rmAlias) {
      return {
        whereFilter: `(${appAlias}.assigned_to = ? OR LOWER(TRIM(${rmAlias}.location)) = LOWER(TRIM(?)))`,
        params: [userId, userLocation],
      };
    }

    return {
      whereFilter: `${appAlias}.assigned_to = ?`,
      params: [userId],
    };
  }

  private assertBmDecisionRole(actor?: Actor) {
    const roles = this.getActorRoles(actor);
    const allowed = [
      RoleCode.BM,
      RoleCode.ADMIN,
      RoleCode.CLUSTER_MANAGER,
      RoleCode.STATE_HEAD,
    ];
    if (!roles.some((r) => allowed.includes(r as RoleCode))) {
      throw new ForbiddenException(
        "Only BM, Cluster Manager, State Head, or Admin can perform BM decisions.",
      );
    }
  }

  /**
   * Get cases in the BM Review workspace.
   * Default status filter is BM_PENDING; supports ALL, BM_PENDING, BM_APPROVED, BM_QUERY, BM_REJECTED.
   */
  async getSubmittedToBmCases(actor?: Actor, statusFilter?: string) {
    try {
      const { whereFilter, params } = await this.buildHierarchyScopeFilter(
        actor,
        "a",
        "rm",
        true,
      );

      const normalizedStatus = String(statusFilter || "BM_PENDING")
        .trim()
        .toUpperCase();

      let statusCondition = `a.stage = 'BM' AND a.status = 'BM_PENDING'`;
      if (normalizedStatus === "ALL") {
        statusCondition = `(a.stage = 'BM' OR a.status IN ('BM_PENDING', 'BM_APPROVED', 'BM_QUERY', 'BM_REJECTED', 'SUBMITTED_TO_BM'))`;
      } else if (normalizedStatus === "BM_APPROVED") {
        statusCondition = `a.stage = 'BM' AND a.status = 'BM_APPROVED'`;
      } else if (normalizedStatus === "BM_QUERY") {
        statusCondition = `a.status = 'BM_QUERY'`;
      } else if (normalizedStatus === "BM_REJECTED") {
        statusCondition = `a.status IN ('BM_REJECTED', 'REJECTED')`;
      }

      const rows = await this.dataSource.query(
        `
          SELECT
            a.id,
            a.application_number AS applicationNumber,
            a.customer_name AS customerName,
            a.mobile AS mobileNumber,
            a.pan AS panNumber,
            a.requested_amount AS requestedAmount,
            a.stage,
            a.status,
            a.version,
            a.assigned_to AS assignedTo,
            a.created_by AS createdBy,
            a.product_id AS productId,
            a.sent_to_partner_id AS sentToPartnerId,
            a.sent_to_partner_at AS sentToPartnerAt,
            a.partner_remarks AS partnerRemarks,
            a.partner_outcome AS partnerOutcome,
            a.partner_outcome_notes AS partnerOutcomeNotes,
            a.partner_outcome_updated_at AS partnerOutcomeUpdatedAt,
            a.bm_remarks AS bmRemarks,
            a.bm_decided_at AS bmDecidedAt,
            a.created_at AS createdAt,
            a.updated_at AS updatedAt,
            rm.name AS rmName,
            rm.mobile AS rmMobile,
            rm.email AS rmEmail,
            rm.location AS rmLocation,
            p.name AS productName,
            p.code AS productCode,
            pt.name AS sentToPartnerName,
            pt.code AS sentToPartnerCode,
            (SELECT COUNT(*) FROM visits v WHERE v.application_id = a.id) AS visitCount,
            (SELECT COUNT(*) FROM documents d WHERE d.application_id = a.id) AS documentCount
          FROM applications a
          LEFT JOIN users rm ON rm.id = a.created_by
          LEFT JOIN products p ON p.id = a.product_id
          LEFT JOIN partners pt ON pt.id = a.sent_to_partner_id
          WHERE ${statusCondition}
            AND ${whereFilter}
          ORDER BY a.updated_at DESC
        `,
        params,
      );

      return rows.map((row: Record<string, any>) => ({
        id: Number(row.id),
        applicationNumber: row.applicationNumber,
        customerName: row.customerName,
        mobileNumber: row.mobileNumber,
        panNumber: row.panNumber,
        requestedAmount: Number(row.requestedAmount ?? 0),
        stage: row.stage,
        status: row.status,
        version: Number(row.version ?? 0),
        assignedTo:
          row.assignedTo !== null && row.assignedTo !== undefined
            ? Number(row.assignedTo)
            : null,
        createdBy:
          row.createdBy !== null && row.createdBy !== undefined
            ? Number(row.createdBy)
            : null,
        productId: row.productId ? Number(row.productId) : null,
        productName: row.productName ?? null,
        productCode: row.productCode ?? null,
        sentToPartnerId: row.sentToPartnerId
          ? Number(row.sentToPartnerId)
          : null,
        sentToPartnerName: row.sentToPartnerName ?? null,
        sentToPartnerCode: row.sentToPartnerCode ?? null,
        sentToPartnerAt: row.sentToPartnerAt ?? null,
        partnerRemarks: row.partnerRemarks ?? null,
        partnerOutcome: row.partnerOutcome ?? "PENDING",
        partnerOutcomeNotes: row.partnerOutcomeNotes ?? null,
        partnerOutcomeUpdatedAt: row.partnerOutcomeUpdatedAt ?? null,
        bmRemarks: row.bmRemarks ?? null,
        bmDecidedAt: row.bmDecidedAt ?? null,
        rmName: row.rmName ?? null,
        rmMobile: row.rmMobile ?? null,
        rmEmail: row.rmEmail ?? null,
        rmLocation: row.rmLocation ?? null,
        visitCount: Number(row.visitCount ?? 0),
        documentCount: Number(row.documentCount ?? 0),
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      }));
    } catch (error) {
      this.logger.error(
        "Unable to fetch BM review queue",
        error instanceof Error ? error.stack : String(error),
      );

      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }

      throw new InternalServerErrorException(
        "Unable to fetch BM review queue.",
      );
    }
  }

  async getChargesApprovedToBm(actor?: any) {
    try {
      const { whereFilter, params } = await this.buildHierarchyScopeFilter(
        actor,
        "app",
        "",
        false,
      );

      const rows = await this.dataSource.query(
        `
          SELECT
            a.id,
            a.charge_name AS chargeName,
            a.sub_text AS subText,
            a.required_stage AS requiredStage,
            a.base_amount AS baseAmount,
            a.gst_rate AS gstRate,
            a.gst_amount,
            a.gross_amount,
            a.paid_amount,
            a.waiver_amount,
            a.schedule_status,
            a.created_at AS createdAt,
            a.updated_at AS updatedAt
          FROM charges_receipts a
          INNER JOIN applications app ON app.id = a.application_id
          WHERE
            a.required_stage = 'At Login'
            AND a.schedule_status = 'submitted'
            AND ${whereFilter}
          ORDER BY a.updated_at DESC
        `,
        params,
      );

      return rows.map((row: Record<string, any>) => ({
        id: Number(row.id),
        chargeName: row.chargeName,
        subText: row.subText,
        requiredStage: row.requiredStage,
        baseAmount: Number(row.baseAmount ?? 0),
        gstRate: Number(row.gstRate ?? 0),
        gstAmount: Number(row.gstAmount ?? 0),
        grossAmount: Number(row.grossAmount ?? 0),
        paidAmount: Number(row.paidAmount ?? 0),
        waiverAmount: Number(row.waiverAmount ?? 0),
        scheduleStatus: row.scheduleStatus,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      }));
    } catch (error) {
      this.logger.error(
        "Unable to fetch BM charges approved queue",
        error instanceof Error ? error.stack : String(error),
      );

      throw new InternalServerErrorException(
        "Unable to fetch BM charges approved queue.",
      );
    }
  }

  async approveCharge(chargeId: number, _actor?: any) {
    await this.dataSource.query(
      `
      UPDATE charges_receipts
      SET
        schedule_status = 'approved',
        updated_at = NOW()
      WHERE
        id = ?
        AND schedule_status = 'submitted'
    `,
      [chargeId],
    );

    return {
      success: true,
      message: "Charge approved successfully.",
      chargeId,
    };
  }

  async getApprovedToBmCases(actor?: any) {
    try {
      const { whereFilter, params } = await this.buildHierarchyScopeFilter(
        actor,
        "a",
        "rm",
        false,
      );

      const rows = await this.dataSource.query(
        `
          SELECT
            a.id,
            a.application_number AS applicationNumber,
            a.customer_name AS customerName,
            a.mobile AS mobileNumber,
            a.pan AS panNumber,
            a.requested_amount AS requestedAmount,
            a.stage,
            a.status,
            a.version,
            a.assigned_to AS assignedTo,
            a.product_id AS productId,
            a.sent_to_partner_id AS sentToPartnerId,
            a.sent_to_partner_at AS sentToPartnerAt,
            a.partner_remarks AS partnerRemarks,
            a.partner_outcome AS partnerOutcome,
            a.partner_outcome_notes AS partnerOutcomeNotes,
            a.partner_outcome_updated_at AS partnerOutcomeUpdatedAt,
            a.bm_remarks AS bmRemarks,
            a.bm_decided_at AS bmDecidedAt,
            a.created_at AS createdAt,
            a.updated_at AS updatedAt,
            rm.name AS rmName,
            rm.mobile AS rmMobile,
            p.name AS productName,
            p.code AS productCode,
            pt.name AS sentToPartnerName,
            pt.code AS sentToPartnerCode,
            cp.property_city AS propertyCity,
            cp.property_state AS propertyState
          FROM applications a
          LEFT JOIN users rm ON rm.id = a.created_by
          LEFT JOIN products p ON p.id = a.product_id
          LEFT JOIN partners pt ON pt.id = a.sent_to_partner_id
          LEFT JOIN customer_profiles cp ON cp.application_id = a.id
          WHERE
            a.stage = 'BM'
            AND a.status = 'BM_APPROVED'
            AND ${whereFilter}
          ORDER BY COALESCE(a.sent_to_partner_at, a.updated_at) DESC
        `,
        params,
      );

      return rows.map((row: Record<string, any>) => ({
        id: Number(row.id),
        applicationNumber: row.applicationNumber,
        customerName: row.customerName,
        mobileNumber: row.mobileNumber,
        panNumber: row.panNumber,
        requestedAmount: Number(row.requestedAmount ?? 0),
        stage: row.stage,
        status: row.status,
        version: Number(row.version ?? 0),
        assignedTo:
          row.assignedTo !== null && row.assignedTo !== undefined
            ? Number(row.assignedTo)
            : null,
        productId: row.productId ? Number(row.productId) : null,
        productName: row.productName ?? null,
        productCode: row.productCode ?? null,
        sentToPartnerId: row.sentToPartnerId
          ? Number(row.sentToPartnerId)
          : null,
        sentToPartnerName: row.sentToPartnerName ?? null,
        sentToPartnerCode: row.sentToPartnerCode ?? null,
        sentToPartnerAt: row.sentToPartnerAt ?? null,
        partnerRemarks: row.partnerRemarks ?? null,
        partnerOutcome: row.partnerOutcome ?? "PENDING",
        partnerOutcomeNotes: row.partnerOutcomeNotes ?? null,
        partnerOutcomeUpdatedAt: row.partnerOutcomeUpdatedAt ?? null,
        bmRemarks: row.bmRemarks ?? null,
        bmDecidedAt: row.bmDecidedAt ?? null,
        rmName: row.rmName ?? null,
        rmMobile: row.rmMobile ?? null,
        propertyCity: row.propertyCity ?? null,
        propertyState: row.propertyState ?? null,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      }));
    } catch (error) {
      this.logger.error(
        "Unable to fetch BM approved cases",
        error instanceof Error ? error.stack : String(error),
      );

      throw new InternalServerErrorException(
        "Unable to fetch BM approved cases.",
      );
    }
  }

  /**
   * Save draft BM remarks without changing workflow stage/status.
   */
  async saveDraft(applicationId: number, body: any, actor?: Actor) {
    this.assertBmDecisionRole(actor);

    const application = await this.dataSource
      .getRepository(Application)
      .findOne({ where: { id: applicationId } });
    if (!application) {
      throw new NotFoundException(`Application ${applicationId} was not found.`);
    }

    const remarks = String(body?.remarks ?? "").trim();
    if (remarks) {
      application.bmRemarks = remarks;
    }
    if (body?.partnerId) {
      application.sentToPartnerId = Number(body.partnerId);
    }
    if (body?.partnerRemarks !== undefined) {
      application.partnerRemarks = String(body.partnerRemarks || "").trim() || null;
    }
    if (actor?.id) {
      application.updatedBy = Number(actor.id);
    }

    await this.dataSource.getRepository(Application).save(application);

    return {
      success: true,
      message: "BM review draft saved successfully.",
      data: {
        applicationId: Number(application.id),
        bmRemarks: application.bmRemarks ?? "",
        sentToPartnerId: application.sentToPartnerId
          ? Number(application.sentToPartnerId)
          : null,
      },
    };
  }

  /**
   * Execute BM decision:
   * - APPROVE_TO_PARTNER: Approve lead & route to an onboarded active Partner
   * - QUERY: Return lead back to RM (BM_QUERY)
   * - REJECT: Reject lead (BM_REJECTED)
   */
  async submitDecision(applicationId: number, body: any, actor?: Actor) {
    this.assertBmDecisionRole(actor);

    const rawDecision = String(body?.decision || "APPROVE_TO_PARTNER")
      .trim()
      .toUpperCase();

    const remarks = String(body?.remarks ?? "").trim();
    const partnerRemarks = String(body?.partnerRemarks ?? "").trim();

    return this.dataSource.transaction(async (manager) => {
      const appRepo = manager.getRepository(Application);
      const application = await appRepo.findOne({
        where: { id: applicationId },
        lock: { mode: "pessimistic_write" },
      });

      if (!application) {
        throw new NotFoundException(
          `Application ${applicationId} was not found.`,
        );
      }

      const currentStage = String(application.stage || "").toUpperCase();
      const currentStatus = String(application.status || "").toUpperCase();

      if (
        currentStage !== ApplicationStage.BM &&
        !["BM_PENDING", "SUBMITTED_TO_BM"].includes(currentStatus)
      ) {
        throw new BadRequestException(
          `Application must be in BM stage (BM_PENDING) for BM review. Current state is ${currentStage}/${currentStatus}.`,
        );
      }

      if (
        currentStatus !== ApplicationStatus.BM_PENDING &&
        currentStatus !== ApplicationStatus.SUBMITTED_TO_BM
      ) {
        throw new BadRequestException(
          `Application status must be BM_PENDING before BM decision. Current status is ${currentStatus}.`,
        );
      }

      // Normalize legacy SUBMITTED_TO_BM stage if needed before workflow transition
      if (currentStage !== ApplicationStage.BM) {
        application.stage = ApplicationStage.BM;
        await appRepo.save(application);
      }

      const now = new Date();
      const actorId = Number(actor?.id) || undefined;

      if (
        rawDecision === "REJECT" ||
        rawDecision === "REJECTED"
      ) {
        if (!remarks) {
          throw new BadRequestException(
            "Rejection remarks are required when rejecting a lead.",
          );
        }

        const movement = await this.workflowTransitions.move({
          applicationId,
          action: "BM_REJECT",
          remarks,
          payload: body,
          actor: actor || {},
          manager,
        });

        const updatedApp = movement.data.application;
        updatedApp.bmRemarks = remarks;
        updatedApp.bmDecidedAt = now;
        updatedApp.bmDecidedBy = actorId ?? null;
        await appRepo.save(updatedApp);

        await manager.save(
          WorkflowHistory,
          manager.create(WorkflowHistory, {
            applicationId,
            fromRole: ApplicationStage.BM,
            toRole: ApplicationStage.BM,
            action: "BM_REJECTED" as any,
            remarks,
            actionBy: actorId,
          }),
        );

        await manager.save(
          AuditLog,
          manager.create(AuditLog, {
            action: "BM_REJECTED",
            entityName: "applications",
            entityId: applicationId,
            snapshot: {
              decision: "REJECTED",
              fromStatus: currentStatus,
              toStatus: ApplicationStatus.BM_REJECTED,
              remarks,
            },
            createdBy: actorId,
          }),
        );

        return {
          success: true,
          message: "Lead rejected by BM.",
          data: updatedApp,
        };
      }

      if (
        rawDecision === "QUERY" ||
        rawDecision === "HOLD_QUERY"
      ) {
        if (!remarks) {
          throw new BadRequestException(
            "Remarks are required when raising a query to RM.",
          );
        }

        const rmOwnerId = Number(application.createdBy || 0) || undefined;
        const movement = await this.workflowTransitions.move({
          applicationId,
          action: "BM_QUERY_TO_RM",
          assignedToUserId: rmOwnerId,
          remarks,
          payload: body,
          actor: actor || {},
          manager,
        });

        const updatedApp = movement.data.application;
        updatedApp.bmRemarks = remarks;
        updatedApp.bmDecidedAt = now;
        updatedApp.bmDecidedBy = actorId ?? null;
        await appRepo.save(updatedApp);

        await manager.save(
          WorkflowHistory,
          manager.create(WorkflowHistory, {
            applicationId,
            fromRole: ApplicationStage.BM,
            toRole: ApplicationStage.RM,
            action: "BM_QUERY_RAISED" as any,
            remarks,
            actionBy: actorId,
          }),
        );

        await manager.save(
          AuditLog,
          manager.create(AuditLog, {
            action: "BM_QUERY_RAISED",
            entityName: "applications",
            entityId: applicationId,
            snapshot: {
              decision: "QUERY",
              fromStatus: currentStatus,
              toStatus: ApplicationStatus.BM_QUERY,
              returnedToRmId: rmOwnerId ?? null,
              remarks,
            },
            createdBy: actorId,
          }),
        );

        return {
          success: true,
          message: "Query raised and lead returned to RM.",
          data: updatedApp,
        };
      }

      // Default: APPROVE_TO_PARTNER
      const partnerId = Number(body?.partnerId);
      if (!Number.isFinite(partnerId) || partnerId <= 0) {
        throw new BadRequestException(
          "Please select an onboarded active Partner to send this approved lead.",
        );
      }

      const partner = await manager.getRepository(Partner).findOne({
        where: { id: partnerId },
      });
      if (!partner) {
        throw new NotFoundException(`Selected partner (${partnerId}) was not found.`);
      }
      if (partner.status !== PartnerStatus.ACTIVE) {
        throw new BadRequestException(
          `Partner "${partner.name}" is currently ${partner.status}. Please choose an ACTIVE partner.`,
        );
      }

      const finalRemarks =
        remarks || `Approved by BM and sent to partner ${partner.name}.`;

      const movement = await this.workflowTransitions.move({
        applicationId,
        action: "BM_APPROVE_TO_PARTNER",
        remarks: finalRemarks,
        payload: { ...body, partnerId: Number(partner.id), partnerName: partner.name },
        actor: actor || {},
        manager,
      });

      const updatedApp = movement.data.application;
      updatedApp.sentToPartnerId = Number(partner.id);
      updatedApp.sentToPartnerAt = now;
      updatedApp.sentToPartnerBy = actorId ?? null;
      updatedApp.partnerRemarks = partnerRemarks || finalRemarks;
      updatedApp.bmRemarks = finalRemarks;
      updatedApp.bmDecidedAt = now;
      updatedApp.bmDecidedBy = actorId ?? null;
      await appRepo.save(updatedApp);

      await manager.save(
        WorkflowHistory,
        manager.create(WorkflowHistory, {
          applicationId,
          fromRole: ApplicationStage.BM,
          toRole: ApplicationStage.BM,
          action: "BM_APPROVED_TO_PARTNER" as any,
          remarks: `${finalRemarks} (Partner: ${partner.name})`,
          actionBy: actorId,
        }),
      );

      await manager.save(
        AuditLog,
        manager.create(AuditLog, {
          action: "BM_APPROVED_TO_PARTNER",
          entityName: "applications",
          entityId: applicationId,
          snapshot: {
            decision: "APPROVED",
            fromStatus: currentStatus,
            toStatus: ApplicationStatus.BM_APPROVED,
            partnerId: Number(partner.id),
            partnerName: partner.name,
            partnerCode: partner.code,
            remarks: finalRemarks,
          },
          createdBy: actorId,
        }),
      );

      return {
        success: true,
        message: `Lead approved by BM and sent to partner ${partner.name}.`,
        data: {
          ...updatedApp,
          sentToPartnerName: partner.name,
          sentToPartnerCode: partner.code,
        },
      };
    });
  }

  /**
   * Reassign or update the onboarded partner on an already BM-approved lead.
   */
  async reassignPartner(applicationId: number, body: any, actor?: Actor) {
    this.assertBmDecisionRole(actor);

    const partnerId = Number(body?.partnerId);
    if (!Number.isFinite(partnerId) || partnerId <= 0) {
      throw new BadRequestException("Valid partnerId is required.");
    }

    return this.dataSource.transaction(async (manager) => {
      const appRepo = manager.getRepository(Application);
      const application = await appRepo.findOne({
        where: { id: applicationId },
        lock: { mode: "pessimistic_write" },
      });

      if (!application) {
        throw new NotFoundException(`Application ${applicationId} was not found.`);
      }

      if (String(application.status || "").toUpperCase() !== ApplicationStatus.BM_APPROVED) {
        throw new BadRequestException(
          "Partner can only be updated on BM_APPROVED leads.",
        );
      }

      const partner = await manager.getRepository(Partner).findOne({
        where: { id: partnerId },
      });
      if (!partner || partner.status !== PartnerStatus.ACTIVE) {
        throw new BadRequestException("Selected partner must exist and be ACTIVE.");
      }

      const previousPartnerId = application.sentToPartnerId
        ? Number(application.sentToPartnerId)
        : null;
      const now = new Date();
      const actorId = Number(actor?.id) || undefined;
      const partnerRemarks = String(body?.partnerRemarks || body?.remarks || "").trim();

      application.sentToPartnerId = Number(partner.id);
      application.sentToPartnerAt = now;
      application.sentToPartnerBy = actorId ?? null;
      if (partnerRemarks) {
        application.partnerRemarks = partnerRemarks;
      }
      if (actorId) {
        application.updatedBy = actorId;
      }

      const saved = await appRepo.save(application);

      await manager.save(
        AuditLog,
        manager.create(AuditLog, {
          action: "PARTNER_REASSIGNED",
          entityName: "applications",
          entityId: applicationId,
          snapshot: {
            previousPartnerId,
            newPartnerId: Number(partner.id),
            newPartnerName: partner.name,
            remarks: partnerRemarks || null,
          },
          createdBy: actorId,
        }),
      );

      return {
        success: true,
        message: `Lead routed to partner ${partner.name}.`,
        data: {
          ...saved,
          sentToPartnerName: partner.name,
          sentToPartnerCode: partner.code,
        },
      };
    });
  }

  async getReview(applicationId: number) {
    try {
      const rows = await this.dataSource.query(
        `
        SELECT
          a.id,
          a.application_number AS applicationNumber,
          a.customer_name AS applicationCustomerName,
          a.mobile AS applicationMobile,
          a.pan AS applicationPan,
          a.requested_amount AS requestedAmount,
          a.stage,
          a.status,
          a.version,
          a.assigned_to AS assignedTo,
          a.product_id AS productId,
          a.sent_to_partner_id AS sentToPartnerId,
          a.sent_to_partner_at AS sentToPartnerAt,
          a.partner_remarks AS partnerRemarks,
          a.partner_outcome AS partnerOutcome,
          a.partner_outcome_notes AS partnerOutcomeNotes,
          a.partner_outcome_updated_at AS partnerOutcomeUpdatedAt,
          a.bm_remarks AS bmRemarks,
          a.bm_decided_at AS bmDecidedAt,
          a.rm_with_customer_photo_url AS rmWithCustomerPhotoUrl,
          a.rm_with_customer_photo_at AS rmWithCustomerPhotoAt,
          a.rm_with_customer_lat AS rmWithCustomerLat,
          a.rm_with_customer_lng AS rmWithCustomerLng,
          a.created_at AS applicationCreatedAt,
          a.updated_at AS applicationUpdatedAt,

          rm.name AS rmName,
          rm.mobile AS rmMobile,
          rm.selfie_url AS rmSelfieUrl,
          p.name AS productName,
          p.code AS productCode,
          pt.name AS sentToPartnerName,
          pt.code AS sentToPartnerCode,

          cp.customer_type AS customerType,
          cp.first_name AS firstName,
          cp.middle_name AS middleName,
          cp.last_name AS lastName,
          cp.mobile AS customerMobile,
          cp.email,
          cp.dob,
          cp.gender,
          cp.marital_status AS maritalStatus,
          cp.education,
          cp.occupation_type AS occupationType,
          cp.business_name AS businessName,
          cp.designation,

          cp.monthly_income AS monthlyIncome,
          cp.annual_income AS annualIncome,

          cp.pan_number AS customerPan,
          cp.pan_verified AS panVerified,
          cp.aadhaar_number AS aadhaarNumber,
          cp.aadhaar_verified AS aadhaarVerified,
          cp.ckyc_number AS ckycNumber,
          cp.ckyc_verified AS ckycVerified,

          cp.bureau_score AS bureauScore,
          cp.bureau_status AS bureauStatus,

          cp.current_address AS currentAddress,
          cp.current_city AS currentCity,
          cp.current_state AS currentState,
          cp.current_pincode AS currentPincode,

          cp.permanent_address AS permanentAddress,
          cp.permanent_city AS permanentCity,
          cp.permanent_state AS permanentState,
          cp.permanent_pincode AS permanentPincode,

          cp.property_type AS propertyType,
          cp.property_address AS propertyAddress,
          cp.property_city AS propertyCity,
          cp.property_state AS propertyState,
          cp.property_pincode AS propertyPincode,
          cp.ownership_type AS ownershipType,
          cp.market_value AS marketValue,
          cp.distress_value AS distressValue,

          cp.bank_name AS bankName,
          cp.account_number AS accountNumber,
          cp.ifsc,
          cp.branch_name AS branchName,
          cp.average_balance AS averageBalance,

          cp.foir,
          cp.eligible_amount AS eligibleAmount,
          cp.roi,
          cp.tenure,
          cp.emi,

          cp.recommended_amount AS recommendedAmount,
          cp.recommended_roi AS recommendedRoi,
          cp.recommended_tenure AS recommendedTenure,
          cp.rm_recommendation AS rmRecommendation,
          cp.remarks AS rmRemarks

        FROM applications a
        LEFT JOIN customer_profiles cp ON cp.application_id = a.id
        LEFT JOIN users rm ON rm.id = a.created_by
        LEFT JOIN products p ON p.id = a.product_id
        LEFT JOIN partners pt ON pt.id = a.sent_to_partner_id
        WHERE a.id = ?
        LIMIT 1
      `,
        [applicationId],
      );

      if (!rows.length) {
        throw new NotFoundException(
          `Application ${applicationId} was not found.`,
        );
      }

      const row = rows[0];

      const [documentRows, visitRows, activePartnerRows] = await Promise.all([
        this.dataSource.query(
          `
          SELECT
            id,
            document_type AS documentType,
            document_name AS documentName,
            document_source AS documentSource,
            file_name AS fileName,
            file_path AS filePath,
            file_size AS fileSize,
            mime_type AS mimeType,
            status,
            created_at AS createdAt
          FROM documents
          WHERE application_id = ?
          ORDER BY created_at DESC
          `,
          [applicationId],
        ),
        this.dataSource.query(
          `
          SELECT
            id,
            visit_type AS visitType,
            visit_date AS visitDate,
            visit_status AS visitStatus,
            visit_result AS visitResult,
            property_category AS propertyCategory,
            property_type AS propertyType,
            remarks,
            latitude,
            longitude,
            updated_at AS updatedAt
          FROM visits
          WHERE application_id = ?
          ORDER BY updated_at DESC
          `,
          [applicationId],
        ),
        this.dataSource.query(
          `
          SELECT id, name, code, lanPrefix, status
          FROM partners
          WHERE status = 'ACTIVE'
          ORDER BY name ASC
          `,
        ),
      ]);

      const toNumberOrNull = (value: unknown): number | null => {
        if (value === null || value === undefined || value === "") {
          return null;
        }
        const numberValue = Number(value);
        return Number.isFinite(numberValue) ? numberValue : null;
      };

      const requestedAmount = toNumberOrNull(row.requestedAmount);
      const marketValue = toNumberOrNull(row.marketValue);
      const distressValue = toNumberOrNull(row.distressValue);

      const indicativeLtv =
        requestedAmount !== null && marketValue !== null && marketValue > 0
          ? Number(((requestedAmount / marketValue) * 100).toFixed(2))
          : null;

      const distressLtv =
        requestedAmount !== null && distressValue !== null && distressValue > 0
          ? Number(((requestedAmount / distressValue) * 100).toFixed(2))
          : null;

      const fullName = [row.firstName, row.middleName, row.lastName]
        .filter(Boolean)
        .join(" ");

      const statusUpper = String(row.status || "").toUpperCase();
      const isBmApproved = statusUpper === "BM_APPROVED";
      const isBmRejected = statusUpper === "BM_REJECTED" || statusUpper === "REJECTED";
      const isBmQuery = statusUpper === "BM_QUERY";
      const hasVisitsOrDocs = visitRows.length > 0 || documentRows.length > 0;

      const visitWithCoords = visitRows.find(
        (v: Record<string, any>) =>
          v.latitude !== null &&
          v.latitude !== undefined &&
          v.longitude !== null &&
          v.longitude !== undefined,
      );
      const geoDistanceKm = calculateHaversineKm(
        row.rmWithCustomerLat,
        row.rmWithCustomerLng,
        visitWithCoords?.latitude,
        visitWithCoords?.longitude,
      );
      const geoCheck =
        geoDistanceKm !== null
          ? {
              distanceKm: geoDistanceKm,
              isConsistent: geoDistanceKm <= 15,
              status: geoDistanceKm <= 15 ? "VERIFIED" : "WARNING",
              visitLat: Number(visitWithCoords.latitude),
              visitLng: Number(visitWithCoords.longitude),
              selfieLat: Number(row.rmWithCustomerLat),
              selfieLng: Number(row.rmWithCustomerLng),
            }
          : {
              distanceKm: null,
              isConsistent: null,
              status: "UNAVAILABLE",
              visitLat: visitWithCoords?.latitude ? Number(visitWithCoords.latitude) : null,
              visitLng: visitWithCoords?.longitude ? Number(visitWithCoords.longitude) : null,
              selfieLat: row.rmWithCustomerLat ? Number(row.rmWithCustomerLat) : null,
              selfieLng: row.rmWithCustomerLng ? Number(row.rmWithCustomerLng) : null,
            };

      return {
        application: {
          id: Number(row.id),
          applicationNumber: row.applicationNumber,
          customerName: fullName || row.applicationCustomerName,
          mobileNumber: row.customerMobile || row.applicationMobile,
          panNumber: row.customerPan || row.applicationPan,
          requestedAmount,
          stage: row.stage,
          status: row.status,
          version: Number(row.version ?? 0),
          assignedTo:
            row.assignedTo !== null ? Number(row.assignedTo) : null,
          productId: row.productId ? Number(row.productId) : null,
          productName: row.productName ?? null,
          productCode: row.productCode ?? null,
          rmName: row.rmName ?? null,
          rmMobile: row.rmMobile ?? null,
          createdAt: row.applicationCreatedAt,
          updatedAt: row.applicationUpdatedAt,
        },

        partnerRouting: {
          sentToPartnerId: row.sentToPartnerId
            ? Number(row.sentToPartnerId)
            : null,
          sentToPartnerName: row.sentToPartnerName ?? null,
          sentToPartnerCode: row.sentToPartnerCode ?? null,
          sentToPartnerAt: row.sentToPartnerAt ?? null,
          partnerRemarks: row.partnerRemarks ?? null,
          partnerOutcome: row.partnerOutcome ?? "PENDING",
          partnerOutcomeNotes: row.partnerOutcomeNotes ?? null,
          partnerOutcomeUpdatedAt: row.partnerOutcomeUpdatedAt ?? null,
          bmRemarks: row.bmRemarks ?? "",
          bmDecidedAt: row.bmDecidedAt ?? null,
        },

        verificationMedia: {
          rmWithCustomerPhotoUrl: row.rmWithCustomerPhotoUrl ?? null,
          rmWithCustomerPhotoAt: row.rmWithCustomerPhotoAt ?? null,
          rmWithCustomerLat: row.rmWithCustomerLat
            ? Number(row.rmWithCustomerLat)
            : null,
          rmWithCustomerLng: row.rmWithCustomerLng
            ? Number(row.rmWithCustomerLng)
            : null,
          rmSelfieUrl: row.rmSelfieUrl ?? null,
          geoCheck,
        },

        activePartners: activePartnerRows.map((pt: Record<string, any>) => ({
          id: Number(pt.id),
          name: pt.name,
          code: pt.code,
          lanPrefix: pt.lanPrefix,
          status: pt.status,
        })),

        documents: documentRows.map((doc: Record<string, any>) => {
          const normalizedPath = String(doc.filePath || "").replace(/\\/g, "/");
          const uploadsIdx = normalizedPath.toLowerCase().indexOf("/uploads/");
          const fileUrl =
            uploadsIdx >= 0
              ? normalizedPath.slice(uploadsIdx)
              : normalizedPath.startsWith("uploads/")
              ? `/${normalizedPath}`
              : normalizedPath || null;

          return {
            id: Number(doc.id),
            documentType: doc.documentType,
            documentName: doc.documentName,
            documentSource: doc.documentSource,
            fileName: doc.fileName,
            fileUrl,
            fileSize: Number(doc.fileSize ?? 0),
            mimeType: doc.mimeType,
            status: doc.status,
            createdAt: doc.createdAt,
          };
        }),

        visits: visitRows.map((v: Record<string, any>) => ({
          id: Number(v.id),
          visitType: v.visitType,
          visitDate: v.visitDate,
          visitStatus: v.visitStatus,
          visitResult: v.visitResult,
          propertyCategory: v.propertyCategory,
          propertyType: v.propertyType,
          remarks: v.remarks,
          latitude: v.latitude,
          longitude: v.longitude,
          updatedAt: v.updatedAt,
        })),

        applicant: {
          fullName,
          customerType: row.customerType,
          firstName: row.firstName,
          middleName: row.middleName,
          lastName: row.lastName,
          mobile: row.customerMobile || row.applicationMobile,
          email: row.email,
          dob: row.dob,
          gender: row.gender,
          maritalStatus: row.maritalStatus,
          education: row.education,
          occupationType: row.occupationType,
          businessName: row.businessName,
          designation: row.designation,
        },

        kycSummary: {
          panNumber: row.customerPan || row.applicationPan,
          panVerified: Boolean(Number(row.panVerified ?? 0)),
          aadhaarNumber: row.aadhaarNumber,
          aadhaarVerified: Boolean(Number(row.aadhaarVerified ?? 0)),
          ckycNumber: row.ckycNumber,
          ckycVerified: Boolean(Number(row.ckycVerified ?? 0)),
        },

        bureauSummary: {
          score: toNumberOrNull(row.bureauScore),
          status: row.bureauStatus ?? "NOT_PULLED",
        },

        addressSummary: {
          current: {
            address: row.currentAddress,
            city: row.currentCity,
            state: row.currentState,
            pincode: row.currentPincode,
          },
          permanent: {
            address: row.permanentAddress,
            city: row.permanentCity,
            state: row.permanentState,
            pincode: row.permanentPincode,
          },
        },

        propertySummary: {
          type: row.propertyType,
          address: row.propertyAddress,
          city: row.propertyCity,
          state: row.propertyState,
          pincode: row.propertyPincode,
          ownershipType: row.ownershipType,
          marketValue,
          distressValue,
          indicativeLtv,
          distressLtv,
        },

        financialSummary: {
          monthlyIncome: toNumberOrNull(row.monthlyIncome),
          annualIncome: toNumberOrNull(row.annualIncome),
          averageBalance: toNumberOrNull(row.averageBalance),
          foir: toNumberOrNull(row.foir),
          eligibleAmount: toNumberOrNull(row.eligibleAmount),
          roi: toNumberOrNull(row.roi),
          tenure: toNumberOrNull(row.tenure),
          emi: toNumberOrNull(row.emi),
        },

        bankSummary: {
          bankName: row.bankName,
          accountNumber: row.accountNumber,
          ifsc: row.ifsc,
          branchName: row.branchName,
          averageBalance: toNumberOrNull(row.averageBalance),
        },

        rmRecommendation: {
          recommendedAmount: toNumberOrNull(row.recommendedAmount),
          recommendedRoi: toNumberOrNull(row.recommendedRoi),
          recommendedTenure: toNumberOrNull(row.recommendedTenure),
          recommendation: row.rmRecommendation,
          remarks: row.rmRemarks,
        },

        stages: [
          { key: "LEAD", label: "Lead Created", status: "completed" },
          {
            key: "VISITS_DOCS",
            label: "Visits & Documents",
            status: hasVisitsOrDocs || statusUpper !== "DRAFT" ? "completed" : "current",
          },
          {
            key: "BM_REVIEW",
            label: isBmQuery ? "Returned to RM (Query)" : "BM Review",
            status: isBmApproved || isBmRejected ? "completed" : "current",
          },
          {
            key: "PARTNER_DISPATCH",
            label: isBmRejected
              ? "Rejected"
              : row.sentToPartnerName
              ? `Sent to ${row.sentToPartnerName}`
              : "Send to Partner",
            status: isBmApproved || isBmRejected ? "completed" : "pending",
          },
        ],

        checklist: [
          {
            id: 1,
            code: "APPLICANT_REVIEWED",
            title: "Applicant details reviewed",
            checked: isBmApproved,
          },
          {
            id: 2,
            code: "KYC_REVIEWED",
            title: "KYC verification & documents reviewed",
            checked: isBmApproved,
          },
          {
            id: 3,
            code: "BUREAU_REVIEWED",
            title: "Bureau score and status reviewed",
            checked: isBmApproved,
          },
          {
            id: 4,
            code: "PROPERTY_REVIEWED",
            title: "Property and visit observations reviewed",
            checked: isBmApproved,
          },
          {
            id: 5,
            code: "FINANCIAL_REVIEWED",
            title: "Income, FOIR and eligibility reviewed",
            checked: isBmApproved,
          },
          {
            id: 6,
            code: "BANKING_REVIEWED",
            title: "Banking information reviewed",
            checked: isBmApproved,
          },
          {
            id: 7,
            code: "RM_RECOMMENDATION_REVIEWED",
            title: "RM recommendation reviewed",
            checked: isBmApproved,
          },
          {
            id: 8,
            code: "NO_MAJOR_NEGATIVE",
            title: "No unresolved major negative finding",
            checked: isBmApproved,
          },
        ],

        review: {
          sourcingQuality: "Good",
          geoDecision: "Within Policy",
          preliminaryEligibility: "Eligible",
          remarks: row.bmRemarks ?? "",
          partnerId: row.sentToPartnerId ? String(row.sentToPartnerId) : "",
          partnerRemarks: row.partnerRemarks ?? "",
        },
      };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      this.logger.error(
        `Unable to fetch BM review for application ${applicationId}`,
        error instanceof Error ? error.stack : String(error),
      );

      throw new InternalServerErrorException(
        "Unable to fetch BM review details.",
      );
    }
  }
}
