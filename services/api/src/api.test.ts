import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from './app.js';
import { evaluateExamAnswers } from './services/evaluation.js';
import {
  createSignedEvidenceToken,
  signOfflinePackage,
  verifySignedEvidenceToken,
} from './services/storage.js';
import { executeCodingSubmission } from './services/sandboxRunner.js';
import {
  generateCsvReport,
  generateExcelReport,
  generatePdfReport,
} from './services/reportExporter.js';
import {
  computeRemainingSeconds,
  isSessionExpired,
  mergeAnswerConflict,
  mergeAnswerMapsPreferNewer,
} from './services/sessionReliability.js';

describe('ExamGuard API Core Services', () => {
  it('serves /health and /api/v1/openapi.json over HTTP', async () => {
    const { app } = createApp();
    const healthRes = await request(app).get('/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.body.status, 'ok');

    const openapiRes = await request(app).get('/api/v1/openapi.json');
    assert.equal(openapiRes.status, 200);
    assert.equal(openapiRes.body.openapi, '3.0.3');
  });

  it('blocks NoSQL operator injection payloads via sanitizeNoSql middleware', async () => {
    const { app } = createApp();
    // $gt operator should be stripped before Zod validation, resulting in 400 validation error rather than DB query operator execution
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: { $gt: '' }, password: 'password123' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  });
  it('signs and verifies expiring evidence tokens', () => {
    const token = createSignedEvidenceToken('evd_123', 'org_abc', 60);
    const verified = verifySignedEvidenceToken(token, 'evd_123');
    assert.equal(verified.valid, true);
    assert.equal(verified.organizationId, 'org_abc');

    const wrongId = verifySignedEvidenceToken(token, 'evd_other');
    assert.equal(wrongId.valid, false);
  });

  it('produces deterministic HMAC signatures for offline exam packages', () => {
    const sig1 = signOfflinePackage({ examId: 'ex1', version: 1 });
    const sig2 = signOfflinePackage({ examId: 'ex1', version: 1 });
    assert.equal(sig1, sig2);
    assert.equal(sig1.length, 64);
  });

  it('evaluates MCQ, MSQ, Numerical, and Negative Marking accurately', () => {
    const questions = [
      {
        _id: { toString: () => 'q1' },
        type: 'MCQ',
        marks: 4,
        negativeMarks: 1,
        options: [
          { id: 'a', text: 'Wrong', isCorrect: false },
          { id: 'b', text: 'Right', isCorrect: true },
        ],
      },
      {
        _id: { toString: () => 'q2' },
        type: 'MSQ',
        marks: 6,
        negativeMarks: 0,
        options: [
          { id: 'a', text: 'One', isCorrect: true },
          { id: 'b', text: 'Two', isCorrect: true },
          { id: 'c', text: 'Three', isCorrect: false },
        ],
      },
      {
        _id: { toString: () => 'q3' },
        type: 'NUMERICAL',
        marks: 5,
        negativeMarks: 0,
        correctAnswer: 62,
        tolerance: 0,
        options: [],
      },
    ] as never;

    const result = evaluateExamAnswers({
      questions,
      answersMap: {
        q1: { questionId: 'q1', selectedOptionIds: ['a'], paletteStatus: 'ANSWERED', revisionCount: 1, updatedAt: '' },
        q2: { questionId: 'q2', selectedOptionIds: ['a', 'b'], paletteStatus: 'ANSWERED', revisionCount: 1, updatedAt: '' },
        q3: { questionId: 'q3', numericResponse: 62, paletteStatus: 'ANSWERED', revisionCount: 1, updatedAt: '' },
      },
      negativeMarkingEnabled: true,
    });

    assert.equal(result.obtainedMarks, 10);
    assert.equal(result.totalMarks, 15);
    assert.equal(result.percentage, 66.67);
  });

  it('executes JavaScript coding test cases in isolated subprocess sandbox', async () => {
    const res = await executeCodingSubmission({
      language: 'javascript',
      sourceCode: `
        const fs = require('fs');
        const nums = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);
        console.log(nums.reduce((a, b) => a + b, 0));
      `,
      testCases: [
        { id: 't1', input: '2 4 6', expectedOutput: '12', isHidden: false, weight: 1 },
        { id: 't2', input: '10 5', expectedOutput: '15', isHidden: true, weight: 1 },
      ],
      timeLimitMs: 2000,
    });

    assert.equal(res.passedCount, 2);
    assert.equal(res.totalCount, 2);
    assert.equal(res.cases[1].actualOutput, '[Hidden Passed]');
  });

  it('blocks filesystem access in JS sandbox and subprocess in Python sandbox', async () => {
    const jsAttempt = await executeCodingSubmission({
      language: 'javascript',
      sourceCode: `const fs = require('fs'); console.log(fs.readFileSync('package.json','utf8'));`,
      testCases: [{ id: 's1', input: '', expectedOutput: 'ok', isHidden: false, weight: 1 }],
      timeLimitMs: 2000,
    });
    assert.equal(jsAttempt.passedCount, 0);
    assert.ok(jsAttempt.cases[0].error?.includes('ERR_ACCESS_DENIED'));

    const pyAttempt = await executeCodingSubmission({
      language: 'python',
      sourceCode: `import subprocess\nprint('ok')`,
      testCases: [{ id: 's2', input: '', expectedOutput: 'ok', isHidden: false, weight: 1 }],
      timeLimitMs: 2000,
    });
    assert.equal(pyAttempt.passedCount, 0);
  });

  it('rejects unauthenticated access to proctoring AI proxy endpoints', async () => {
    const { app } = createApp();
    const res = await request(app).post('/api/v1/proctoring/analyze/frame').send({});
    assert.equal(res.status, 401);
  });

  it('computes server-authoritative timer and detects expired sessions', () => {
    const now = 1_700_000_000_000;
    const endAt = new Date(now + 120_000);
    assert.equal(computeRemainingSeconds(endAt, now), 120);
    assert.equal(isSessionExpired(endAt, now), false);
    assert.equal(isSessionExpired(endAt, now + 126_000), true);
    assert.equal(computeRemainingSeconds(endAt, now + 150_000), 0);
  });

  it('resolves offline sync and local answer recovery conflicts without clobbering newer revisions', () => {
    const newerServer = {
      questionId: 'q1',
      selectedOptionIds: ['b'],
      paletteStatus: 'ANSWERED' as const,
      revisionCount: 3,
      updatedAt: '2026-12-23T10:05:00.000Z',
    };
    const staleOffline = {
      questionId: 'q1',
      selectedOptionIds: ['a'],
      paletteStatus: 'ANSWERED' as const,
      revisionCount: 1,
      updatedAt: '2026-12-23T10:01:00.000Z',
    };

    const conflict = mergeAnswerConflict(newerServer, staleOffline);
    assert.equal(conflict.conflictResolved, true);
    assert.deepEqual(conflict.winner.selectedOptionIds, ['b']);

    const merged = mergeAnswerMapsPreferNewer(
      { q1: newerServer },
      {
        q1: staleOffline,
        q2: {
          questionId: 'q2',
          selectedOptionIds: ['c'],
          paletteStatus: 'ANSWERED',
          revisionCount: 1,
          updatedAt: '2026-12-23T10:02:00.000Z',
        },
      },
    );
    assert.deepEqual(merged.q1.selectedOptionIds, ['b']);
    assert.deepEqual(merged.q2.selectedOptionIds, ['c']);
  });

  it('generates valid PDF, CSV, and Excel integrity reports', async () => {
    const sampleReport = {
      generatedAt: '2026-12-23T10:00:00.000Z',
      organizationName: 'ExamGuard University',
      examTitle: 'CS-301 Mid-Term',
      subject: 'Computer Science',
      candidateName: 'Aarav Candidate',
      candidateCode: 'CAND-001',
      sessionStatus: 'SUBMITTED',
      durationMinutes: 45,
      scoreSummary: { obtainedMarks: 22, totalMarks: 26, percentage: 84.6, passed: true },
      integrityDetermination: 'CLEARED',
      eventSummary: {
        totalAlerts: 1,
        confirmedViolations: 0,
        dismissedEvents: 1,
        pendingReviews: 0,
        technicalInterruptions: 0,
      },
      incidents: [
        {
          eventId: 'evt-1',
          timestamp: '2026-12-23T10:10:00.000Z',
          eventType: 'GAZE_AWAY',
          durationSeconds: 4.2,
          confidence: 0.78,
          severity: 'LOW',
          reviewStatus: 'DISMISSED',
          reviewerNotes: 'Brief glance at desk scratchpad',
        },
      ],
    };

    const pdf = await generatePdfReport(sampleReport);
    assert.ok(Buffer.isBuffer(pdf) && pdf.subarray(0, 4).toString('utf8') === '%PDF');

    const csv = generateCsvReport(sampleReport);
    assert.ok(csv.includes('GAZE_AWAY') && csv.includes('CS-301 Mid-Term'));

    const xlsx = await generateExcelReport(sampleReport);
    assert.ok(Buffer.isBuffer(xlsx) && xlsx.subarray(0, 2).toString('utf8') === 'PK');
  });
});
