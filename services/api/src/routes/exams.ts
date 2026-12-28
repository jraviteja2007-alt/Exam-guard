import { Router, type Request, type Response } from 'express';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import { DEFAULT_MONITORING_RULES } from '@examguard/config';
import { requireAuth, requireRole, resolveScopedOrgId } from '../middleware/auth.js';
import { fail, ok, validateBody } from '../middleware/http.js';
import { AuditLogModel } from '../models/AuditLog.js';
import { ExamModel } from '../models/Exam.js';
import { MonitoringPolicyModel } from '../models/MonitoringPolicy.js';
import { QuestionModel } from '../models/Question.js';
import { signOfflinePackage } from '../services/storage.js';

export const examRouter = Router();

// --- QUESTION BANK ---
const questionSchema = z.object({
  questionSetName: z.string().min(1).default('Default Assessment'),
  subject: z.string().min(1),
  sectionName: z.string().min(1).default('General'),
  category: z.string().min(1).default('General'),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).default('MEDIUM'),
  type: z.enum([
    'MCQ',
    'MSQ',
    'TRUE_FALSE',
    'NUMERICAL',
    'SHORT_ANSWER',
    'DESCRIPTIVE',
    'CODING',
    'IMAGE_BASED',
  ]),
  title: z.string().min(2),
  prompt: z.string().min(2),
  imageUrl: z.string().optional(),
  options: z
    .array(z.object({ id: z.string(), text: z.string(), isCorrect: z.boolean().default(false) }))
    .default([]),
  correctAnswer: z.any().optional(),
  tolerance: z.number().optional(),
  codingConfig: z.any().optional(),
  marks: z.number().min(0).default(1),
  negativeMarks: z.number().min(0).default(0),
  tags: z.array(z.string()).default([]),
  explanation: z.string().optional(),
});

examRouter.get(
  '/questions',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const filter: Record<string, unknown> = {
      organizationId: orgId,
      archived: req.query.archived === 'true',
    };
    if (typeof req.query.subject === 'string' && req.query.subject) filter.subject = req.query.subject;
    if (typeof req.query.sectionName === 'string' && req.query.sectionName) filter.sectionName = req.query.sectionName;
    if (typeof req.query.type === 'string' && req.query.type) filter.type = req.query.type;
    if (typeof req.query.difficulty === 'string' && req.query.difficulty)
      filter.difficulty = req.query.difficulty;
    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      const regex = new RegExp(req.query.q.trim(), 'i');
      filter.$or = [{ title: regex }, { prompt: regex }, { tags: regex }];
    }

    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 25)));
    const [items, total] = await Promise.all([
      QuestionModel.find(filter)
        .sort({ updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      QuestionModel.countDocuments(filter),
    ]);

    ok(res, { items, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) });
  },
);

examRouter.post(
  '/questions',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER'),
  validateBody(questionSchema),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const question = await QuestionModel.create({
      ...req.body,
      organizationId: orgId,
      createdBy: req.auth!.userId,
    });
    ok(res, question, 201);
  },
);

examRouter.post(
  '/questions/bulk-import',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const payload = (req.body as { questions?: unknown[] }).questions;
    if (!Array.isArray(payload) || payload.length === 0) {
      fail(res, 400, 'INVALID_IMPORT', 'Provide a non-empty questions array.');
      return;
    }

    const validated: Array<Record<string, unknown>> = [];
    const errors: Array<{ index: number; error: string }> = [];

    payload.forEach((raw, idx) => {
      const parsed = questionSchema.safeParse(raw);
      if (!parsed.success) {
        errors.push({ index: idx, error: parsed.error.issues.map((i) => i.message).join('; ') });
      } else {
        validated.push({
          ...parsed.data,
          organizationId: orgId,
          createdBy: req.auth!.userId,
        });
      }
    });

    if (errors.length > 0) {
      fail(res, 400, 'MALFORMED_IMPORT_DATA', 'One or more imported questions failed validation.', errors);
      return;
    }

    const inserted = await QuestionModel.insertMany(validated);
    ok(res, { importedCount: inserted.length, items: inserted }, 201);
  },
);

