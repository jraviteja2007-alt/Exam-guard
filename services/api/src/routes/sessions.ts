import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole, resolveScopedOrgId } from '../middleware/auth.js';
import { fail, ok, validateBody } from '../middleware/http.js';
import { AuditLogModel } from '../models/AuditLog.js';
import { ExamModel } from '../models/Exam.js';
import { ExamResultModel } from '../models/ExamResult.js';
import { ExamSessionModel } from '../models/ExamSession.js';
import { MonitoringEventModel } from '../models/MonitoringEvent.js';
import { EvidenceItemModel } from '../models/EvidenceItem.js';
import { NotificationModel, SyncRecordModel } from '../models/Operations.js';
import { QuestionModel } from '../models/Question.js';
import { UserModel } from '../models/User.js';
import { evaluateExamAnswers } from '../services/evaluation.js';
import { executeCodingSubmission } from '../services/sandboxRunner.js';
import {
  computeRemainingSeconds,
  isSessionExpired,
  mergeAnswerConflict,
} from '../services/sessionReliability.js';
import { saveEncryptedEvidence } from '../services/storage.js';

export const sessionRouter = Router();

// Candidate or staff retrieves or initializes a session for an exam
sessionRouter.post('/exams/:examId/session/init', requireAuth, async (req: Request, res: Response) => {
  const orgId = resolveScopedOrgId(req);
  const exam = await ExamModel.findOne({ _id: req.params.examId, organizationId: orgId }).populate(
    'monitoringPolicyId',
  );
  if (!exam) {
    fail(res, 404, 'EXAM_NOT_FOUND', 'Examination not found.');
    return;
  }

  const candidateId = req.auth!.role === 'CANDIDATE' ? req.auth!.userId : String(req.body.candidateId || req.auth!.userId);
  if (
    req.auth!.role === 'CANDIDATE' &&
    exam.assignedCandidateIds.length > 0 &&
    !exam.assignedCandidateIds.some((id) => id.toString() === candidateId)
  ) {
    fail(res, 403, 'NOT_ASSIGNED', 'You are not assigned to this examination.');
    return;
  }

  const user = await UserModel.findById(candidateId).select('accommodations');
  const extraPercent = user?.accommodations?.extraTimePercent ?? 0;
  const extraTimeMinutes = Math.round((exam.durationMinutes * extraPercent) / 100);

  const sessionFilter = {
    organizationId: orgId,
    examId: exam._id,
    candidateId,
  };

  let session = await ExamSessionModel.findOne(sessionFilter);
  if (!session) {
    try {
      session = await ExamSessionModel.findOneAndUpdate(
        sessionFilter,
        {
          $setOnInsert: {
            ...sessionFilter,
            deviceId: String((req.body as { deviceId?: string }).deviceId ?? 'web-browser'),
            status: 'NOT_STARTED',
            lockedPolicyVersion: exam.monitoringPolicyVersion,
            extraTimeMinutes,
            connectionOnline: true,
          },
        },
        { upsert: true, new: true },
      );
    } catch {
      session = await ExamSessionModel.findOne(sessionFilter);
    }
  }

  if (!session) {
    fail(res, 500, 'SESSION_INIT_FAILED', 'Unable to initialize examination session.');
    return;
  }

  const remainingSeconds =
    session.authorizedEndAt && session.status === 'IN_PROGRESS'
      ? Math.max(0, Math.floor((session.authorizedEndAt.getTime() - Date.now()) / 1000))
      : (exam.durationMinutes + session.extraTimeMinutes) * 60;

  ok(res, {
    session,
    remainingSeconds,
    exam: {
      id: exam._id.toString(),
      title: exam.title,
      subject: exam.subject,
      durationMinutes: exam.durationMinutes,
      totalMarks: exam.totalMarks,
      instructions: exam.instructions,
      allowedMaterials: exam.allowedMaterials,
      deviceRequirements: exam.deviceRequirements,
      monitoringPolicy: exam.monitoringPolicyId,
    },
  });
});

