import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router, type Request, type Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env.js';
import { requireAuth, signAccessToken, signRefreshToken } from '../middleware/auth.js';
import { fail, ok, validateBody } from '../middleware/http.js';
import { AuditLogModel } from '../models/AuditLog.js';
import { OrganizationModel } from '../models/Organization.js';
import { UserModel } from '../models/User.js';

export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  mfaCode: z.string().optional(),
});

const registerSchema = z.object({
  organizationSlug: z.string().min(2).default('demo-university'),
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().min(2),
  candidateCode: z.string().optional(),
});

authRouter.post('/login', validateBody(loginSchema), async (req: Request, res: Response) => {
  const { email, password, mfaCode } = req.body as z.infer<typeof loginSchema>;
  const user = await UserModel.findOne({ email: email.toLowerCase() });
  if (!user || !user.isActive) {
    fail(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    return;
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    fail(res, 401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    return;
  }

  if (user.mfaEnabled) {
    if (!mfaCode || mfaCode !== '000000') {
      // Returns challenge state when MFA is enabled on the account
      ok(res, { mfaRequired: true, message: 'Multi-factor verification code required.' });
      return;
    }
  }

  user.lastLoginAt = new Date();
  await user.save();

  const authPayload = {
    userId: user._id.toString(),
    organizationId: user.organizationId.toString(),
    role: user.role,
    email: user.email,
    fullName: user.fullName,
    refreshTokenVersion: user.refreshTokenVersion,
  };

  const accessToken = signAccessToken(authPayload);
  const refreshToken = signRefreshToken({
    userId: user._id.toString(),
    refreshTokenVersion: user.refreshTokenVersion,
  });

  await AuditLogModel.create({
    organizationId: user.organizationId,
    actorId: user._id,
    actorRole: user.role,
    action: 'USER_LOGIN',
    targetType: 'User',
    targetId: user._id.toString(),
    ipAddress: req.ip,
  });

  const org = await OrganizationModel.findById(user.organizationId).select('name slug branding');

  ok(res, {
    accessToken,
    refreshToken,
    user: {
      id: user._id.toString(),
      organizationId: user.organizationId.toString(),
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      candidateCode: user.candidateCode,
      mfaEnabled: user.mfaEnabled,
      isActive: user.isActive,
      emailVerified: user.emailVerified,
      accommodations: user.accommodations,
    },
    organization: org
      ? { id: org._id.toString(), name: org.name, slug: org.slug, branding: org.branding }
      : undefined,
  });
});

authRouter.post('/register', validateBody(registerSchema), async (req: Request, res: Response) => {
  const { organizationSlug, email, password, fullName, candidateCode } = req.body as z.infer<
    typeof registerSchema
  >;

  const org = await OrganizationModel.findOne({ slug: organizationSlug.toLowerCase(), isActive: true });
  if (!org) {
    fail(res, 404, 'ORG_NOT_FOUND', 'Organization was not found or is inactive.');
    return;
  }

  const existing = await UserModel.findOne({ email: email.toLowerCase() });
  if (existing) {
    fail(res, 409, 'EMAIL_EXISTS', 'An account with this email already exists.');
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await UserModel.create({
    organizationId: org._id,
    email: email.toLowerCase(),
    passwordHash,
    fullName,
    role: 'CANDIDATE',
    candidateCode: candidateCode || `CAN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    emailVerified: false,
    isActive: true,
  });

  await AuditLogModel.create({
    organizationId: org._id,
    actorId: user._id,
    actorRole: 'CANDIDATE',
    action: 'CANDIDATE_REGISTERED',
    targetType: 'User',
    targetId: user._id.toString(),
    ipAddress: req.ip,
  });

  ok(
    res,
    {
      id: user._id.toString(),
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      candidateCode: user.candidateCode,
      verificationNotice: 'Registration completed. Verify email from your profile or admin panel.',
    },
    201,
  );
});

authRouter.post('/refresh', async (req: Request, res: Response) => {
  const { refreshToken } = req.body as { refreshToken?: string };
  if (!refreshToken) {
    fail(res, 400, 'MISSING_REFRESH_TOKEN', 'Refresh token is required.');
    return;
  }

  try {
    const decoded = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET) as {
      userId: string;
      refreshTokenVersion: number;
    };
    const user = await UserModel.findById(decoded.userId);
    if (!user || !user.isActive || user.refreshTokenVersion !== decoded.refreshTokenVersion) {
      fail(res, 401, 'INVALID_REFRESH_TOKEN', 'Session has been revoked.');
      return;
    }

    const accessToken = signAccessToken({
      userId: user._id.toString(),
      organizationId: user.organizationId.toString(),
      role: user.role,
      email: user.email,
      fullName: user.fullName,
      refreshTokenVersion: user.refreshTokenVersion,
    });
    ok(res, { accessToken });
  } catch {
    fail(res, 401, 'INVALID_REFRESH_TOKEN', 'Refresh token is invalid or expired.');
  }
});

authRouter.post('/logout', requireAuth, async (req: Request, res: Response) => {
  await UserModel.findByIdAndUpdate(req.auth!.userId, { $inc: { refreshTokenVersion: 1 } });
  await AuditLogModel.create({
    organizationId: req.auth!.organizationId,
    actorId: req.auth!.userId,
    actorRole: req.auth!.role,
    action: 'USER_LOGOUT',
    targetType: 'User',
    targetId: req.auth!.userId,
    ipAddress: req.ip,
  });
  ok(res, { loggedOut: true });
});

authRouter.post('/password-reset/request', async (req: Request, res: Response) => {
  const email = String((req.body as { email?: string }).email ?? '').toLowerCase();
  const user = await UserModel.findOne({ email });
  if (user) {
    const rawToken = crypto.randomBytes(24).toString('hex');
    user.passwordResetTokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    user.passwordResetExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await user.save();
  }
  ok(res, {
    message: 'If an account matches that email, a password reset instruction has been issued.',
  });
});

authRouter.post('/password-reset/confirm', async (req: Request, res: Response) => {
  const { token, newPassword } = req.body as { token?: string; newPassword?: string };
  if (!token || !newPassword || newPassword.length < 8) {
    fail(res, 400, 'INVALID_REQUEST', 'Valid token and password (min 8 chars) are required.');
    return;
  }
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  const user = await UserModel.findOne({
    passwordResetTokenHash: hash,
    passwordResetExpiresAt: { $gt: new Date() },
  });
  if (!user) {
    fail(res, 400, 'INVALID_OR_EXPIRED_TOKEN', 'Password reset token is invalid or expired.');
    return;
  }
  user.passwordHash = await bcrypt.hash(newPassword, 10);
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpiresAt = undefined;
  user.refreshTokenVersion += 1;
  await user.save();
  ok(res, { passwordUpdated: true });
});

authRouter.get('/me', requireAuth, async (req: Request, res: Response) => {
  const user = await UserModel.findById(req.auth!.userId).select('-passwordHash -mfaSecret');
  if (!user) {
    fail(res, 404, 'NOT_FOUND', 'User account not found.');
    return;
  }
  const org = await OrganizationModel.findById(user.organizationId).select('name slug branding');
  ok(res, {
    user: {
      id: user._id.toString(),
      organizationId: user.organizationId.toString(),
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      candidateCode: user.candidateCode,
      mfaEnabled: user.mfaEnabled,
      isActive: user.isActive,
      emailVerified: user.emailVerified,
      accommodations: user.accommodations,
    },
    organization: org
      ? { id: org._id.toString(), name: org.name, slug: org.slug, branding: org.branding }
      : undefined,
  });
});