examRouter.put(
  '/questions/:id',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER'),
  validateBody(questionSchema.partial()),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const q = await QuestionModel.findOneAndUpdate(
      { _id: req.params.id, organizationId: orgId },
      { $set: req.body, $inc: { version: 1 } },
      { new: true },
    );
    if (!q) {
      fail(res, 404, 'NOT_FOUND', 'Question not found.');
      return;
    }
    ok(res, q);
  },
);

examRouter.post(
  '/questions/:id/duplicate',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const source = await QuestionModel.findOne({ _id: req.params.id, organizationId: orgId }).lean();
    if (!source) {
      fail(res, 404, 'NOT_FOUND', 'Question not found.');
      return;
    }
    const { _id, createdAt, updatedAt, ...rest } = source;
    const copy = await QuestionModel.create({
      ...rest,
      title: `${source.title} (Copy)`,
      version: 1,
      createdBy: req.auth!.userId,
    });
    ok(res, copy, 201);
  },
);

examRouter.delete(
  '/questions/:id',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const q = await QuestionModel.findOneAndUpdate(
      { _id: req.params.id, organizationId: orgId },
      { $set: { archived: true } },
      { new: true },
    );
    if (!q) {
      fail(res, 404, 'NOT_FOUND', 'Question not found.');
      return;
    }
    ok(res, { archived: true, id: q._id.toString() });
  },
);

examRouter.get(
  '/questions/import-template',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER'),
  async (_req: Request, res: Response) => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Questions');
    ws.addRow([
      'title',
      'subject',
      'sectionName',
      'type',
      'difficulty',
      'prompt',
      'marks',
      'negativeMarks',
      'optionA',
      'optionB',
      'optionC',
      'optionD',
      'correctOption',
      'correctAnswer',
      'explanation',
    ]);
    ws.addRow([
      'Binary Search Complexity',
      'Computer Science',
      'Algorithms',
      'MCQ',
      'MEDIUM',
      'What is the worst-case time complexity of binary search on a sorted array of size n?',
      4,
      1,
      'O(1)',
      'O(log n)',
      'O(n)',
      'O(n log n)',
      'B',
      '',
      'Each step halves the search interval.',
    ]);
    const buf = await wb.xlsx.writeBuffer();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="examguard-questions-template.xlsx"');
    res.send(Buffer.from(buf));
  },
);

