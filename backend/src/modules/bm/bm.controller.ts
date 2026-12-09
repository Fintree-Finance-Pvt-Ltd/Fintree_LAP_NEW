

import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Req,
} from "@nestjs/common";

import { BmReviewsService } from "./bm.service";
import { CurrentUser } from "src/common/decorators/current-user.decorator";
import { Actor } from "../applications/applications.service";

@Controller("bm-reviews")
export class BmController {
  constructor(
    private readonly bmReviewsService: BmReviewsService,
  ) { }

  // GET /api/bm-reviews/queue
  @Get("queue")
  async getSubmittedToBmCases(@CurrentUser() user: Actor) {
    const applications =
      await this.bmReviewsService.getSubmittedToBmCases(user);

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
    const charges =
      await this.bmReviewsService.getChargesApprovedToBm(user);

    return {
      success: true,
      charges,
    };
  }


  @Post('approve-charge/:chargeId')
  async approveCharge(
    @Param('chargeId', ParseIntPipe) chargeId: number,
    @CurrentUser() user: Actor,
  ) {
    return this.bmReviewsService.approveCharge(chargeId, user);
  }



  // GET /api/bm-reviews/application/25
  @Get("application/:applicationId")
  async getReview(
    @Param("applicationId", ParseIntPipe)
    applicationId: number,
  ) {
    const data =
      await this.bmReviewsService.getReview(
        applicationId,
      );

    return {
      success: true,
      data,
    };
  }
}