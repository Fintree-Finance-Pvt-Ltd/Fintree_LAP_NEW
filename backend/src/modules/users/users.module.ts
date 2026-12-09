import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { User } from "./entities/user.entity";
import { Role } from "../roles/entities/role.entity";
import { Partner } from "../partners/entities/partner.entity";
import { Product } from "../products/entities/product.entity";
import { HierarchyModule } from "../hierarchy/hierarchy.module";

import { UsersController } from "./users.controller";
import { UsersService } from "./users.service";

@Module({
  imports: [
    TypeOrmModule.forFeature([User, Role, Partner, Product]),
    HierarchyModule,
  ],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService, TypeOrmModule],
})
export class UsersModule {}