examRouter.post(
  '/questions/import-excel',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const { fileBase64, questionSetName: bodySetName } = req.body as {
      fileBase64?: string;
      questionSetName?: string;
    };
    if (!fileBase64) {
      fail(res, 400, 'VALIDATION_ERROR', 'Excel fileBase64 is required.');
      return;
    }

    const base64Clean = fileBase64.includes(',') ? fileBase64.split(',')[1] : fileBase64;
    const buffer = Buffer.from(base64Clean, 'base64');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as Parameters<typeof wb.xlsx.load>[0]);
    const ws = wb.worksheets[0];
    if (!ws || ws.rowCount < 2) {
      fail(res, 400, 'EMPTY_SHEET', 'Excel sheet must contain a header row and at least one question row.');
      return;
    }

    const headers: string[] = [];
    ws.getRow(1).eachCell((cell, colNumber) => {
      headers[colNumber] = String(cell.value ?? '').trim().toLowerCase();
    });

    const docs: Array<Record<string, unknown>> = [];
    const errors: string[] = [];

    for (let r = 2; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const getVal = (key: string): string => {
        const idx = headers.indexOf(key.toLowerCase());
        if (idx < 1) return '';
        const v = row.getCell(idx).value;
        if (v && typeof v === 'object' && 'text' in v) return String((v as { text: unknown }).text ?? '').trim();
        return String(v ?? '').trim();
      };

      const title = getVal('title');
      const prompt = getVal('prompt') || title;
      if (!title && !prompt) continue;

      const rawType = (getVal('type') || 'MCQ').toUpperCase();
      const validTypes = ['MCQ', 'MSQ', 'TRUE_FALSE', 'NUMERICAL', 'SHORT_ANSWER', 'DESCRIPTIVE'];
      const type = validTypes.includes(rawType) ? rawType : 'MCQ';

      const rawDiff = (getVal('difficulty') || 'MEDIUM').toUpperCase();
      const difficulty = ['EASY', 'MEDIUM', 'HARD'].includes(rawDiff) ? rawDiff : 'MEDIUM';

      const questionSetName =
        getVal('questionSetName') ||
        getVal('assessmentName') ||
        getVal('setName') ||
        bodySetName?.trim() ||
        'Default Assessment';
      const sectionName = getVal('sectionName') || getVal('section') || getVal('category') || 'General';
      const subject = getVal('subject') || 'General';
      const marks = Math.max(1, Number(getVal('marks') || 4));
      const negativeMarks = Math.max(0, Number(getVal('negativeMarks') || 0));

      const correctLetters = (getVal('correctOption') || getVal('correct') || 'A')
        .toUpperCase()
        .split(/[\s,;]+/)
        .filter(Boolean);

      const optionEntries = [
        { id: 'a', letter: 'A', text: getVal('optionA') },
        { id: 'b', letter: 'B', text: getVal('optionB') },
        { id: 'c', letter: 'C', text: getVal('optionC') },
        { id: 'd', letter: 'D', text: getVal('optionD') },
      ].filter((o) => o.text.length > 0);

      if ((type === 'MCQ' || type === 'MSQ') && optionEntries.length < 2) {
        errors.push(`Row ${r}: ${type} requires at least optionA and optionB.`);
        continue;
      }

      const options =
        type === 'TRUE_FALSE' && optionEntries.length === 0
          ? [
              { id: 'a', text: 'True', isCorrect: correctLetters.includes('A') || correctLetters.includes('TRUE') },
              { id: 'b', text: 'False', isCorrect: correctLetters.includes('B') || correctLetters.includes('FALSE') },
            ]
          : optionEntries.map((o) => ({
              id: o.id,
              text: o.text,
              isCorrect: correctLetters.includes(o.letter) || correctLetters.includes(o.id.toUpperCase()),
            }));

      const rawCorrectAnswer = getVal('correctAnswer');
      const correctAnswer =
        type === 'NUMERICAL' && rawCorrectAnswer !== ''
          ? Number(rawCorrectAnswer)
          : rawCorrectAnswer || undefined;

      docs.push({
        organizationId: orgId,
        questionSetName,
        title,
        prompt,
        subject,
        sectionName,
        category: sectionName,
        type,
        difficulty,
        marks,
        negativeMarks,
        options,
        correctAnswer,
        explanation: getVal('explanation') || undefined,
        createdBy: req.auth!.userId,
        version: 1,
      });
    }

    if (docs.length === 0) {
      fail(res, 400, 'IMPORT_FAILED', errors[0] || 'No valid questions found in Excel file.');
      return;
    }

    const inserted = await QuestionModel.insertMany(docs);
    ok(res, { importedCount: inserted.length, errors }, 201);
  },
);

// --- MONITORING POLICIES ---
examRouter.get('/policies', requireAuth, async (req: Request, res: Response) => {
  const orgId = resolveScopedOrgId(req);
  const policies = await MonitoringPolicyModel.find({ organizationId: orgId }).sort({ updatedAt: -1 });
  ok(res, policies);
});

