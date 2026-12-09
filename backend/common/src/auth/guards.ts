import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { timingSafeEqual } from 'crypto';
import * as jwt from 'jsonwebtoken';
import { UserRole } from '@nit-help/shared';
import {
  DEFAULT_GATEWAY_SECRET,
  DEFAULT_JWT_ACCESS_SECRET,
  GATEWAY_HEADERS,
} from '../constants';
import { AuthenticatedUser, decodeUserContext } from '../contracts';
import { IS_PUBLIC_KEY, ROLES_KEY } from './decorators';

@Injectable()
export class GatewayAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest();

    // 1. Trust Nginx API Gateway auth_request context when gateway secret matches
    const gatewaySecretHeader = this.readHeader(request.headers, GATEWAY_HEADERS.GATEWAY_SECRET);
    const expectedGatewaySecret =
      process.env.GATEWAY_INTERNAL_SECRET || DEFAULT_GATEWAY_SECRET;
    const encodedContext = this.readHeader(request.headers, GATEWAY_HEADERS.USER_CONTEXT);

    if (
      gatewaySecretHeader &&
      this.safeCompareSecrets(gatewaySecretHeader, expectedGatewaySecret) &&
      encodedContext
    ) {
      const user = decodeUserContext(encodedContext);
      if (user) {
        request.user = user;
        return true;
      }
    }

    // 2. Optional fallback: verify Bearer JWT directly (disabled by default outside tests)
    if (this.isDirectJwtFallbackAllowed()) {
      const authHeader = this.readHeader(request.headers, 'authorization');
      if (authHeader?.startsWith('Bearer ')) {
        const token = authHeader.slice(7).trim();
        try {
          const payload = jwt.verify(
            token,
            process.env.JWT_ACCESS_SECRET || DEFAULT_JWT_ACCESS_SECRET,
          ) as Record<string, any>;

          if (
            !payload?.sub ||
            typeof payload.sub !== 'string' ||
            !payload?.role ||
            !Object.values(UserRole).includes(payload.role)
          ) {
            throw new UnauthorizedException('لطفاً جهت دسترسی به این بخش وارد سامانه شوید');
          }

          const user: AuthenticatedUser = {
            id: payload.sub,
            nationalId: typeof payload.nationalId === 'string' ? payload.nationalId : undefined,
            email: typeof payload.email === 'string' ? payload.email : null,
            fullName: typeof payload.fullName === 'string' ? payload.fullName : String(payload.nationalId || ''),
            role: payload.role as UserRole,
            departmentId: typeof payload.departmentId === 'string' ? payload.departmentId : null,
            departmentName: typeof payload.departmentName === 'string' ? payload.departmentName : null,
            emailPromptDismissed: Boolean(payload.emailPromptDismissed),
          };
          request.user = user;
          return true;
        } catch {
          throw new UnauthorizedException('لطفاً جهت دسترسی به این بخش وارد سامانه شوید');
        }
      }
    }

    throw new UnauthorizedException('لطفاً جهت دسترسی به این بخش وارد سامانه شوید');
  }

  private isDirectJwtFallbackAllowed(): boolean {
    const flag = process.env.ALLOW_DIRECT_JWT_FALLBACK;
    if (flag === 'true') {
      return true;
    }
    if (flag === 'false') {
      return false;
    }
    return process.env.NODE_ENV === 'test';
  }

  private safeCompareSecrets(provided: string, expected: string): boolean {
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) {
      return false;
    }
    return timingSafeEqual(a, b);
  }

  private readHeader(
    headers: Record<string, string | string[] | undefined>,
    key: string,
  ): string | undefined {
    const value = headers?.[key];
    return Array.isArray(value) ? value[0] : value;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest();
    if (!user || !user.role) {
      throw new ForbiddenException('شما دسترسی لازم برای این عملیات را ندارید');
    }

    if (!requiredRoles.includes(user.role)) {
      throw new ForbiddenException('سطح دسترسی شما برای این عملیات مجاز نمی‌باشد');
    }

    return true;
  }
}
