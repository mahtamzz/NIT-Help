import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Optional,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  encodeUserContext,
  GATEWAY_HEADERS,
  Public,
} from '@nit-help/microservice-common';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import {
  LoginRateLimiterService,
  LoginRateLimitException,
} from './login-rate-limiter.service';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @Optional() private readonly loginRateLimiter?: LoginRateLimiterService,
  ) {}

  private extractClientIp(req: Request): string {
    const realIp = req.headers?.['x-real-ip'];
    if (typeof realIp === 'string' && realIp.trim()) {
      return realIp.trim();
    }
    const forwardedFor = req.headers?.['x-forwarded-for'];
    if (typeof forwardedFor === 'string' && forwardedFor.trim()) {
      const first = forwardedFor.split(',')[0]?.trim();
      if (first) return first;
    } else if (Array.isArray(forwardedFor) && forwardedFor[0]) {
      const first = forwardedFor[0].split(',')[0]?.trim();
      if (first) return first;
    }
    return req.ip || req.socket?.remoteAddress || 'unknown';
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'ورود به سامانه با کد ملی و رمز عبور' })
  async login(
    @Body() body: { nationalId?: string; password?: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const clientIp = this.extractClientIp(req);
    const nationalId = body?.nationalId || '';

    try {
      await this.loginRateLimiter?.assertAllowed(clientIp, nationalId);
      await this.loginRateLimiter?.recordAttempt(clientIp);
    } catch (err) {
      if (err instanceof LoginRateLimitException) {
        res.setHeader('Retry-After', String(err.retryAfterSeconds));
      }
      throw err;
    }

    try {
      const user = await this.authService.validateUser(
        nationalId,
        body?.password || '',
      );
      await this.loginRateLimiter?.resetOnSuccess(clientIp, nationalId);
      return this.authService.login(user, res);
    } catch (err) {
      if (err instanceof UnauthorizedException) {
        await this.loginRateLimiter?.recordFailure(clientIp, nationalId);
      }
      throw err;
    }
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'تولید مجدد توکن دسترسی با کوکی رفرش توکن' })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const refreshToken = req.cookies?.refreshToken;
    return this.authService.refresh(refreshToken, res);
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'خروج از سامانه و حذف کوکی احراز هویت' })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.authService.logout(
      req.cookies?.refreshToken,
      res,
      req.headers?.authorization,
    );
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'دریافت مشخصات کاربر جاری وارد شده' })
  async getMe(@CurrentUser() user: any, @Req() req: Request) {
    return this.authService.getProfile(user.id, req.headers?.authorization);
  }

  @Public()
  @Get('verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'بررسی داخلی توکن برای Nginx auth_request' })
  async verify(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const user = await this.authService.verifyAccessToken(req.headers.authorization);
    res.setHeader(GATEWAY_HEADERS.USER_CONTEXT, encodeUserContext(user));
    return { valid: true };
  }
}