sessionRouter.post('/sessions/:id/acknowledge', requireAuth, async (req: Request, res: Response) => {
  const orgId = resolveScopedOrgId(req);
  const { instructionsAccepted, privacyAccepted, identityMethod, candidateCodeInput } = req.body as {
    instructionsAccepted?: boolean;
    privacyAccepted?: boolean;
    identityMethod?: 'ID_CODE' | 'MANUAL' | 'DOCUMENT' | 'ACCOMMODATED';
    candidateCodeInput?: string;
  };

  const session = await ExamSessionModel.findOne({ _id: req.params.id, organizationId: orgId });
  if (!session) {
    fail(res, 404, 'NOT_FOUND', 'Session not found.');
    return;
  }
  if (req.auth!.role === 'CANDIDATE' && session.candidateId.toString() !== req.auth!.userId) {
    fail(res, 403, 'FORBIDDEN', 'Access denied.');
    return;
  }
  if (req.auth!.role === 'CANDIDATE' && session.candidateId.toString() !== req.auth!.userId) {
    fail(res, 403, 'FORBIDDEN', 'Cannot modify another candidate session.');
    return;
  }

  const now = new Date();
  if (instructionsAccepted) session.instructionsAcknowledgedAt = now;
  if (privacyAccepted) session.privacyNoticeAcknowledgedAt = now;
  if (identityMethod) {
    session.identityVerification = {
      verified: true,
      method: identityMethod,
      verifiedAt: now,
      notes: candidateCodeInput ? `Verified code: ${candidateCodeInput}` : undefined,
    };
  }
  await session.save();
  ok(res, session);
});

sessionRouter.post('/sessions/:id/calibrate', requireAuth, async (req: Request, res: Response) => {
  const orgId = resolveScopedOrgId(req);
  const session = await ExamSessionModel.findOne({ _id: req.params.id, organizationId: orgId });
  if (!session) {
    fail(res, 404, 'NOT_FOUND', 'Session not found.');
    return;
  }
  if (req.auth!.role === 'CANDIDATE' && session.candidateId.toString() !== req.auth!.userId) {
    fail(res, 403, 'FORBIDDEN', 'Access denied.');
    return;
  }
  if (req.auth!.role === 'CANDIDATE' && session.candidateId.toString() !== req.auth!.userId) {
    fail(res, 403, 'FORBIDDEN', 'Cannot modify another candidate session.');
    return;
  }

  session.calibration = {
    ...(req.body as Record<string, unknown>),
    calibratedAt: new Date().toISOString(),
  } as ICalibrationPayload;
  if (session.status === 'NOT_STARTED') session.status = 'CALIBRATING';
  await session.save();
  ok(res, session);
});

interface ICalibrationPayload {
  neutralYaw: number;
  neutralPitch: number;
  neutralRoll: number;
  gazeCenterX: number;
  gazeCenterY: number;
  ambientAudioRms: number;
  lightingScore: number;
  faceConfidence: number;
  calibratedAt: string;
}

// Start session with server-authoritative timing (never resets on reload)
sessionRouter.post('/sessions/:id/start', requireAuth, async (req: Request, res: Response) => {
  const orgId = resolveScopedOrgId(req);
  const session = await ExamSessionModel.findOne({ _id: req.params.id, organizationId: orgId });
  if (!session) {
    fail(res, 404, 'NOT_FOUND', 'Session not found.');
    return;
  }
  if (req.auth!.role === 'CANDIDATE' && session.candidateId.toString() !== req.auth!.userId) {
    fail(res, 403, 'FORBIDDEN', 'Access denied.');
    return;
  }
  if (req.auth!.role === 'CANDIDATE' && session.candidateId.toString() !== req.auth!.userId) {
    fail(res, 403, 'FORBIDDEN', 'Access denied.');
    return;
  }

  const exam = await ExamModel.findById(session.examId);
  if (!exam) {
    fail(res, 404, 'EXAM_NOT_FOUND', 'Exam not found.');
    return;
  }

  if (session.status === 'SUBMITTED' || session.status === 'AUTO_SUBMITTED') {
    fail(res, 409, 'ALREADY_SUBMITTED', 'This examination session has already been submitted.');
    return;
  }

  if (!session.startedAt) {
    const now = new Date();
    const totalMinutes = exam.durationMinutes + session.extraTimeMinutes;
    session.startedAt = now;
    session.authorizedEndAt = new Date(now.getTime() + totalMinutes * 60 * 1000);
    session.status = 'IN_PROGRESS';
    session.lastHeartbeatAt = now;
    await session.save();
  }

  const remainingSeconds = session.authorizedEndAt
    ? Math.max(0, Math.floor((session.authorizedEndAt.getTime() - Date.now()) / 1000))
    : exam.durationMinutes * 60;

  ok(res, { session, remainingSeconds });
});

