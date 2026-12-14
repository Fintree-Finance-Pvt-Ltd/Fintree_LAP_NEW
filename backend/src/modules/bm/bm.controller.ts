import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from "@nestjs/common";
import { CurrentUser } from "src/common/decorators/current-user.decorator";
import { Actor } from "../applications/applications.service";
import { BmReviewsService } from "./bm.service";

@Controller("bm-reviews")
export class BmController {
  constructor(private readonly bmReviewsService: BmReviewsService) {}

  // GET /api/bm-reviews/queue?status=BM_PENDING|BM_APPROVED|BM_QUERY|BM_REJECTED|ALL
  @Get("queue")
  async getSubmittedToBmCases(
    @CurrentUser() user: Actor,
    @Query("status") status?: string,
  ) {
    const applications = await this.bmReviewsService.getSubmittedToBmCases(
      user,
      status,
    );

    return {
      success: true,
      applications,
    };
  }

  @Get("approved")
  async getApprovedToBmCases(@CurrentUser() user: Actor) {
    const applications =
      await this.bmReviewsService.getApprovedToBmCases(user);

    return {
      success: true,
      applications,
    };
  }

  @Get("charges-approved")
  async getChargesApproved(@CurrentUser() user: Actor) {
    const charges = await this.bmReviewsService.getChargesApprovedToBm(user);

    return {
      success: true,
      charges,
    };
  }

  @Post("approve-charge/:chargeId")
  async approveCharge(
    @Param("chargeId", ParseIntPipe) chargeId: number,
    @CurrentUser() user: Actor,
  ) {
    return this.bmReviewsService.approveCharge(chargeId, user);
  }

  // GET /api/bm-reviews/application/25
  @Get("application/:applicationId")
  async getReview(
    @Param("applicationId", ParseIntPipe) applicationId: number,
  ) {
    const data = await this.bmReviewsService.getReview(applicationId);

    return {
      success: true,
      data,
    };
  }

  // POST /api/bm-reviews/application/25/draft
  @Post("application/:applicationId/draft")
  async saveDraft(
    @Param("applicationId", ParseIntPipe) applicationId: number,
    @Body() body: any,
    @CurrentUser() user: Actor,
  ) {
    return this.bmReviewsService.saveDraft(applicationId, body, user);
  }

  // POST /api/bm-reviews/application/25/decision
  @Post("application/:applicationId/decision")
  async submitDecision(
    @Param("applicationId", ParseIntPipe) applicationId: number,
    @Body() body: any,
    @CurrentUser() user: Actor,
  ) {
    return this.bmReviewsService.submitDecision(applicationId, body, user);
  }

  // POST /api/bm-reviews/application/25/raise-query
  @Post("application/:applicationId/raise-query")
  async raiseQuery(
    @Param("applicationId", ParseIntPipe) applicationId: number,
    @Body() body: any,
    @CurrentUser() user: Actor,
  ) {
    return this.bmReviewsService.submitDecision(
      applicationId,
      { ...body, decision: "QUERY" },
      user,
    );
  }

  // POST /api/bm-reviews/application/25/reject
  @Post("application/:applicationId/reject")
  async rejectCase(
    @Param("applicationId", ParseIntPipe) applicationId: number,
    @Body() body: any,
    @CurrentUser() user: Actor,
  ) {
    return this.bmReviewsService.submitDecision(
      applicationId,
      { ...body, decision: "REJECT" },
      user,
    );
  }

  // POST /api/bm-reviews/application/25/approve-to-partner
  @Post("application/:applicationId/approve-to-partner")
  async approveToPartner(
    @Param("applicationId", ParseIntPipe) applicationId: number,
    @Body() body: any,
    @CurrentUser() user: Actor,
  ) {
    return this.bmReviewsService.submitDecision(
      applicationId,
      { ...body, decision: "APPROVE_TO_PARTNER" },
      user,
    );
  }

  // POST /api/bm-reviews/application/25/reassign-partner
  @Post("application/:applicationId/reassign-partner")
  async reassignPartner(
    @Param("applicationId", ParseIntPipe) applicationId: number,
    @Body() body: any,
    @CurrentUser() user: Actor,
  ) {
    return this.bmReviewsService.reassignPartner(applicationId, body, user);
  }
}