examRouter.post(
  '/policies',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const body = req.body as Record<string, unknown>;
    const policy = await MonitoringPolicyModel.create({
      organizationId: orgId,
      name: String(body.name || 'Standard Proctoring Policy'),
      webcamRequired: body.webcamRequired ?? true,
      microphoneRequired: body.microphoneRequired ?? true,
      fullscreenRequired: body.fullscreenRequired ?? true,
      tabSwitchLimitWarning: Number(body.tabSwitchLimitWarning ?? 3),
      allowApprovedBreaks: body.allowApprovedBreaks ?? true,
      maxBreakMinutes: Number(body.maxBreakMinutes ?? 5),
      evidenceCaptureMode: body.evidenceCaptureMode ?? 'EVENT_SNAPSHOT',
      continuousRecording: false,
      rules: body.rules ?? DEFAULT_MONITORING_RULES,
      history: [{ version: 1, updatedBy: req.auth!.email, note: 'Initial policy created' }],
    });
    ok(res, policy, 201);
  },
);

examRouter.put(
  '/policies/:id',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const existing = await MonitoringPolicyModel.findOne({ _id: req.params.id, organizationId: orgId });
    if (!existing) {
      fail(res, 404, 'NOT_FOUND', 'Monitoring policy not found.');
      return;
    }
    const nextVersion = existing.version + 1;
    const body = req.body as Record<string, unknown>;
    Object.assign(existing, body, {
      version: nextVersion,
      continuousRecording: false,
    });
    existing.history.push({
      version: nextVersion,
      updatedAt: new Date(),
      updatedBy: req.auth!.email,
      note: typeof body.note === 'string' ? body.note : 'Threshold/policy update',
    });
    await existing.save();

    await AuditLogModel.create({
      organizationId: orgId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: 'MONITORING_POLICY_UPDATED',
      targetType: 'MonitoringPolicy',
      targetId: existing._id.toString(),
      metadata: { version: nextVersion },
    });

    ok(res, existing);
  },
);

// --- EXAMINATIONS ---
const createExamSchema = z.object({
  title: z.string().min(3),
  description: z.string().default(''),
  subject: z.string().min(1),
  mode: z.enum(['ONLINE', 'OFFLINE', 'HYBRID', 'REMOTE', 'CENTRE']).default('ONLINE'),
  durationMinutes: z.number().int().min(1).max(480),
  startWindow: z.string(),
  endWindow: z.string(),
  totalMarks: z.number().min(0),
  passingMarks: z.number().min(0),
  negativeMarkingEnabled: z.boolean().default(false),
  randomizeQuestions: z.boolean().default(false),
  monitoringPolicyId: z.string(),
  allowedMaterials: z.array(z.string()).optional(),
  instructions: z.array(z.string()).optional(),
  deviceRequirements: z
    .object({
      requireDesktopApp: z.boolean().default(false),
      requireWebcam: z.boolean().default(true),
      requireMicrophone: z.boolean().default(true),
      minScreenWidth: z.number().default(1024),
      minScreenHeight: z.number().default(680),
    })
    .optional(),
  publishResultsImmediately: z.boolean().default(false),
  targetYear: z.string().default('ALL'),
  questionIds: z.array(z.string()).default([]),
  assignedCandidateIds: z.array(z.string()).default([]),
  assignedInvigilatorIds: z.array(z.string()).default([]),
  centreIds: z.array(z.string()).default([]),
});

