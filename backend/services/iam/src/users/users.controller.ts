import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, CurrentUser, Roles } from '@nit-help/microservice-common';
import { UserRole as SharedUserRole } from '@nit-help/shared';
import { UserRole } from '.prisma/iam-client';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Roles(SharedUserRole.ADMIN, SharedUserRole.MANAGER)
  @ApiOperation({ summary: 'فهرست کاربران سامانه با فیلتر و صفحه‌بندی' })
  async findAll(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('role') role?: UserRole,
    @Query('departmentId') departmentId?: string,
    @Query('isActive') isActive?: string,
  ) {
    return this.usersService.findAll(
      {
        page: page ? Number(page) : undefined,
        limit: limit ? Number(limit) : undefined,
        search,
        role,
        departmentId,
        isActive: isActive !== undefined ? isActive === 'true' : undefined,
      },
      actor,
    );
  }

  @Get('specialists')
  @Roles(SharedUserRole.ADMIN, SharedUserRole.MANAGER)
  @ApiOperation({ summary: 'فهرست کارشناسان فعال جهت تخصیص تیکت' })
  async findSpecialists(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('departmentId') departmentId?: string,
  ) {
    return this.usersService.findSpecialists(departmentId, actor);
  }

  @Patch('me/email')
  @ApiOperation({ summary: 'ثبت یا ویرایش ایمیل کاربر جاری برای دریافت اطلاعیه‌ها' })
  async updateMyEmail(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: { email?: string },
  ) {
    return this.usersService.updateOwnEmail(actor.id, body.email || '');
  }

  @Patch('me/email-prompt')
  @ApiOperation({ summary: 'ثبت عدم نمایش مجدد یادآور ثبت ایمیل' })
  async dismissEmailPrompt(@CurrentUser() actor: AuthenticatedUser) {
    return this.usersService.dismissEmailPrompt(actor.id);
  }

  @Get(':id')
  @Roles(SharedUserRole.ADMIN, SharedUserRole.MANAGER)
  @ApiOperation({ summary: 'مشخصات کاربر' })
  async findOne(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.usersService.findOne(id, actor);
  }

  @Post()
  @Roles(SharedUserRole.ADMIN)
  @ApiOperation({ summary: 'ایجاد کاربر جدید (فقط مدیر سیستم)' })
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body()
    body: {
      fullName: string;
      nationalId: string;
      email?: string | null;
      password: string;
      role: UserRole;
      departmentId?: string | null;
    },
  ) {
    return this.usersService.create(body, actor);
  }

  @Patch(':id')
  @Roles(SharedUserRole.ADMIN)
  @ApiOperation({ summary: 'ویرایش مشخصات کاربر (فقط مدیر سیستم)' })
  async update(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Body()
    body: {
      fullName?: string;
      nationalId?: string;
      email?: string | null;
      role?: UserRole;
      departmentId?: string | null;
      isActive?: boolean;
      password?: string;
    },
  ) {
    return this.usersService.update(id, body, actor);
  }

  @Patch(':id/status')
  @Roles(SharedUserRole.ADMIN)
  @ApiOperation({ summary: 'تغییر وضعیت فعال/غیرفعال کاربر (فقط مدیر سیستم)' })
  async toggleStatus(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.usersService.toggleStatus(id, actor);
  }
}
