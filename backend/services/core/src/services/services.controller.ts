import { Body, Controller, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, CurrentUser, Roles } from '@nit-help/microservice-common';
import { UserRole } from '@nit-help/shared';
import { TicketPriority } from '.prisma/core-client';
import { ServicesService } from './services.service';

@ApiTags('Services')
@ApiBearerAuth()
@Controller('services')
export class ServicesController {
  constructor(private readonly servicesService: ServicesService) {}

  @Get('categories')
  @ApiOperation({ summary: 'فهرست دسته‌بندی‌های خدمات دانشگاه همراه با خدمات تابعه' })
  async getCategories(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('includeInactive') includeInactive?: string,
  ) {
    const onlyActive = actor.role === UserRole.ADMIN ? includeInactive !== 'true' : true;
    return this.servicesService.getCategories(onlyActive, actor);
  }

  @Post('categories')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'ایجاد دسته‌بندی خدمات جدید (فقط مدیر سیستم)' })
  async createCategory(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: { name: string; description?: string; icon?: string; displayOrder?: number },
  ) {
    return this.servicesService.createCategory(body, actor);
  }

  @Patch('categories/:id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'ویرایش دسته‌بندی خدمات (فقط مدیر سیستم)' })
  async updateCategory(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: { name?: string; description?: string; icon?: string; displayOrder?: number; isActive?: boolean },
  ) {
    return this.servicesService.updateCategory(id, body, actor);
  }

  @Get()
  @ApiOperation({ summary: 'فهرست تمامی خدمات فعال دانشگاه' })
  async getServices(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('categoryId') categoryId?: string,
    @Query('departmentId') departmentId?: string,
    @Query('includeInactive') includeInactive?: string,
  ) {
    const onlyActive = actor.role === UserRole.ADMIN ? includeInactive !== 'true' : true;
    return this.servicesService.getServices(
      {
        categoryId,
        departmentId,
        onlyActive,
      },
      actor,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'مشخصات کامل یک خدمت' })
  async getServiceById(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.servicesService.getServiceById(id, actor);
  }

  @Get(':id/specialists')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'فهرست کارشناسان مسئول یک خدمت' })
  async getServiceSpecialists(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.servicesService.getServiceSpecialists(id, actor);
  }

  @Put(':id/specialists')
  @Roles(UserRole.ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'تنظیم کارشناسان مسئول خدمت (حداقل یک کارشناس فعال برای خدمات فعال)' })
  async updateServiceSpecialists(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: { specialistIds: string[] },
  ) {
    return this.servicesService.updateServiceSpecialists(id, body.specialistIds || [], actor);
  }

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'ایجاد خدمت جدید (فقط مدیر سیستم)' })
  async createService(
    @CurrentUser() actor: AuthenticatedUser,
    @Body()
    body: {
      name: string;
      description?: string;
      categoryId: string;
      departmentId: string;
      defaultPriority?: TicketPriority;
      targetResolutionHours?: number;
      isActive?: boolean;
      specialistIds?: string[];
    },
  ) {
    return this.servicesService.createService(body, actor);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'ویرایش مشخصات خدمت (فقط مدیر سیستم)' })
  async updateService(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Body()
    body: {
      name?: string;
      description?: string;
      categoryId?: string;
      departmentId?: string;
      defaultPriority?: TicketPriority;
      targetResolutionHours?: number;
      isActive?: boolean;
      specialistIds?: string[];
    },
  ) {
    return this.servicesService.updateService(id, body, actor);
  }
}
