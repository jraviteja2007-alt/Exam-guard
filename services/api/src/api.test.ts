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
});
