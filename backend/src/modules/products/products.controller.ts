import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RoleCode } from '../../common/enums/role.enum';
import {
  CreateProductDto,
  ToggleProductStatusDto,
  UpdateProductDto,
} from './dto/product.dto';
import { ProductsService } from './products.service';

@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  findAll(
    @Query('search') search?: string,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return this.productsService.findAll(
      search,
      String(includeInactive).toLowerCase() === 'true',
    );
  }

  @Get('my')
  getMyProducts(@CurrentUser() user: { id: number; roles?: string[] }) {
    return this.productsService.getMyProducts(user);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.productsService.findOne(id);
  }

  @Post()
  @Roles(RoleCode.ADMIN)
  create(
    @Body() dto: CreateProductDto,
    @CurrentUser() user: { id: number },
  ) {
    return this.productsService.create(dto, user?.id);
  }

  @Patch(':id')
  @Roles(RoleCode.ADMIN)
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProductDto,
    @CurrentUser() user: { id: number },
  ) {
    return this.productsService.update(id, dto, user?.id);
  }

  @Patch(':id/status')
  @Roles(RoleCode.ADMIN)
  toggleStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ToggleProductStatusDto,
    @CurrentUser() user: { id: number },
  ) {
    return this.productsService.toggleStatus(id, dto.isActive, user?.id);
  }
}
