import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { UserRole } from '@examguard/types';
import { env } from '../config/env.js';
import { UserModel } from '../models/User.js';

export interface AuthContext {
  userId: string;
  organizationId: string;
  role: UserRole;
  email: string;
  fullName: string;
  refreshTokenVersion: number;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export function signAccessToken(payload: AuthContext): string {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function signRefreshToken(payload: Pick<AuthContext, 'userId' | 'refreshTokenVersion'>): string {
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Authentication token is required.' },
      timestamp: new Date().toISOString(),
    });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AuthContext;
    const user = await UserModel.findById(decoded.userId).select('isActive role organizationId refreshTokenVersion');
    if (!user || !user.isActive || user.refreshTokenVersion !== decoded.refreshTokenVersion) {
      res.status(401).json({
        success: false,
        error: { code: 'SESSION_REVOKED', message: 'Session is expired or deactivated.' },
        timestamp: new Date().toISOString(),
      });
      return;
    }

    req.auth = {
      userId: decoded.userId,
      organizationId: user.organizationId.toString(),
      role: user.role,
      email: decoded.email,
      fullName: decoded.fullName,
      refreshTokenVersion: user.refreshTokenVersion,
    };
    next();
  } catch {
    res.status(401).json({
      success: false,
      error: { code: 'INVALID_TOKEN', message: 'Invalid or expired authentication token.' },
      timestamp: new Date().toISOString(),
    });
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
        timestamp: new Date().toISOString(),
      });
      return;
    }

    if (!allowedRoles.includes(req.auth.role)) {
      res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: `Role '${req.auth.role}' is not authorized for this resource.`,
        },
        timestamp: new Date().toISOString(),
      });
      return;
    }
    next();
  };
}

/**
 * Enforces strict multi-tenant organization isolation except for SUPER_ADMIN.
 */
export function resolveScopedOrgId(req: Request, requestedOrgId?: string): string {
  if (!req.auth) {
    throw new Error('Auth context missing');
  }
  if (req.auth.role === 'SUPER_ADMIN' && requestedOrgId) {
    return requestedOrgId;
  }
  return req.auth.organizationId;
}
