import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { DEFAULT_BRANDING } from '@examguard/config';
import { requireAuth, requireRole, resolveScopedOrgId } from '../middleware/auth.js';
import { fail, ok, validateBody } from '../middleware/http.js';
import { AuditLogModel } from '../models/AuditLog.js';
import { ExamCentreModel } from '../models/Operations.js';
import { OrganizationModel } from '../models/Organization.js';
import { UserModel } from '../models/User.js';
import { ExamSessionModel } from '../models/ExamSession.js';

export const adminRouter = Router();

// Public branding endpoint so landing & login pages show configurable branding
adminRouter.get('/public/branding', async (req: Request, res: Response) => {
  const slug = typeof req.query.org === 'string' ? req.query.org : 'demo-university';
  const org = await OrganizationModel.findOne({ slug, isActive: true }).select('name slug branding');
  ok(res, {
    organizationName: org?.name ?? DEFAULT_BRANDING.appName,
    slug: org?.slug ?? 'default',
    branding: org?.branding ?? DEFAULT_BRANDING,
  });
});

// Organizations
adminRouter.get(
  '/organizations',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN'),
  async (req: Request, res: Response) => {
    const query =
      req.auth!.role === 'SUPER_ADMIN' ? {} : { _id: req.auth!.organizationId };
    const orgs = await OrganizationModel.find(query).sort({ createdAt: -1 });
    ok(res, orgs);
  },
);

const createOrgSchema = z.object({
  name: z.string().min(2),
  slug: z.string().min(2),
  type: z.enum(['SCHOOL', 'UNIVERSITY', 'CORPORATE', 'CERTIFICATION', 'GOVERNMENT', 'TRAINING']),
  retentionDays: z.number().int().min(7).max(3650).default(90),
});

adminRouter.post(
  '/organizations',
  requireAuth,
  requireRole('SUPER_ADMIN'),
  validateBody(createOrgSchema),
  async (req: Request, res: Response) => {
    const body = req.body as z.infer<typeof createOrgSchema>;
    const existing = await OrganizationModel.findOne({ slug: body.slug.toLowerCase() });
    if (existing) {
      fail(res, 409, 'SLUG_EXISTS', 'Organization slug already exists.');
      return;
    }
    const org = await OrganizationModel.create({
      ...body,
      slug: body.slug.toLowerCase(),
      branding: { ...DEFAULT_BRANDING, organizationLegalName: body.name },
    });
    ok(res, org, 201);
  },
);

adminRouter.patch(
  '/organizations/:id/branding',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN'),
  async (req: Request, res: Response) => {
    const targetOrgId =
      req.auth!.role === 'SUPER_ADMIN' ? req.params.id : req.auth!.organizationId;
    const org = await OrganizationModel.findByIdAndUpdate(
      targetOrgId,
      { $set: { branding: req.body } },
      { new: true },
    );
    if (!org) {
      fail(res, 404, 'NOT_FOUND', 'Organization not found.');
      return;
    }
    await AuditLogModel.create({
      organizationId: org._id,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: 'BRANDING_UPDATED',
      targetType: 'Organization',
      targetId: org._id.toString(),
    });
    ok(res, org);
  },
);

adminRouter.post(
  '/organizations/:id/integration-key',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN'),
  async (req: Request, res: Response) => {
    const targetOrgId =
      req.auth!.role === 'SUPER_ADMIN' ? req.params.id : req.auth!.organizationId;
    const rawKey = `eg_live_${crypto.randomBytes(24).toString('hex')}`;
    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
    await OrganizationModel.findByIdAndUpdate(targetOrgId, {
      integrationApiKeyHash: keyHash,
    });
    ok(res, {
      apiKey: rawKey,
      note: 'Store this API key securely; it will not be shown again in plaintext.',
    });
  },
);

// Exam Centres
adminRouter.get('/centres', requireAuth, async (req: Request, res: Response) => {
  const orgId = resolveScopedOrgId(req);
  const centres = await ExamCentreModel.find({ organizationId: orgId }).sort({ name: 1 });
  ok(res, centres);
});

adminRouter.post(
  '/centres',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const { name, code, city, address, capacity } = req.body as {
      name: string;
      code: string;
      city: string;
      address?: string;
      capacity?: number;
    };
    const centre = await ExamCentreModel.create({
      organizationId: orgId,
      name,
      code,
      city,
      address: address ?? '',
      capacity: capacity ?? 50,
    });
    ok(res, centre, 201);
  },
);