const answerSchema = z.object({
  questionId: z.string(),
  selectedOptionIds: z.array(z.string()).optional(),
  textResponse: z.string().optional(),
  numericResponse: z.number().optional(),
  codeResponse: z
    .object({
      language: z.string(),
      sourceCode: z.string(),
      lastTestRunPassed: z.number().optional(),
      lastTestRunTotal: z.number().optional(),
    })
    .optional(),
  paletteStatus: z.enum([
    'NOT_VISITED',
    'NOT_ANSWERED',
    'ANSWERED',
    'MARKED_FOR_REVIEW',
    'ANSWERED_AND_MARKED',
  ]),
});

sessionRouter.put(
  '/sessions/:id/answers',
  requireAuth,
  validateBody(answerSchema),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const session = await ExamSessionModel.findOne({ _id: req.params.id, organizationId: orgId });
    if (!session) {
      fail(res, 404, 'NOT_FOUND', 'Session not found.');
      return;
    }
    if (req.auth!.role === 'CANDIDATE' && session.candidateId.toString() !== req.auth!.userId) {
      fail(res, 403, 'FORBIDDEN', 'Access denied.');
      return;
    }
    if (
      session.status === 'SUBMITTED' ||
      session.status === 'AUTO_SUBMITTED' ||
      session.status === 'TERMINATED' ||
      session.status === 'TERMINATED_TECH'
    ) {
      fail(res, 409, 'SESSION_CLOSED', 'Cannot modify answers after submission or termination.');
      return;
    }
    if (isSessionExpired(session.authorizedEndAt)) {
      fail(res, 409, 'SESSION_EXPIRED', 'Authorized examination time has expired.');
      return;
    }

    const body = req.body as z.infer<typeof answerSchema>;
    const existing = session.answers.get(body.questionId);
    session.answers.set(body.questionId, {
      ...body,
      revisionCount: (existing?.revisionCount ?? 0) + 1,
      updatedAt: new Date().toISOString(),
    });
    session.lastHeartbeatAt = new Date();
    await session.save();

    const remainingSeconds = computeRemainingSeconds(session.authorizedEndAt);

    ok(res, { saved: true, questionId: body.questionId, remainingSeconds });
  },
);

sessionRouter.post('/sessions/:id/code/run', requireAuth, async (req: Request, res: Response) => {
  const orgId = resolveScopedOrgId(req);
  const { questionId, language, sourceCode } = req.body as {
    questionId: string;
    language: 'javascript' | 'python';
    sourceCode: string;
  };

  const session = await ExamSessionModel.findOne({ _id: req.params.id, organizationId: orgId });
  if (!session) {
    fail(res, 404, 'NOT_FOUND', 'Session not found.');
    return;
  }
  if (req.auth!.role === 'CANDIDATE' && session.candidateId.toString() !== req.auth!.userId) {
    fail(res, 403, 'FORBIDDEN', 'Access denied.');
    return;
  }
  const question = await QuestionModel.findOne({ _id: questionId, organizationId: orgId });
  if (!question || question.type !== 'CODING' || !question.codingConfig) {
    fail(res, 404, 'QUESTION_NOT_FOUND', 'Coding question configuration not found.');
    return;
  }

  const execResult = await executeCodingSubmission({
    language,
    sourceCode,
    testCases: question.codingConfig.testCases,
    timeLimitMs: question.codingConfig.timeLimitMs,
  });

  ok(res, execResult);
});

