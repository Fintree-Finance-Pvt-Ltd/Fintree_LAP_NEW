import {
  BadRequestException,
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
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { existsSync, mkdirSync } from "fs";
import { diskStorage } from "multer";
import { extname, resolve } from "path";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { RoleCode } from "../../common/enums/role.enum";
import {
  CreateUserDto,
  ToggleUserStatusDto,
  UpdateUserDto,
} from "./dto/user.dto";
import { UsersService } from "./users.service";

const selfieUploadDirectory = resolve(process.cwd(), "uploads", "selfies");
if (!existsSync(selfieUploadDirectory)) {
  mkdirSync(selfieUploadDirectory, { recursive: true });
}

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

  @Post("me/selfie")
  @UseInterceptors(
    FileInterceptor("file", {
      storage: diskStorage({
        destination: selfieUploadDirectory,
        filename: (req: any, file, callback) => {
          const ext = (extname(file.originalname) || ".jpg").toLowerCase();
          const uid = req?.user?.id || "u";
          callback(null, `selfie-${uid}-${Date.now()}${ext}`);
        },
      }),
      limits: { fileSize: 6 * 1024 * 1024 },
      fileFilter: (_req, file, callback) => {
        if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.mimetype)) {
          return callback(
            new BadRequestException("Only JPG, PNG, or WEBP selfie images are allowed."),
            false,
          );
        }
        callback(null, true);
      },
    }),
  )
  async uploadOwnSelfie(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() actor: { id: number },
  ) {
    if (!file) {
      throw new BadRequestException("Selfie image file is required.");
    }
    const relativePath = `uploads/selfies/${file.filename}`;
    const result = await this.usersService.saveOwnSelfie(Number(actor.id), relativePath);
    return {
      success: true,
      message: "Baseline employee selfie saved successfully.",
      data: result,
    };
  }

  @Delete(":userId/selfie")
  @Roles(RoleCode.ADMIN)
  async resetSelfie(
    @Param("userId", ParseIntPipe) userId: number,
    @CurrentUser() actor?: { id?: number },
  ) {
    const data = await this.usersService.resetUserSelfie(
      userId,
      actor?.id ? Number(actor.id) : undefined,
    );
    return {
      success: true,
      message: "Employee selfie cleared. User will be prompted to capture a new selfie on next login.",
      data,
    };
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
