import { Module } from "@nestjs/common";
import { HierarchyModule } from "../hierarchy/hierarchy.module";
import { WorkflowModule } from "../workflow/workflow.module";
import { BmController } from "./bm.controller";
import { BmReviewsService } from "./bm.service";

@Module({
  imports: [HierarchyModule, WorkflowModule],
  controllers: [BmController],
  providers: [BmReviewsService],
  exports: [BmReviewsService],
})
export class BmModule {}