sessionRouter.post('/sessions/:id/heartbeat', requireAuth, async (req: Request, res: Response) => {
  const orgId = resolveScopedOrgId(req);
  const { cameraActive, microphoneActive, onApprovedBreak } = req.body as {
    cameraActive?: boolean;
    microphoneActive?: boolean;
    onApprovedBreak?: boolean;
  };
  const session = await ExamSessionModel.findOne({ _id: req.params.id, organizationId: orgId });
  if (!session) {
    fail(res, 404, 'NOT_FOUND', 'Session not found.');
    return;
  }
  if (req.auth!.role === 'CANDIDATE' && session.candidateId.toString() !== req.auth!.userId) {
    fail(res, 403, 'FORBIDDEN', 'Access denied.');
    return;
  }

  session.lastHeartbeatAt = new Date();
  session.connectionOnline = true;
  if (typeof cameraActive === 'boolean') session.cameraActive = cameraActive;
  if (typeof microphoneActive === 'boolean') session.microphoneActive = microphoneActive;
  if (typeof onApprovedBreak === 'boolean') {
    session.onApprovedBreak = onApprovedBreak;
    session.breakStartedAt = onApprovedBreak ? new Date() : undefined;
  }
  await session.save();

  const remainingSeconds = session.authorizedEndAt
    ? Math.max(0, Math.floor((session.authorizedEndAt.getTime() - Date.now()) / 1000))
    : 0;

  ok(res, { remainingSeconds, status: session.status });
});

sessionRouter.post('/sessions/:id/submit', requireAuth, async (req: Request, res: Response) => {
  const orgId = resolveScopedOrgId(req);
  const { autoSubmitted } = (req.body ?? {}) as { autoSubmitted?: boolean };
  const session = await ExamSessionModel.findOne({ _id: req.params.id, organizationId: orgId });
  if (!session) {
    fail(res, 404, 'NOT_FOUND', 'Session not found.');
    return;
  }
  if (req.auth!.role === 'CANDIDATE' && session.candidateId.toString() !== req.auth!.userId) {
    fail(res, 403, 'FORBIDDEN', 'Access denied.');
    return;
  }
  if (req.auth!.role === 'CANDIDATE' && session.candidateId.toString() !== req.auth!.userId) {
    fail(res, 403, 'FORBIDDEN', 'Access denied.');
    return;
  }

  // Duplicate submission protection
  if (session.status === 'SUBMITTED' || session.status === 'AUTO_SUBMITTED') {
    const existingResult = await ExamResultModel.findOne({ sessionId: session._id });
    ok(res, { alreadySubmitted: true, session, result: existingResult });
    return;
  }

  const exam = await ExamModel.findById(session.examId);
  if (!exam) {
    fail(res, 404, 'EXAM_NOT_FOUND', 'Exam not found.');
    return;
  }

  // Atomic transition prevents race-condition duplicate submissions on double-click + auto-submit
  const claimed = await ExamSessionModel.findOneAndUpdate(
    {
      _id: session._id,
      organizationId: orgId,
      status: { $nin: ['SUBMITTED', 'AUTO_SUBMITTED'] },
    },
    {
      $set: {
        status: autoSubmitted ? 'AUTO_SUBMITTED' : 'SUBMITTED',
        submittedAt: new Date(),
      },
    },
    { new: true },
  );

  if (!claimed) {
    const existingResult = await ExamResultModel.findOne({ sessionId: session._id });
    ok(res, { alreadySubmitted: true, session, result: existingResult });
    return;
  }
  session.status = claimed.status;
  session.submittedAt = claimed.submittedAt;

  const questions = await QuestionModel.find({ _id: { $in: exam.questionIds } });
  const evalSummary = evaluateExamAnswers({
    questions,
    answersMap: session.answers,
    negativeMarkingEnabled: exam.negativeMarkingEnabled,
  });

  const pendingEventsCount = await MonitoringEventModel.countDocuments({
    sessionId: session._id,
    reviewStatus: { $in: ['PENDING_REVIEW', 'UNDER_REVIEW', 'ESCALATED'] },
  });

  const result = await ExamResultModel.findOneAndUpdate(
    { sessionId: session._id },
    {
      $set: {
        organizationId: session.organizationId,
        examId: exam._id,
        sessionId: session._id,
        candidateId: session.candidateId,
        obtainedMarks: evalSummary.obtainedMarks,
        totalMarks: evalSummary.totalMarks,
        percentage: evalSummary.percentage,
        passed: evalSummary.obtainedMarks >= exam.passingMarks,
        published: exam.publishResultsImmediately,
        integrityDetermination: pendingEventsCount > 0 ? 'PENDING_REVIEW' : 'CLEARED',
        questionBreakdown: evalSummary.questionBreakdown,
        evaluatedAt: new Date(),
      },
    },
    { upsert: true, new: true },
  );

  await NotificationModel.create({
    organizationId: session.organizationId,
    userId: session.candidateId,
    title: 'Examination Submitted',
    message: `Your submission for "${exam.title}" has been recorded securely.`,
    category: 'EXAM_INVITE',
  });

  ok(res, { session, result });
});

