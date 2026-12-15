import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseBoolPipe,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import {
  CreateUserDto,
  ToggleUserStatusDto,
  UpdateUserDto,
} from "./dto/user.dto";
import { UsersService } from "./users.service";

@Controller("users")
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  async findAll(
    @Query("includeInactive", new ParseBoolPipe({ optional: true }))
    includeInactive = false,
  ) {
    const users = await this.usersService.findAll(includeInactive);
    return { success: true, users };
  }

  @Get("access-list")
  async getAccessList() {
    const users = await this.usersService.getAccessList();
    return { success: true, users };
  }

  @Get("role-access")
  async getUsersWithRolePermissions(
    @Query("includeInactive", new ParseBoolPipe({ optional: true }))
    includeInactive = false,
  ) {
    const users =
      await this.usersService.getUsersWithRolePermissions(includeInactive);
    return { success: true, users };
  }

  @Post()
  async createUser(@Body() body: CreateUserDto) {
    const user = await this.usersService.createUser(body);
    return {
      success: true,
      message: "User created successfully.",
      user,
    };
  }

  @Patch(":userId")
  async updateUser(
    @Param("userId", ParseIntPipe) userId: number,
    @Body() body: UpdateUserDto,
    @CurrentUser() actor?: { id?: number },
  ) {
    const user = await this.usersService.updateUser(
      userId,
      body,
      actor?.id ? Number(actor.id) : undefined,
    );
    return {
      success: true,
      message: "User updated successfully.",
      user,
    };
  }

  @Patch(":userId/status")
  async toggleStatus(
    @Param("userId", ParseIntPipe) userId: number,
    @Body() body: ToggleUserStatusDto,
    @CurrentUser() actor?: { id?: number },
  ) {
    const user = await this.usersService.toggleUserStatus(
      userId,
      body.isActive,
      actor?.id ? Number(actor.id) : undefined,
    );
    return {
      success: true,
      message: body.isActive
        ? "User reactivated successfully."
        : "User deactivated successfully.",
      user,
    };
  }

  @Delete(":userId")
  async deleteUser(
    @Param("userId", ParseIntPipe) userId: number,
    @CurrentUser() actor?: { id?: number },
  ) {
    const user = await this.usersService.deleteUser(
      userId,
      actor?.id ? Number(actor.id) : undefined,
    );
    return {
      success: true,
      message: "User deactivated successfully.",
      user,
    };
  }
}