examRouter.get('/exams', requireAuth, async (req: Request, res: Response) => {
  const orgId = resolveScopedOrgId(req);
  const filter: Record<string, unknown> = { organizationId: orgId };
  if (req.auth!.role === 'CANDIDATE') {
    filter.status = { $in: ['PUBLISHED', 'ACTIVE', 'COMPLETED'] };
    const candUser = await (await import('../models/User.js')).UserModel.findById(req.auth!.userId).select('academicYear').lean();
    const andClauses: Array<Record<string, unknown>> = [
      {
        $or: [
          { assignedCandidateIds: { $size: 0 } },
          { assignedCandidateIds: req.auth!.userId },
        ],
      },
    ];
    if (candUser?.academicYear) {
      andClauses.push({
        $or: [
          { targetYear: 'ALL' },
          { targetYear: candUser.academicYear },
          { targetYear: { $exists: false } },
        ],
      });
    }
    filter.$and = andClauses;
  } else if (req.auth!.role === 'INVIGILATOR') {
    filter.$or = [
      { assignedInvigilatorIds: req.auth!.userId },
      { status: { $in: ['ACTIVE', 'PUBLISHED'] } },
    ];
  }
  if (typeof req.query.status === 'string' && req.query.status) {
    filter.status = req.query.status;
  }

  const exams = await ExamModel.find(filter)
    .populate('monitoringPolicyId', 'name version webcamRequired microphoneRequired fullscreenRequired')
    .sort({ startWindow: -1 });
  ok(res, exams);
});

examRouter.get('/exams/:id', requireAuth, async (req: Request, res: Response) => {
  const orgId = resolveScopedOrgId(req);
  const exam = await ExamModel.findOne({ _id: req.params.id, organizationId: orgId })
    .populate('monitoringPolicyId')
    .populate('questionIds', req.auth!.role === 'CANDIDATE' ? '-options.isCorrect -correctAnswer -explanation' : '');
  if (!exam) {
    fail(res, 404, 'NOT_FOUND', 'Examination not found.');
    return;
  }
  if (
    req.auth!.role === 'CANDIDATE' &&
    exam.assignedCandidateIds.length > 0 &&
    !exam.assignedCandidateIds.some((id) => id.toString() === req.auth!.userId)
  ) {
    fail(res, 403, 'NOT_ASSIGNED', 'You are not assigned to this examination.');
    return;
  }
  ok(res, exam);
});

function dedupeIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  return Array.from(new Set(ids.map((id) => String(id))));
}

function parseUtcScheduleDate(value: string): Date {
  // Treat naive datetime-local strings (without Z or offset) consistently as UTC
  const hasZone = /([zZ]|[+-]\d{2}:\d{2})$/.test(value.trim());
  return new Date(hasZone ? value.trim() : `${value.trim()}Z`);
}

examRouter.post(
  '/exams',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER'),
  validateBody(createExamSchema),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const body = req.body as z.infer<typeof createExamSchema>;
    const startDate = parseUtcScheduleDate(body.startWindow);
    const endDate = parseUtcScheduleDate(body.endWindow);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
      fail(res, 400, 'INVALID_SCHEDULE', 'End window must be a valid timestamp after start window.');
      return;
    }

    const policy = await MonitoringPolicyModel.findOne({
      _id: body.monitoringPolicyId,
      organizationId: orgId,
    });
    if (!policy) {
      fail(res, 404, 'POLICY_NOT_FOUND', 'Monitoring policy not found.');
      return;
    }

    const exam = await ExamModel.create({
      ...body,
      questionIds: dedupeIds(body.questionIds),
      assignedCandidateIds: dedupeIds(body.assignedCandidateIds),
      assignedInvigilatorIds: dedupeIds(body.assignedInvigilatorIds),
      centreIds: dedupeIds(body.centreIds),
      organizationId: orgId,
      monitoringPolicyVersion: policy.version,
      startWindow: startDate,
      endWindow: endDate,
      createdBy: req.auth!.userId,
    });

    await AuditLogModel.create({
      organizationId: orgId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: 'EXAM_CREATED',
      targetType: 'Exam',
      targetId: exam._id.toString(),
    });

    ok(res, exam, 201);
  },
);

examRouter.patch(
  '/exams/:id/status',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const { status } = req.body as { status: string };
    const exam = await ExamModel.findOneAndUpdate(
      { _id: req.params.id, organizationId: orgId },
      { $set: { status } },
      { new: true },
    );
    if (!exam) {
      fail(res, 404, 'NOT_FOUND', 'Examination not found.');
      return;
    }
    ok(res, exam);
  },
);