// Invigilator / Admin: Pause, Resume, or Grant Extra Time
sessionRouter.post(
  '/sessions/:id/control',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'INVIGILATOR'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const { action, extraMinutes, reason } = req.body as {
      action: 'PAUSE' | 'RESUME' | 'ADD_TIME';
      extraMinutes?: number;
      reason: string;
    };
    if (!reason || reason.trim().length < 3) {
      fail(res, 400, 'REASON_REQUIRED', 'An audit reason is required for session control actions.');
      return;
    }

    const session = await ExamSessionModel.findOne({ _id: req.params.id, organizationId: orgId });
    if (!session) {
      fail(res, 404, 'NOT_FOUND', 'Session not found.');
      return;
    }

    if (action === 'PAUSE') session.status = 'PAUSED';
    if (action === 'RESUME') session.status = 'IN_PROGRESS';
    if (action === 'ADD_TIME' && extraMinutes && extraMinutes > 0) {
      session.extraTimeMinutes += extraMinutes;
      if (session.authorizedEndAt) {
        session.authorizedEndAt = new Date(session.authorizedEndAt.getTime() + extraMinutes * 60 * 1000);
      }
    }
    await session.save();

    await AuditLogModel.create({
      organizationId: orgId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: `SESSION_${action}`,
      targetType: 'ExamSession',
      targetId: session._id.toString(),
      reason,
      metadata: { extraMinutes },
    });

    ok(res, session);
  },
);

// Results endpoint
sessionRouter.get('/results', requireAuth, async (req: Request, res: Response) => {
  const orgId = resolveScopedOrgId(req);
  const filter: Record<string, unknown> = { organizationId: orgId };
  if (req.auth!.role === 'CANDIDATE') {
    filter.candidateId = req.auth!.userId;
    filter.published = true;
  }
  if (typeof req.query.examId === 'string' && req.query.examId) {
    filter.examId = req.query.examId;
  }

  const results = await ExamResultModel.find(filter)
    .populate('examId', 'title subject totalMarks passingMarks')
    .populate('candidateId', 'fullName email candidateCode')
    .sort({ evaluatedAt: -1 });
  ok(res, results);
});

sessionRouter.post(
  '/exams/:examId/results/publish',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const updated = await ExamResultModel.updateMany(
      { examId: req.params.examId, organizationId: orgId },
      { $set: { published: true } },
    );
    ok(res, { publishedCount: updated.modifiedCount });
  },
);