// Users management (strictly org-scoped)
adminRouter.get(
  '/users',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER', 'INVIGILATOR', 'TECH_SUPPORT'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req, req.query.organizationId as string | undefined);
    const filter: Record<string, unknown> = { organizationId: orgId };
    if (typeof req.query.role === 'string' && req.query.role) {
      filter.role = req.query.role;
    }
    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      const regex = new RegExp(req.query.q.trim(), 'i');
      filter.$or = [{ fullName: regex }, { email: regex }, { candidateCode: regex }];
    }
    const users = await UserModel.find(filter)
      .select('-passwordHash -mfaSecret -passwordResetTokenHash')
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    const userIds = users.map((u) => u._id);
    const sessions = await ExamSessionModel.find({
      organizationId: orgId,
      candidateId: { $in: userIds },
    })
      .populate('examId', 'title')
      .sort({ updatedAt: -1 })
      .lean();

    const latestByUser = new Map<string, Record<string, unknown>>();
    for (const s of sessions) {
      const cid = s.candidateId.toString();
      if (!latestByUser.has(cid)) {
        latestByUser.set(cid, {
          _id: s._id.toString(),
          examTitle: (s.examId as unknown as { title?: string })?.title ?? 'Assessment',
          status: s.status,
          terminationReason: s.terminationReason,
          terminatedAt: s.terminatedAt,
          rescuedAt: s.rescuedAt,
        });
      }
    }

    const enriched = users.map((u) => ({
      ...u,
      latestSession: latestByUser.get(u._id.toString()) ?? null,
    }));
    ok(res, enriched);
  },
);

const createUserSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(2),
  role: z.enum(['ORG_ADMIN', 'EXAMINER', 'INVIGILATOR', 'CANDIDATE', 'TECH_SUPPORT']),
  password: z.string().min(8).default('ExamGuard@2026'),
  candidateCode: z.string().optional(),
  department: z.string().optional(),
});

adminRouter.post(
  '/users',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN'),
  validateBody(createUserSchema),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const body = req.body as z.infer<typeof createUserSchema>;
    const exists = await UserModel.findOne({ email: body.email.toLowerCase() });
    if (exists) {
      fail(res, 409, 'EMAIL_EXISTS', 'User with this email already exists.');
      return;
    }
    const passwordHash = await bcrypt.hash(body.password, 10);
    const user = await UserModel.create({
      organizationId: orgId,
      email: body.email.toLowerCase(),
      passwordHash,
      fullName: body.fullName,
      role: body.role,
      candidateCode:
        body.candidateCode ||
        (body.role === 'CANDIDATE' ? `CAN-${crypto.randomBytes(3).toString('hex').toUpperCase()}` : undefined),
      department: body.department,
      emailVerified: true,
      isActive: true,
    });

    await AuditLogModel.create({
      organizationId: orgId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: 'USER_CREATED',
      targetType: 'User',
      targetId: user._id.toString(),
      metadata: { role: user.role },
    });

    ok(
      res,
      {
        id: user._id.toString(),
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        candidateCode: user.candidateCode,
        isActive: user.isActive,
      },
      201,
    );
  },
);

adminRouter.patch(
  '/users/:id/status',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const { isActive, accommodations, reason } = req.body as {
      isActive?: boolean;
      accommodations?: Record<string, unknown>;
      reason?: string;
    };
    const update: Record<string, unknown> = {};
    if (typeof isActive === 'boolean') update.isActive = isActive;
    if (accommodations) update.accommodations = accommodations;

    const user = await UserModel.findOneAndUpdate(
      { _id: req.params.id, organizationId: orgId },
      { $set: update },
      { new: true },
    ).select('-passwordHash -mfaSecret');

    if (!user) {
      fail(res, 404, 'NOT_FOUND', 'User not found in your organization.');
      return;
    }

    await AuditLogModel.create({
      organizationId: orgId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: 'USER_UPDATED',
      targetType: 'User',
      targetId: user._id.toString(),
      reason,
    });

    ok(res, user);
  },
);

adminRouter.delete(
  '/users/:id',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    if (req.params.id === req.auth!.userId) {
      fail(res, 400, 'CANNOT_DELETE_SELF', 'You cannot remove your own administrator account.');
      return;
    }

    const user = await UserModel.findOneAndDelete({
      _id: req.params.id,
      organizationId: orgId,
    }).select('_id email role fullName');

    if (!user) {
      fail(res, 404, 'NOT_FOUND', 'User not found in your organization.');
      return;
    }

    await ExamSessionModel.deleteMany({ candidateId: user._id, organizationId: orgId });

    await AuditLogModel.create({
      organizationId: orgId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: 'USER_REMOVED',
      targetType: 'User',
      targetId: user._id.toString(),
      details: { email: user.email, role: user.role },
    });

    ok(res, { removed: true, id: user._id.toString() });
  },
);
