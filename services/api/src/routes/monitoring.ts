import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Router, type Request, type Response } from 'express';
import { requireAuth, requireRole, resolveScopedOrgId } from '../middleware/auth.js';
import { fail, ok } from '../middleware/http.js';
import { AuditLogModel } from '../models/AuditLog.js';
import { EvidenceItemModel } from '../models/EvidenceItem.js';
import { ExamModel } from '../models/Exam.js';
import { ExamResultModel } from '../models/ExamResult.js';
import { ExamSessionModel } from '../models/ExamSession.js';
import { MonitoringEventModel } from '../models/MonitoringEvent.js';
import { NotificationModel, RegisteredDeviceModel } from '../models/Operations.js';
import { OrganizationModel } from '../models/Organization.js';
import { UserModel } from '../models/User.js';
import {
  generateCsvReport,
  generateExcelReport,
  generatePdfReport,
  type FinalIntegrityReportData,
} from '../services/reportExporter.js';
import {
  createSignedEvidenceToken,
  readEncryptedEvidence,
  saveEncryptedEvidence,
  verifySignedEvidenceToken,
} from '../services/storage.js';
import type { Server as SocketIOServer } from 'socket.io';

export function createMonitoringRouter(io: SocketIOServer): Router {
  const router = Router();

  // Record a confirmed monitoring event (and optional snapshot evidence)
  router.post('/monitoring/events', requireAuth, async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const body = req.body as {
      eventId?: string;
      examId: string;
      sessionId: string;
      deviceId?: string;
      eventType: string;
      startTimestamp?: string;
      endTimestamp?: string;
      durationMs?: number;
      confidence?: number;
      technicalQuality?: Record<string, unknown>;
      severity?: string;
      priorityScore?: number;
      policyVersion?: number;
      modelVersion?: string;
      warningIssued?: string;
      snapshotBase64?: string;
      boundingBoxes?: Array<{ label: string; confidence: number; x: number; y: number; w: number; h: number }>;
      isSimulated?: boolean;
    };

    const session = await ExamSessionModel.findOne({
      _id: body.sessionId,
      organizationId: orgId,
    }).select('candidateId');
    if (!session) {
      fail(res, 404, 'SESSION_NOT_FOUND', 'Examination session not found in your organization.');
      return;
    }
    if (req.auth!.role === 'CANDIDATE' && session.candidateId.toString() !== req.auth!.userId) {
      fail(res, 403, 'FORBIDDEN', 'Cannot record events for another candidate session.');
      return;
    }

    const eventId = body.eventId || `evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const evidenceRefs: string[] = [];

    if (body.snapshotBase64) {
      const evidenceId = `evd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const rawBase64 = body.snapshotBase64.replace(/^data:[^;]+;base64,/, '');
      const buffer = Buffer.from(rawBase64, 'base64');
      const saved = await saveEncryptedEvidence({ organizationId: orgId, evidenceId, buffer });

      await EvidenceItemModel.create({
        evidenceId,
        organizationId: orgId,
        examId: body.examId,
        sessionId: body.sessionId,
        candidateId: req.auth!.userId,
        eventId,
        kind: 'IMAGE_SNAPSHOT',
        storageKey: saved.storageKey,
        mimeType: 'image/jpeg',
        sizeBytes: saved.sizeBytes,
        sha256: saved.sha256,
        encrypted: true,
        boundingBoxes: body.boundingBoxes ?? [],
        retentionExpiresAt: new Date(Date.now() + 90 * 86400 * 1000),
      });
      evidenceRefs.push(evidenceId);
    }

    const event = await MonitoringEventModel.findOneAndUpdate(
      { eventId },
      {
        $setOnInsert: {
          eventId,
          organizationId: orgId,
          examId: body.examId,
          sessionId: body.sessionId,
          candidateId: req.auth!.userId,
          deviceId: body.deviceId ?? 'web-browser',
          eventType: body.eventType,
          lifecycleState: 'ALERT_GENERATED',
          startTimestamp: body.startTimestamp ? new Date(body.startTimestamp) : new Date(),
          endTimestamp: body.endTimestamp ? new Date(body.endTimestamp) : new Date(),
          durationMs: body.durationMs ?? 0,
          confidence: body.confidence ?? 0.85,
          evidenceRefs,
          technicalQuality: body.technicalQuality ?? {
            frameBrightness: 128,
            blurScore: 100,
            fps: 2,
            cameraAvailable: true,
            microphoneAvailable: true,
            networkOnline: true,
            modelLatencyMs: 0,
            isTechnicalFailure: false,
          },
          severity: body.severity ?? 'MEDIUM',
          priorityScore: body.priorityScore ?? 30,
          policyVersion: body.policyVersion ?? 1,
          modelVersion: body.modelVersion ?? 'hybrid-1.0',
          reviewStatus: 'PENDING_REVIEW',
          warningIssued: body.warningIssued,
          isSimulated: Boolean(body.isSimulated),
          syncStatus: 'SYNCED',
        },
      },
      { upsert: true, new: true },
    );

    // Emit real-time alert to organization invigilators
    io.to(`org:${orgId}:invigilators`).emit('monitoring:alert', {
      event,
      candidateName: req.auth!.fullName,
    });

    ok(res, event, 201);
  });

  // Third-party integration endpoint (Module B — SDK)
  router.post('/integrations/events', async (req: Request, res: Response) => {
    const apiKey = req.header('X-ExamGuard-Integration-Key');
    if (!apiKey) {
      fail(res, 401, 'MISSING_API_KEY', 'X-ExamGuard-Integration-Key header is required.');
      return;
    }
    const keyHash = crypto.createHash('sha256').update(apiKey).digest('hex');
    const org = await OrganizationModel.findOne({ integrationApiKeyHash: keyHash, isActive: true });
    if (!org) {
      fail(res, 403, 'INVALID_API_KEY', 'Invalid integration API key.');
      return;
    }

    const body = req.body as Record<string, unknown>;
    const eventId = String(body.eventId || `sdk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    const event = await MonitoringEventModel.create({
      ...body,
      eventId,
      organizationId: org._id,
      syncStatus: 'SYNCED',
    });

    io.to(`org:${org._id.toString()}:invigilators`).emit('monitoring:alert', { event });
    ok(res, event, 201);
  });

  // Live Invigilator Command Centre summary & candidate sessions grid
  router.get(
    '/monitoring/command-centre',
    requireAuth,
    requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'INVIGILATOR', 'EXAMINER', 'TECH_SUPPORT'),
    async (req: Request, res: Response) => {
      const orgId = resolveScopedOrgId(req);
      const [activeExams, sessions, pendingReviews, recentEvents, activeInvigilators, registeredDevices] =
        await Promise.all([
          ExamModel.find({ organizationId: orgId, status: { $in: ['ACTIVE', 'PUBLISHED'] } }).select(
            'title subject status mode durationMinutes startWindow endWindow',
          ),
          ExamSessionModel.find({ organizationId: orgId })
            .populate('candidateId', 'fullName email candidateCode')
            .populate('examId', 'title subject durationMinutes')
            .sort({ updatedAt: -1 })
            .limit(100),
          MonitoringEventModel.countDocuments({
            organizationId: orgId,
            reviewStatus: { $in: ['PENDING_REVIEW', 'UNDER_REVIEW', 'ESCALATED'] },
          }),
          MonitoringEventModel.find({ organizationId: orgId })
            .populate('candidateId', 'fullName candidateCode')
            .populate('examId', 'title')
            .sort({ priorityScore: -1, startTimestamp: -1 })
            .limit(50),
          UserModel.countDocuments({ organizationId: orgId, role: 'INVIGILATOR', isActive: true }),
          RegisteredDeviceModel.countDocuments({ organizationId: orgId, status: 'ONLINE' }),
        ]);

      const connectedCandidates = sessions.filter((s) => s.status === 'IN_PROGRESS' && s.connectionOnline).length;
      const completedSessions = sessions.filter(
        (s) => s.status === 'SUBMITTED' || s.status === 'AUTO_SUBMITTED',
      ).length;
      const disconnectedCandidates = sessions.filter(
        (s) => s.status === 'IN_PROGRESS' && !s.connectionOnline,
      ).length;

      ok(res, {
        stats: {
          activeExamsCount: activeExams.length,
          connectedCandidates,
          completedSessions,
          disconnectedCandidates,
          pendingIncidentReviews: pendingReviews,
          activeInvigilators,
          onlineDevices: registeredDevices,
        },
        activeExams,
        sessions,
        recentEvents,
      });
    },
  );

  // List & filter incidents
  router.get(
    '/monitoring/events',
    requireAuth,
    requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'INVIGILATOR', 'EXAMINER'),
    async (req: Request, res: Response) => {
      const orgId = resolveScopedOrgId(req);
      const filter: Record<string, unknown> = { organizationId: orgId };
      if (typeof req.query.reviewStatus === 'string' && req.query.reviewStatus) {
        filter.reviewStatus = req.query.reviewStatus;
      }
      if (typeof req.query.severity === 'string' && req.query.severity) {
        filter.severity = req.query.severity;
      }
      if (typeof req.query.examId === 'string' && req.query.examId) {
        filter.examId = req.query.examId;
      }
      if (typeof req.query.sessionId === 'string' && req.query.sessionId) {
        filter.sessionId = req.query.sessionId;
      }

      const events = await MonitoringEventModel.find(filter)
        .populate('candidateId', 'fullName email candidateCode')
        .populate('examId', 'title subject')
        .sort({ priorityScore: -1, startTimestamp: -1 })
        .limit(200);
      ok(res, events);
    },
  );

  // Human Review Action (Section 68 & 84)
  router.patch(
    '/monitoring/events/:eventId/review',
    requireAuth,
    requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'INVIGILATOR'),
    async (req: Request, res: Response) => {
      const orgId = resolveScopedOrgId(req);
      const { reviewStatus, notes, reason } = req.body as {
        reviewStatus: string;
        notes?: string;
        reason?: string;
      };

      const event = await MonitoringEventModel.findOne({
        eventId: req.params.eventId,
        organizationId: orgId,
      });
      if (!event) {
        fail(res, 404, 'NOT_FOUND', 'Monitoring event not found.');
        return;
      }

      event.reviewStatus = reviewStatus as never;
      event.lifecycleState = 'HUMAN_REVIEWED';
      event.reviewerId = req.auth!.userId as never;
      event.reviewerNotes = notes ?? event.reviewerNotes;
      event.reviewedAt = new Date();
      event.reviewHistory.push({
        status: reviewStatus as never,
        reviewerId: req.auth!.userId,
        notes,
        reason,
        at: new Date(),
      });
      await event.save();

      await AuditLogModel.create({
        organizationId: orgId,
        actorId: req.auth!.userId,
        actorRole: req.auth!.role,
        action: 'INCIDENT_REVIEWED',
        targetType: 'MonitoringEvent',
        targetId: event.eventId,
        reason: reason || notes,
        metadata: { reviewStatus },
      });

      ok(res, event);
    },
  );

  // Invigilator sends calm warning or technical check request to live candidate
  router.post(
    '/monitoring/sessions/:sessionId/message',
    requireAuth,
    requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'INVIGILATOR'),
    async (req: Request, res: Response) => {
      const orgId = resolveScopedOrgId(req);
      const { message, kind } = req.body as { message: string; kind: 'WARNING' | 'TECH_CHECK' };
      const session = await ExamSessionModel.findOne({ _id: req.params.sessionId, organizationId: orgId });
      if (!session) {
        fail(res, 404, 'NOT_FOUND', 'Session not found.');
        return;
      }

      io.to(`session:${session._id.toString()}`).emit('invigilator:message', {
        kind,
        message,
        sentAt: new Date().toISOString(),
      });

      await AuditLogModel.create({
        organizationId: orgId,
        actorId: req.auth!.userId,
        actorRole: req.auth!.role,
        action: `INVIGILATOR_${kind}`,
        targetType: 'ExamSession',
        targetId: session._id.toString(),
        reason: message,
      });

      ok(res, { delivered: true });
    },
  );

  // Evidence Listing & Signed Retrieval (never accessible to Tech Support unnecessarily)
  router.get(
    '/evidence',
    requireAuth,
    requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'INVIGILATOR'),
    async (req: Request, res: Response) => {
      const orgId = resolveScopedOrgId(req);
      const items = await EvidenceItemModel.find({ organizationId: orgId })
        .populate('candidateId', 'fullName candidateCode')
        .populate('examId', 'title')
        .sort({ createdAt: -1 })
        .limit(100);

      const withSignedUrls = items.map((item) => ({
        ...item.toObject(),
        signedUrl: `/api/v1/evidence/${item.evidenceId}/content?token=${createSignedEvidenceToken(
          item.evidenceId,
          orgId,
        )}`,
      }));
      ok(res, withSignedUrls);
    },
  );

  router.get('/evidence/:evidenceId/content', async (req: Request, res: Response) => {
    const evidenceId = String(req.params.evidenceId);
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const check = verifySignedEvidenceToken(token, evidenceId);
    if (!check.valid || !check.organizationId) {
      fail(res, 403, 'INVALID_OR_EXPIRED_EVIDENCE_TOKEN', 'Signed evidence URL is invalid or expired.');
      return;
    }

    const item = await EvidenceItemModel.findOne({
      evidenceId,
      organizationId: check.organizationId,
    });
    if (!item) {
      fail(res, 404, 'NOT_FOUND', 'Evidence item not found.');
      return;
    }

    const decrypted = await readEncryptedEvidence(item.storageKey);
    res.setHeader('Content-Type', item.mimeType);
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.send(decrypted);
  });

  // Final Session Report & Export (JSON, PDF, CSV, XLSX)
  router.get(
    '/reports/session/:sessionId',
    requireAuth,
    requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'INVIGILATOR', 'EXAMINER'),
    async (req: Request, res: Response) => {
      const orgId = resolveScopedOrgId(req);
      const session = await ExamSessionModel.findOne({ _id: req.params.sessionId, organizationId: orgId })
        .populate('candidateId', 'fullName candidateCode')
        .populate('examId', 'title subject durationMinutes');
      if (!session) {
        fail(res, 404, 'NOT_FOUND', 'Session not found.');
        return;
      }

      const [org, events, result] = await Promise.all([
        OrganizationModel.findById(orgId),
        MonitoringEventModel.find({ sessionId: session._id }).sort({ startTimestamp: 1 }),
        ExamResultModel.findOne({ sessionId: session._id }),
      ]);

      const cand = session.candidateId as unknown as { fullName: string; candidateCode?: string };
      const exam = session.examId as unknown as { title: string; subject: string; durationMinutes: number };

      const report: FinalIntegrityReportData = {
        generatedAt: new Date().toISOString(),
        organizationName: org?.name ?? 'ExamGuard AI',
        examTitle: exam.title,
        subject: exam.subject,
        candidateName: cand.fullName,
        candidateCode: cand.candidateCode ?? 'N/A',
        sessionStatus: session.status,
        startedAt: session.startedAt?.toISOString(),
        submittedAt: session.submittedAt?.toISOString(),
        durationMinutes: exam.durationMinutes,
        scoreSummary: result
          ? {
              obtainedMarks: result.obtainedMarks,
              totalMarks: result.totalMarks,
              percentage: result.percentage,
              passed: result.passed,
            }
          : undefined,
        integrityDetermination: result?.integrityDetermination ?? 'PENDING_REVIEW',
        eventSummary: {
          totalAlerts: events.length,
          confirmedViolations: events.filter((e) => e.reviewStatus === 'CONFIRMED_VIOLATION').length,
          dismissedEvents: events.filter((e) => e.reviewStatus === 'DISMISSED').length,
          pendingReviews: events.filter((e) => e.reviewStatus === 'PENDING_REVIEW').length,
          technicalInterruptions: events.filter((e) => e.severity === 'CRITICAL_TECHNICAL').length,
        },
        incidents: events.map((e) => ({
          eventId: e.eventId,
          eventType: e.eventType,
          timestamp: e.startTimestamp.toISOString(),
          durationSeconds: Math.round(e.durationMs / 1000),
          confidence: e.confidence,
          severity: e.severity,
          reviewStatus: e.reviewStatus,
          reviewerNotes: e.reviewerNotes,
        })),
      };

      const format = String(req.query.format ?? 'json').toLowerCase();
      if (format === 'pdf') {
        const pdf = await generatePdfReport(report);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="examguard-report-${session._id}.pdf"`);
        res.send(pdf);
        return;
      }
      if (format === 'csv') {
        const csv = generateCsvReport(report);
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="examguard-report-${session._id}.csv"`);
        res.send(csv);
        return;
      }
      if (format === 'xlsx') {
        const xlsx = await generateExcelReport(report);
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        );
        res.setHeader('Content-Disposition', `attachment; filename="examguard-report-${session._id}.xlsx"`);
        res.send(xlsx);
        return;
      }

      ok(res, report);
    },
  );

  // Admin Overview Analytics
  router.get(
    '/analytics/overview',
    requireAuth,
    requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER', 'INVIGILATOR', 'TECH_SUPPORT'),
    async (req: Request, res: Response) => {
      const orgId = resolveScopedOrgId(req);
      const [
        totalExams,
        scheduledExams,
        activeExams,
        registeredCandidates,
        activeInvigilators,
        pendingReviews,
        completedSessions,
        totalSessions,
        technicalFailures,
        eventTrends,
      ] = await Promise.all([
        ExamModel.countDocuments({ organizationId: orgId }),
        ExamModel.countDocuments({ organizationId: orgId, status: 'PUBLISHED' }),
        ExamModel.countDocuments({ organizationId: orgId, status: 'ACTIVE' }),
        UserModel.countDocuments({ organizationId: orgId, role: 'CANDIDATE', isActive: true }),
        UserModel.countDocuments({ organizationId: orgId, role: 'INVIGILATOR', isActive: true }),
        MonitoringEventModel.countDocuments({ organizationId: orgId, reviewStatus: 'PENDING_REVIEW' }),
        ExamSessionModel.countDocuments({
          organizationId: orgId,
          status: { $in: ['SUBMITTED', 'AUTO_SUBMITTED'] },
        }),
        ExamSessionModel.countDocuments({ organizationId: orgId }),
        MonitoringEventModel.countDocuments({
          organizationId: orgId,
          severity: 'CRITICAL_TECHNICAL',
        }),
        MonitoringEventModel.aggregate([
          { $match: { organizationId: new mongoose.Types.ObjectId(orgId) } },
          { $group: { _id: '$eventType', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 8 },
        ]),
      ]);

      ok(res, {
        totalExams,
        scheduledExams,
        activeExams,
        registeredCandidates,
        activeInvigilators,
        pendingReviews,
        completedSessions,
        totalSessions,
        technicalFailures,
        eventTrends: eventTrends.map((t) => ({ eventType: t._id, count: t.count })),
      });
    },
  );

  // Devices, Notifications, Audit Logs
  router.get('/devices', requireAuth, async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const devices = await RegisteredDeviceModel.find({ organizationId: orgId }).sort({ updatedAt: -1 });
    ok(res, devices);
  });

  router.post('/devices/register', requireAuth, async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const { deviceId, hostname, platform, appVersion, centreId } = req.body as {
      deviceId: string;
      hostname: string;
      platform: string;
      appVersion: string;
      centreId?: string;
    };
    const device = await RegisteredDeviceModel.findOneAndUpdate(
      { deviceId },
      {
        $set: {
          organizationId: orgId,
          hostname,
          platform,
          appVersion,
          centreId,
          status: 'ONLINE',
          lastSyncAt: new Date(),
        },
      },
      { upsert: true, new: true },
    );
    ok(res, device, 201);
  });

  router.patch(
    '/devices/:deviceId/revoke',
    requireAuth,
    requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'TECH_SUPPORT'),
    async (req: Request, res: Response) => {
      const orgId = resolveScopedOrgId(req);
      const device = await RegisteredDeviceModel.findOneAndUpdate(
        { deviceId: req.params.deviceId, organizationId: orgId },
        {
          $set: {
            status: 'REVOKED',
            revokedAt: new Date(),
            revokedReason: (req.body as { reason?: string }).reason ?? 'Revoked by administrator',
          },
        },
        { new: true },
      );
      if (!device) {
        fail(res, 404, 'NOT_FOUND', 'Device not found.');
        return;
      }
      ok(res, device);
    },
  );

  router.get('/notifications', requireAuth, async (req: Request, res: Response) => {
    const items = await NotificationModel.find({ userId: req.auth!.userId })
      .sort({ createdAt: -1 })
      .limit(50);
    ok(res, items);
  });

  router.patch('/notifications/:id/read', requireAuth, async (req: Request, res: Response) => {
    await NotificationModel.findOneAndUpdate(
      { _id: req.params.id, userId: req.auth!.userId },
      { $set: { read: true } },
    );
    ok(res, { read: true });
  });

  router.get(
    '/audit-logs',
    requireAuth,
    requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'TECH_SUPPORT'),
    async (req: Request, res: Response) => {
      const orgId = resolveScopedOrgId(req);
      const logs = await AuditLogModel.find({ organizationId: orgId })
        .populate('actorId', 'fullName email role')
        .sort({ createdAt: -1 })
        .limit(150);
      ok(res, logs);
    },
  );

  // Phase 7: Exam Integrity Analytics Dashboard & Detection Statistics
  router.get(
    '/analytics/integrity',
    requireAuth,
    requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER', 'INVIGILATOR'),
    async (req: Request, res: Response) => {
      const orgId = resolveScopedOrgId(req);
      const [totalSessions, events] = await Promise.all([
        ExamSessionModel.countDocuments({ organizationId: orgId }),
        MonitoringEventModel.find({ organizationId: orgId })
          .select('sessionId candidateId eventType reviewStatus severity priorityScore startTimestamp')
          .sort({ startTimestamp: -1 })
          .limit(1000),
      ]);

      const byEventType: Record<string, number> = {};
      const byReviewStatus: Record<string, number> = {};
      const flaggedSessions = new Set<string>();

      for (const ev of events) {
        byEventType[ev.eventType] = (byEventType[ev.eventType] ?? 0) + 1;
        byReviewStatus[ev.reviewStatus] = (byReviewStatus[ev.reviewStatus] ?? 0) + 1;
        if (ev.reviewStatus === 'CONFIRMED_VIOLATION' || ev.reviewStatus === 'PENDING_REVIEW') {
          flaggedSessions.add(ev.sessionId.toString());
        }
      }

      ok(res, {
        totalSessions,
        totalEvents: events.length,
        flaggedSessionsCount: flaggedSessions.size,
        cleanSessionsCount: Math.max(0, totalSessions - flaggedSessions.size),
        byEventType,
        byReviewStatus,
      });
    },
  );

  // Phase 7: Candidate Incident History
  router.get(
    '/analytics/candidates/:candidateId/history',
    requireAuth,
    requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'INVIGILATOR'),
    async (req: Request, res: Response) => {
      const orgId = resolveScopedOrgId(req);
      const events = await MonitoringEventModel.find({
        organizationId: orgId,
        candidateId: req.params.candidateId,
      })
        .sort({ startTimestamp: -1 })
        .limit(200);
      ok(res, events);
    },
  );

  // Phase 7: LMS Grade & Integrity Summary Sync (SDK Key or Org Admin)
  router.post('/integrations/lms/grade-sync', async (req: Request, res: Response) => {
    const integrationKey = req.headers['x-examguard-integration-key'];
    const { sessionId } = req.body as { sessionId?: string };
    if (!sessionId) {
      fail(res, 400, 'VALIDATION_ERROR', 'sessionId is required.');
      return;
    }

    const session = await ExamSessionModel.findById(sessionId)
      .populate('examId', 'title subject')
      .populate('candidateId', 'fullName email candidateCode');
    if (!session) {
      fail(res, 404, 'NOT_FOUND', 'Session not found.');
      return;
    }

    const org = await OrganizationModel.findById(session.organizationId);
    const keyHash =
      typeof integrationKey === 'string' && integrationKey.length > 0
        ? crypto.createHash('sha256').update(integrationKey).digest('hex')
        : '';
    if (!org || !keyHash || keyHash !== org.integrationApiKeyHash) {
      fail(res, 401, 'UNAUTHORIZED', 'Invalid integration key for organization.');
      return;
    }

    const [result, confirmedCount] = await Promise.all([
      ExamResultModel.findOne({ sessionId: session._id }),
      MonitoringEventModel.countDocuments({
        sessionId: session._id,
        reviewStatus: 'CONFIRMED_VIOLATION',
      }),
    ]);

    await AuditLogModel.create({
      organizationId: session.organizationId,
      action: 'LMS_GRADE_SYNC',
      targetType: 'ExamSession',
      targetId: session._id.toString(),
      details: { confirmedViolations: confirmedCount },
    });

    ok(res, {
      syncedAt: new Date().toISOString(),
      sessionId: session._id.toString(),
      exam: session.examId,
      candidate: session.candidateId,
      score: result
        ? { obtained: result.obtainedMarks, total: result.totalMarks, percentage: result.percentage, passed: result.passed }
        : null,
      integrity: { confirmedViolations: confirmedCount, status: confirmedCount === 0 ? 'VERIFIED' : 'REVIEW_FLAGGED' },
    });
  });

  // Phase 7: Candidate & Staff Privacy Transparency Dashboard
  router.get('/privacy/transparency', requireAuth, async (req: Request, res: Response) => {
    const orgId = req.auth!.organizationId;
    const [org, myEvents, myEvidenceCount] = await Promise.all([
      OrganizationModel.findById(orgId).select('name retentionDays'),
      MonitoringEventModel.find({ organizationId: orgId, candidateId: req.auth!.userId })
        .select('eventType startTimestamp durationMs confidence reviewStatus warningIssued')
        .sort({ startTimestamp: -1 })
        .limit(50),
      EvidenceItemModel.countDocuments({ organizationId: orgId }),
    ]);

    ok(res, {
      organizationName: org?.name ?? 'ExamGuard AI',
      retentionDays: org?.retentionDays ?? 30,
      organizationEvidenceCount: myEvidenceCount,
      dataCollected: [
        'Session timestamps, answer autosaves, and calibration baseline (yaw/pitch/roll/gaze center)',
        'AI proctoring signal metadata (confidence, duration, technical lighting/FPS quality)',
        'Event-triggered encrypted snapshots only when enabled by examination policy (no continuous recording by default)',
      ],
      aiFairnessCommitments: [
        'No inference of ethnicity, gender, age, or emotion.',
        'AI signals never automatically disqualify a candidate; human invigilator review is required.',
      ],
      myRecordedSignals: myEvents,
    });
  });

  // Phase 7: Evidence Retention Policy Enforcement
  router.post(
    '/privacy/retention/enforce',
    requireAuth,
    requireRole('SUPER_ADMIN', 'ORG_ADMIN'),
    async (req: Request, res: Response) => {
      const orgId = resolveScopedOrgId(req);
      const org = await OrganizationModel.findById(orgId).select('retentionDays');
      const retentionDays = org?.retentionDays ?? 30;
      const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);

      const expired = await EvidenceItemModel.find({
        organizationId: orgId,
        createdAt: { $lt: cutoff },
      }).select('_id');

      const result = await EvidenceItemModel.deleteMany({
        organizationId: orgId,
        createdAt: { $lt: cutoff },
      });

      await AuditLogModel.create({
        organizationId: orgId,
        actorId: req.auth!.userId,
        action: 'RETENTION_POLICY_ENFORCED',
        targetType: 'EvidenceItem',
        details: { retentionDays, cutoff: cutoff.toISOString(), purgedCount: result.deletedCount ?? expired.length },
      });

      ok(res, {
        retentionDays,
        cutoff: cutoff.toISOString(),
        purgedCount: result.deletedCount ?? 0,
      });
    },
  );

  return router;
}