// Idempotent Offline Synchronization API (Section 80)
sessionRouter.post('/sync/offline', requireAuth, async (req: Request, res: Response) => {
  const orgId = resolveScopedOrgId(req);
  const { idempotencyKey, deviceId, examId, answers, events, evidenceItems, submittedAt } = req.body as {
    idempotencyKey: string;
    deviceId: string;
    examId: string;
    answers: Array<{ questionId: string; answer: Record<string, unknown> }>;
    events: Array<Record<string, unknown>>;
    evidenceItems?: Array<{ eventId: string; base64Image: string; mimeType?: string }>;
    submittedAt?: string;
  };

  if (!idempotencyKey || !deviceId || !examId) {
    fail(res, 400, 'INVALID_SYNC_PAYLOAD', 'idempotencyKey, deviceId, and examId are required.');
    return;
  }

  const existingSync = await SyncRecordModel.findOne({ idempotencyKey });
  if (existingSync) {
    ok(res, { deduplicated: true, syncRecord: existingSync });
    return;
  }

  let session = await ExamSessionModel.findOne({
    organizationId: orgId,
    examId,
    candidateId: req.auth!.userId,
  });

  if (!session) {
    session = await ExamSessionModel.create({
      organizationId: orgId,
      examId,
      candidateId: req.auth!.userId,
      deviceId,
      status: submittedAt ? 'SUBMITTED' : 'IN_PROGRESS',
      submittedAt: submittedAt ? new Date(submittedAt) : undefined,
      syncStatus: 'SYNCED',
    });
  }

  let answersSynced = 0;
  let conflictsResolved = 0;
  for (const item of answers ?? []) {
    const existingAns = session.answers.get(item.questionId);
    const { winner, conflictResolved } = mergeAnswerConflict(
      existingAns,
      item.answer as never,
    );
    if (conflictResolved) {
      conflictsResolved += 1;
    } else {
      session.answers.set(item.questionId, winner);
      answersSynced += 1;
    }
  }
  if (
    submittedAt &&
    session.status !== 'SUBMITTED' &&
    session.status !== 'AUTO_SUBMITTED'
  ) {
    session.status = 'SUBMITTED';
    session.submittedAt = new Date(submittedAt);
  }
  session.syncStatus = 'SYNCED';
  await session.save();

  let eventsSynced = 0;
  for (const ev of events ?? []) {
    const eventId = String(ev.eventId || `offline_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    await MonitoringEventModel.updateOne(
      { eventId },
      {
        $setOnInsert: {
          ...ev,
          eventId,
          organizationId: orgId,
          examId,
          sessionId: session._id,
          candidateId: req.auth!.userId,
          deviceId,
          syncStatus: 'SYNCED',
        },
      },
      { upsert: true },
    );
    eventsSynced += 1;
  }

  let evidenceSynced = 0;
  for (const item of evidenceItems ?? []) {
    const evidenceId = `evd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const buf = Buffer.from(item.base64Image.replace(/^data:[^;]+;base64,/, ''), 'base64');
    const saved = await saveEncryptedEvidence({ organizationId: orgId, evidenceId, buffer: buf });
    await EvidenceItemModel.create({
      evidenceId,
      organizationId: orgId,
      examId,
      sessionId: session._id,
      candidateId: req.auth!.userId,
      eventId: item.eventId,
      kind: 'IMAGE_SNAPSHOT',
      storageKey: saved.storageKey,
      mimeType: item.mimeType ?? 'image/jpeg',
      sizeBytes: saved.sizeBytes,
      sha256: saved.sha256,
      encrypted: true,
      retentionExpiresAt: new Date(Date.now() + 90 * 86400 * 1000),
    });
    evidenceSynced += 1;
  }

  const syncRecord = await SyncRecordModel.create({
    idempotencyKey,
    organizationId: orgId,
    deviceId,
    sessionId: session._id.toString(),
    answersSynced,
    eventsSynced,
    evidenceSynced,
    status: conflictsResolved > 0 ? 'CONFLICT_RESOLVED' : 'COMPLETED',
  });

  ok(res, { deduplicated: false, conflictsResolved, syncRecord }, 201);
});

// Terminate an active session (e.g. tab switch violation)
sessionRouter.post('/sessions/:id/terminate', requireAuth, async (req: Request, res: Response) => {
  const orgId = resolveScopedOrgId(req);
  const { reason } = req.body as { reason?: string };
  const session = await ExamSessionModel.findOne({ _id: req.params.id, organizationId: orgId });
  if (!session) {
    fail(res, 404, 'SESSION_NOT_FOUND', 'Session not found.');
    return;
  }
  if (req.auth!.role === 'CANDIDATE' && session.candidateId.toString() !== req.auth!.userId) {
    fail(res, 403, 'FORBIDDEN', 'You cannot terminate another candidate session.');
    return;
  }
  if (session.status === 'SUBMITTED' || session.status === 'AUTO_SUBMITTED') {
    ok(res, session);
    return;
  }

  session.status = 'TERMINATED';
  session.terminationReason = reason?.trim() || 'Examination terminated due to policy violation (Tab Switch).';
  session.terminatedAt = new Date();
  await session.save();

  await AuditLogModel.create({
    organizationId: orgId,
    actorId: req.auth!.userId,
    actorRole: req.auth!.role,
    action: 'SESSION_TERMINATED',
    targetType: 'ExamSession',
    targetId: session._id.toString(),
    details: { reason: session.terminationReason },
  });

  ok(res, session);
});

// Admin / Invigilator Exam Rescue: resume a terminated or paused session
sessionRouter.post(
  '/sessions/:id/rescue',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'INVIGILATOR'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const { extraMinutes = 10 } = (req.body ?? {}) as { extraMinutes?: number };
    const session = await ExamSessionModel.findOne({ _id: req.params.id, organizationId: orgId });
    if (!session) {
      fail(res, 404, 'SESSION_NOT_FOUND', 'Session not found.');
      return;
    }

    const addedMs = Math.max(0, Number(extraMinutes) || 0) * 60_000;
    const baseEnd = session.authorizedEndAt && session.authorizedEndAt.getTime() > Date.now()
      ? session.authorizedEndAt.getTime()
      : Date.now() + 15 * 60_000;

    session.status = 'IN_PROGRESS';
    session.authorizedEndAt = new Date(baseEnd + addedMs);
    session.extraTimeMinutes = (session.extraTimeMinutes ?? 0) + Math.max(0, Number(extraMinutes) || 0);
    session.rescuedAt = new Date();
    session.rescuedBy = req.auth!.userId;
    await session.save();

    await AuditLogModel.create({
      organizationId: orgId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: 'SESSION_RESCUED',
      targetType: 'ExamSession',
      targetId: session._id.toString(),
      details: { previousReason: session.terminationReason, extraMinutes },
    });

    ok(res, session);
  },
);