examRouter.delete(
  '/exams/:id',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const exam = await ExamModel.findOneAndDelete({ _id: req.params.id, organizationId: orgId });
    if (!exam) {
      fail(res, 404, 'NOT_FOUND', 'Examination not found.');
      return;
    }
    await AuditLogModel.create({
      organizationId: orgId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: 'EXAM_DELETED',
      targetType: 'Exam',
      targetId: exam._id.toString(),
      details: { title: exam.title },
    });
    ok(res, { deleted: true, id: exam._id.toString() });
  },
);

examRouter.delete(
  '/questions/section/:sectionName',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const secName = decodeURIComponent(String(req.params.sectionName));
    const matchFilter: Record<string, unknown> =
      secName.toLowerCase() === 'general'
        ? {
            organizationId: orgId,
            archived: false,
            $or: [
              { sectionName: { $in: ['General', '', null] } },
              { sectionName: { $exists: false } },
              { category: { $in: ['General', '', null] } },
            ],
          }
        : {
            organizationId: orgId,
            archived: false,
            $or: [{ sectionName: secName }, { category: secName }],
          };
    const result = await QuestionModel.updateMany(matchFilter, { $set: { archived: true } });
    ok(res, { archivedCount: result.modifiedCount, sectionName: secName });
  },
);

examRouter.delete(
  '/questions/set/:setName',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const setName = decodeURIComponent(String(req.params.setName));
    const matchFilter: Record<string, unknown> =
      setName.toLowerCase() === 'default assessment'
        ? {
            organizationId: orgId,
            archived: false,
            $or: [
              { questionSetName: { $in: ['Default Assessment', '', null] } },
              { questionSetName: { $exists: false } },
            ],
          }
        : {
            organizationId: orgId,
            archived: false,
            questionSetName: setName,
          };
    const result = await QuestionModel.updateMany(matchFilter, { $set: { archived: true } });
    ok(res, { archivedCount: result.modifiedCount, questionSetName: setName });
  },
);

examRouter.patch(
  '/exams/:id',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const patch = { ...(req.body as Record<string, unknown>) };
    if (patch.assignedCandidateIds) patch.assignedCandidateIds = dedupeIds(patch.assignedCandidateIds);
    if (patch.assignedInvigilatorIds) patch.assignedInvigilatorIds = dedupeIds(patch.assignedInvigilatorIds);
    if (patch.centreIds) patch.centreIds = dedupeIds(patch.centreIds);
    if (patch.questionIds) patch.questionIds = dedupeIds(patch.questionIds);
    if (typeof patch.startWindow === 'string') patch.startWindow = parseUtcScheduleDate(patch.startWindow);
    if (typeof patch.endWindow === 'string') patch.endWindow = parseUtcScheduleDate(patch.endWindow);

    const exam = await ExamModel.findOneAndUpdate(
      { _id: req.params.id, organizationId: orgId },
      { $set: patch },
      { new: true },
    );
    if (!exam) {
      fail(res, 404, 'NOT_FOUND', 'Examination not found.');
      return;
    }
    ok(res, exam);
  },
);

examRouter.delete(
  '/exams/:id',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const exam = await ExamModel.findOneAndDelete({ _id: req.params.id, organizationId: orgId });
    if (!exam) {
      fail(res, 404, 'NOT_FOUND', 'Examination not found.');
      return;
    }
    await AuditLogModel.create({
      organizationId: orgId,
      actorId: req.auth!.userId,
      actorRole: req.auth!.role,
      action: 'EXAM_DELETED',
      targetType: 'Exam',
      targetId: exam._id.toString(),
      details: { title: exam.title },
    });
    ok(res, { deleted: true, id: exam._id.toString() });
  },
);