// Admin / Invigilator Re-Exam: reset a submitted or terminated session so candidate can rewrite fresh
sessionRouter.post(
  '/sessions/:id/reexam',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER', 'INVIGILATOR'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const session = await ExamSessionModel.findOne({ _id: req.params.id, organizationId: orgId });
    if (!session) {
      fail(res, 404, 'SESSION_NOT_FOUND', 'Session not found.');
      return;
    }

    await ExamResultModel.deleteMany({ sessionId: session._id, organizationId: orgId });
    await ExamSessionModel.deleteOne({ _id: session._id, organizationId: orgId });

    await AuditLogModel.create({
      organizationId: orgId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: 'SESSION_REEXAM_GRANTED',
      targetType: 'ExamSession',
      targetId: session._id.toString(),
      details: { candidateId: session.candidateId.toString(), examId: session.examId.toString() },
    });

    ok(res, { reset: true, candidateId: session.candidateId.toString(), examId: session.examId.toString() });
  },
);

// Save Candidate Academic Details (Name, Roll Number, Year, College Name) before calibration/camera capture
sessionRouter.post('/sessions/:id/candidate-details', requireAuth, async (req: Request, res: Response) => {
  const orgId = resolveScopedOrgId(req);
  const { fullName, rollNumber, academicYear, collegeName } = req.body as {
    fullName?: string;
    rollNumber?: string;
    academicYear?: string;
    collegeName?: string;
  };
  if (!fullName?.trim() || !rollNumber?.trim() || !academicYear?.trim() || !collegeName?.trim()) {
    fail(res, 400, 'VALIDATION_ERROR', 'Full Name, Roll Number, Year, and College Name are required.');
    return;
  }

  const session = await ExamSessionModel.findOne({ _id: req.params.id, organizationId: orgId });
  if (!session) {
    fail(res, 404, 'SESSION_NOT_FOUND', 'Session not found.');
    return;
  }
  if (req.auth!.role === 'CANDIDATE' && session.candidateId.toString() !== req.auth!.userId) {
    fail(res, 403, 'FORBIDDEN', 'Forbidden.');
    return;
  }

  const updatedUser = await UserModel.findByIdAndUpdate(
    session.candidateId,
    {
      $set: {
        fullName: fullName.trim(),
        rollNumber: rollNumber.trim(),
        academicYear: academicYear.trim(),
        collegeName: collegeName.trim(),
      },
    },
    { new: true },
  ).select('fullName rollNumber academicYear collegeName candidateCode email');

  ok(res, { saved: true, candidate: updatedUser });
});

// Detailed Result Inspection: candidate's selected options vs correct answers
sessionRouter.get(
  '/results/:sessionId/inspect',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER', 'INVIGILATOR'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const session = await ExamSessionModel.findOne({ _id: req.params.sessionId, organizationId: orgId })
      .populate('candidateId', 'fullName email candidateCode')
      .populate('examId', 'title subject totalMarks questionIds');
    if (!session) {
      fail(res, 404, 'SESSION_NOT_FOUND', 'Session not found.');
      return;
    }

    const examDoc = session.examId as unknown as {
      _id: string;
      title: string;
      subject: string;
      totalMarks: number;
      questionIds: string[];
    };
    const questions = await QuestionModel.find({ _id: { $in: examDoc.questionIds } }).lean();
    const qMap = new Map(questions.map((q) => [q._id.toString(), q]));

    const breakdown = examDoc.questionIds
      .map((qid) => qMap.get(qid.toString()))
      .filter(Boolean)
      .map((q) => {
        const ans = session.answers.get(q!._id.toString());
        const optionMap = new Map((q!.options ?? []).map((o) => [o.id, o]));
        const correctOptionIds = (q!.options ?? []).filter((o) => o.isCorrect).map((o) => o.id);
        const selectedOptionIds = ans?.selectedOptionIds ?? [];

        let candidateResponseText = 'Not Answered';
        if (selectedOptionIds.length > 0) {
          candidateResponseText = selectedOptionIds
            .map((id) => optionMap.get(id)?.text ?? id)
            .join(', ');
        } else if (ans?.numericResponse !== undefined && ans?.numericResponse !== null) {
          candidateResponseText = String(ans.numericResponse);
        } else if (ans?.textResponse) {
          candidateResponseText = ans.textResponse;
        } else if (ans?.codeResponse?.sourceCode) {
          candidateResponseText = ans.codeResponse.sourceCode;
        }

        let correctAnswerText = 'Manual Evaluation';
        if (correctOptionIds.length > 0) {
          correctAnswerText = correctOptionIds
            .map((id) => optionMap.get(id)?.text ?? id)
            .join(', ');
        } else if (q!.correctAnswer !== undefined && q!.correctAnswer !== null) {
          correctAnswerText = Array.isArray(q!.correctAnswer)
            ? q!.correctAnswer.join(', ')
            : String(q!.correctAnswer);
        }

        let isCorrect: boolean | null = null;
        if (q!.type === 'MCQ' || q!.type === 'TRUE_FALSE' || q!.type === 'IMAGE_BASED') {
          isCorrect = selectedOptionIds.length === 1 && correctOptionIds.includes(selectedOptionIds[0]);
        } else if (q!.type === 'MSQ') {
          const sSet = new Set(selectedOptionIds);
          const cSet = new Set(correctOptionIds);
          isCorrect = sSet.size === cSet.size && [...cSet].every((x) => sSet.has(x));
        } else if (q!.type === 'NUMERICAL' && ans?.numericResponse !== undefined && q!.correctAnswer !== undefined) {
          const tol = q!.tolerance ?? 0.001;
          isCorrect = Math.abs(Number(ans.numericResponse) - Number(q!.correctAnswer)) <= tol;
        }

        return {
          questionId: q!._id.toString(),
          title: q!.title,
          prompt: q!.prompt,
          type: q!.type,
          section: q!.sectionName ?? q!.category ?? 'General',
          marks: q!.marks,
          negativeMarks: q!.negativeMarks ?? 0,
          candidateResponse: candidateResponseText,
          correctAnswer: correctAnswerText,
          isCorrect,
        };
      });

    ok(res, {
      sessionId: session._id.toString(),
      status: session.status,
      terminationReason: session.terminationReason,
      candidate: session.candidateId,
      exam: { title: examDoc.title, subject: examDoc.subject, totalMarks: examDoc.totalMarks },
      breakdown,
    });
  },
);