examRouter.delete(
  '/questions/section/:sectionName',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const secName = decodeURIComponent(String(req.params.sectionName));
    const matchFilter: Record<string, unknown> =
      secName.toLowerCase() === 'general'
        ? {
            organizationId: orgId,
            archived: false,
            $or: [
              { sectionName: { $in: ['General', '', null] } },
              { sectionName: { $exists: false } },
              { category: { $in: ['General', '', null] } },
            ],
          }
        : {
            organizationId: orgId,
            archived: false,
            $or: [{ sectionName: secName }, { category: secName }],
          };
    const result = await QuestionModel.updateMany(matchFilter, { $set: { archived: true } });
    ok(res, { archivedCount: result.modifiedCount, sectionName: secName });
  },
);

examRouter.delete(
  '/questions/set/:setName',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ORG_ADMIN', 'EXAMINER'),
  async (req: Request, res: Response) => {
    const orgId = resolveScopedOrgId(req);
    const setName = decodeURIComponent(String(req.params.setName));
    const matchFilter: Record<string, unknown> =
      setName.toLowerCase() === 'default assessment'
        ? {
            organizationId: orgId,
            archived: false,
            $or: [
              { questionSetName: { $in: ['Default Assessment', '', null] } },
              { questionSetName: { $exists: false } },
            ],
          }
        : {
            organizationId: orgId,
            archived: false,
            questionSetName: setName,
          };
    const result = await QuestionModel.updateMany(matchFilter, { $set: { archived: true } });
    ok(res, { archivedCount: result.modifiedCount, questionSetName: setName });
  },
);

// Signed Offline Examination Package Download (Section 78)
examRouter.get('/exams/:id/offline-package', requireAuth, async (req: Request, res: Response) => {
  const orgId = resolveScopedOrgId(req);
  const exam = await ExamModel.findOne({ _id: req.params.id, organizationId: orgId }).populate('monitoringPolicyId');
  if (!exam) {
    fail(res, 404, 'NOT_FOUND', 'Examination not found.');
    return;
  }
  if (
    req.auth!.role === 'CANDIDATE' &&
    exam.assignedCandidateIds.length > 0 &&
    !exam.assignedCandidateIds.some((id) => id.toString() === req.auth!.userId)
  ) {
    fail(res, 403, 'NOT_ASSIGNED', 'You are not assigned to this examination.');
    return;
  }

  const questions = await QuestionModel.find({ _id: { $in: exam.questionIds } }).select(
    '-options.isCorrect -correctAnswer -explanation',
  );

  const packagePayload = {
    packageVersion: '1.0.0',
    generatedAt: new Date().toISOString(),
    organizationId: orgId,
    candidateId: req.auth!.userId,
    exam: {
      id: exam._id.toString(),
      title: exam.title,
      subject: exam.subject,
      mode: exam.mode,
      durationMinutes: exam.durationMinutes,
      totalMarks: exam.totalMarks,
      instructions: exam.instructions,
      allowedMaterials: exam.allowedMaterials,
      deviceRequirements: exam.deviceRequirements,
      monitoringPolicy: exam.monitoringPolicyId,
    },
    questions: questions.map((q) => ({
      id: q._id.toString(),
      type: q.type,
      title: q.title,
      prompt: q.prompt,
      imageUrl: q.imageUrl,
      options: q.options.map((o) => ({ id: o.id, text: o.text })),
      codingConfig: q.codingConfig
        ? {
            allowedLanguages: q.codingConfig.allowedLanguages,
            starterCode: q.codingConfig.starterCode,
            timeLimitMs: q.codingConfig.timeLimitMs,
            testCases: q.codingConfig.testCases.filter((tc) => !tc.isHidden),
          }
        : undefined,
      marks: q.marks,
      negativeMarks: q.negativeMarks,
    })),
  };

  const signature = signOfflinePackage(packagePayload);
  ok(res, { payload: packagePayload, signature, algorithm: 'HMAC-SHA256' });
});
